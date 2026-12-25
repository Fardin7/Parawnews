using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using ParawNews.Core.Entities;
using ParawNews.Core.Services;
using ParawNews.Data;

namespace ParawNews.Admin.Api.Development;

/// <summary>The panel's demo newsroom (backend/tools/export-sample-data.mjs), loaded into an empty database at the start.</summary>
internal static class SampleData
{
    private sealed record Newsroom(List<User> Users, List<UserPermissionGrant> Grants, List<Section> Sections, List<MediaAsset> Media, List<Article> Articles, List<AuditLogEntry> Audit);

    public static async Task LoadAsync(IServiceProvider services)
    {
        var db = services.GetRequiredService<ParawNewsDbContext>();
        if (await db.Users.AnyAsync()) return;

        using var file = Assembly.GetExecutingAssembly().GetManifestResourceStream("sample-data.json")!;
        using var json = await JsonDocument.ParseAsync(file);
        var age = services.GetRequiredService<TimeProvider>().GetUtcNow() - json.RootElement.GetProperty("exportedAt").GetDateTimeOffset();
        var newsroom = json.Deserialize<Newsroom>(new JsonSerializerOptions(JsonSerializerDefaults.Web)
        {
            Converters = { new JsonStringEnumConverter(JsonNamingPolicy.SnakeCaseLower), new MovedDates(age) },
        })!;

        var (emails, vault) = (services.GetRequiredService<EmailVault>(), services.GetRequiredService<SourceVault>());
        foreach (var (user, row) in newsroom.Users.Zip(json.RootElement.GetProperty("users").EnumerateArray())) emails.Set(user, row.GetProperty("email").GetString()!);
        foreach (var article in newsroom.Articles) article.Sources.ForEach(s => vault.Protect(article.Id, s));

        db.AddRange(newsroom.Users);
        db.AddRange(newsroom.Grants);
        db.AddRange(newsroom.Sections);
        db.AddRange(newsroom.Media);
        db.AddRange(newsroom.Articles);
        db.AddRange(newsroom.Audit);
        db.AddRange(newsroom.Articles.Select(a => new ArticleVersion
        {
            Id = Guid.CreateVersion7(), ArticleId = a.Id, Number = 1, CreatedAt = a.CreatedAt, CreatedById = a.CreatedById,
            Kind = VersionKind.Created, Summary = "Created", SnapshotJson = ArticleSnapshot.Of(a).ToJson(),
        }));
        await db.SaveChangesAsync();
    }

    /// <summary>A deadline "in two hours" stays in two hours, whenever the API starts.</summary>
    private sealed class MovedDates(TimeSpan by) : JsonConverter<DateTimeOffset>
    {
        public override DateTimeOffset Read(ref Utf8JsonReader reader, Type type, JsonSerializerOptions options) => reader.GetDateTimeOffset() + by;
        public override void Write(Utf8JsonWriter writer, DateTimeOffset value, JsonSerializerOptions options) => throw new NotSupportedException("Input only.");
    }
}
