using System.Text.Json;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;
using YamlDotNet.RepresentationModel;

namespace ParawNews.Core.Tests;

/// <summary>
/// The panel's rules (exported by tools/export-js-rules.mjs), the contract and this code must say the same. The whole
/// matrix is checked: every action, status, seed role, own or foreign story.
/// </summary>
public class PanelParityTests
{
    private static readonly JsonElement Js = JsonDocument.Parse(File.ReadAllText("fixtures/js-rules.json")).RootElement;
    private static readonly Guid Me = Guid.NewGuid(), Other = Guid.NewGuid();

    private static IEnumerable<JsonElement> Rows(string name) => Js.GetProperty(name).EnumerateArray();
    private static string Text(JsonElement row, string name) => row.GetProperty(name).GetString()!;
    private static bool Flag(JsonElement row, string name) => row.GetProperty(name).GetBoolean();
    private static T Parse<T>(string snake) where T : struct, Enum => Enum.Parse<T>(snake.Replace("_", ""), ignoreCase: true);

    private static Actor Person(string role, params Language[] reviews) =>
        new(Me, role, true, SeedRoles.All.Single(r => r.Id == role).PermissionCodes.ToHashSet(), reviews.ToHashSet());

    private static Article Story(ArticleStatus status, Guid author, TranslationStatus en, TranslationStatus de, params Language[] live) => new()
    {
        Id = Guid.NewGuid(), Status = status, AuthorId = author, CreatedById = author, PublishedLanguages = [.. live],
        Translations = [new() { Language = Language.Fa, Status = TranslationStatus.Approved }, new() { Language = Language.En, Status = en }, new() { Language = Language.De, Status = de }],
    };

    [Fact]
    public void Permission_list_is_the_same()
    {
        Assert.Equal(Rows("permissions").Select(p => (Text(p, "code"), Text(p, "area"), Flag(p, "dangerous"))),
            Permissions.All.Select(p => (p.Code, p.Area.ToString().ToLowerInvariant(), p.Dangerous)));
    }

    [Fact]
    public void Seed_roles_are_the_same() =>
        Assert.Equal(Rows("roles").Select(r => $"{Text(r, "id")}, {Flag(r, "requiresTwoFactor")}: {string.Join(' ', r.GetProperty("permissionCodes").EnumerateArray())}"),
            SeedRoles.All.Select(r => $"{r.Id}, {r.RequiresTwoFactor}: {string.Join(' ', r.PermissionCodes)}"));

    [Fact]
    public void Transition_table_is_the_same()
    {
        var rows = Rows("transitions").ToList();
        Assert.Equal(Enum.GetValues<ArticleAction>().Length, rows.Count);
        foreach (var row in rows)
        {
            var transition = WorkflowRules.Transitions[Parse<ArticleAction>(Text(row, "action"))];
            Assert.Equal(row.GetProperty("from").EnumerateArray().Select(s => Parse<ArticleStatus>(s.GetString()!)), transition.From);
            Assert.Equal(Parse<ArticleStatus>(Text(row, "to")), transition.To);
            Assert.Equal(Text(row, "perm"), transition.Permission);
        }
    }

    [Fact]
    public void Language_transition_table_is_the_same()
    {
        var rows = Rows("translationTransitions").ToList();
        Assert.Equal(Enum.GetValues<TranslationAction>().Length, rows.Count);
        foreach (var row in rows)
        {
            var (from, to) = WorkflowRules.TranslationTransitions[Parse<TranslationAction>(Text(row, "action"))];
            Assert.Equal(row.GetProperty("from").EnumerateArray().Select(s => Parse<TranslationStatus>(s.GetString()!)), from);
            Assert.Equal(Parse<TranslationStatus>(Text(row, "to")), to);
        }
    }

    [Fact]
    public void Every_story_action_gets_the_same_answer()
    {
        var rows = Rows("stories").ToList();
        Assert.Equal(9 * 6 * 4 * 2 * 2, rows.Count);
        foreach (var row in rows)
        {
            var story = Story(Parse<ArticleStatus>(Text(row, "status")), Flag(row, "own") ? Me : Other, TranslationStatus.Draft, TranslationStatus.Approved, Language.Fa);
            var blocked = WorkflowRules.Blocked(Person(Text(row, "role"), Flag(row, "native") ? [Language.Fa] : [Language.En, Language.De]), story, Parse<ArticleAction>(Text(row, "action")));
            Assert.True(row.GetProperty("blocked").GetString() == blocked?.Code, $"{row} but C# says {blocked?.Code ?? "allowed"}");
        }
    }

    [Fact]
    public void Every_correction_decision_gets_the_same_answer()
    {
        var rows = Rows("corrections").ToList();
        Assert.Equal(4 * 4 * 2 * 3 * 3, rows.Count);
        foreach (var row in rows)
        {
            var correction = new CorrectionProposal
            {
                Status = Parse<CorrectionStatus>(Text(row, "status")), ProposedById = Flag(row, "own") ? Me : Other,
                Languages = [.. row.GetProperty("languages").EnumerateArray().Select(l => Parse<Language>(l.GetString()!))],
            };
            var blocked = CorrectionRules.Blocked(Person(Text(row, "role"), Language.Fa, Language.De), correction, Parse<CorrectionAction>(Text(row, "action")));
            Assert.True(row.GetProperty("blocked").GetString() == blocked?.Code, $"{row} but C# says {blocked?.Code ?? "allowed"}");
        }
    }

    [Fact]
    public void Every_language_action_gets_the_same_answer()
    {
        foreach (var row in Rows("translations"))
        {
            var live = Flag(row, "live");
            var story = Story(live ? ArticleStatus.Published : ArticleStatus.Draft, Me, Parse<TranslationStatus>(Text(row, "status")), TranslationStatus.NotStarted, live ? [Language.Fa, Language.En] : []);
            story.Translation(Language.En).UpdatedById = Flag(row, "ownText") ? Me : Other;
            story.Translation(Language.En).SourceChangedAt = Flag(row, "sourceChanged") ? DateTimeOffset.UnixEpoch : null;
            var blocked = WorkflowRules.Blocked(Person(Text(row, "role"), Flag(row, "native") ? Language.En : Language.De), story, Language.En, Parse<TranslationAction>(Text(row, "action")));
            Assert.True(row.GetProperty("blocked").GetString() == blocked?.Code, $"{row} but C# says {blocked?.Code ?? "allowed"}");
        }
    }

    [Fact]
    public void Reading_editing_and_confidential_sources_get_the_same_answer()
    {
        foreach (var row in Rows("access"))
        {
            var actor = Person(Text(row, "role"));
            var story = Story(Parse<ArticleStatus>(Text(row, "status")), Flag(row, "own") ? Me : Other, TranslationStatus.Draft, TranslationStatus.Draft);
            Assert.True((Flag(row, "view"), Flag(row, "edit"), Flag(row, "confidential"))
                == (ArticleRules.CanView(actor, story), ArticleRules.CanEdit(actor, story), ArticleRules.CanSeeConfidentialSources(actor, story)), row.ToString());
        }
    }

    [Fact]
    public void Coordinates_are_read_and_placed_the_same()
    {
        foreach (var row in Rows("coordinates"))
            Assert.Equal(row.GetProperty("value").ValueKind == JsonValueKind.Null ? null : row.GetProperty("value").GetDecimal(), PlaceRules.ParseCoordinate(Text(row, "text")));
        foreach (var row in Rows("mapPositions"))
        {
            var p = row.GetProperty("position");
            (double, double)? expected = p.ValueKind == JsonValueKind.Null ? null : (p.GetProperty("x").GetDouble(), p.GetProperty("y").GetDouble());
            Assert.Equal(expected, PlaceRules.MapPosition(row.GetProperty("lat").GetDecimal(), row.GetProperty("lon").GetDecimal()));
        }
    }

    [Fact]
    public void Contract_is_valid_and_lists_the_same_permissions()
    {
        var yaml = new YamlStream();
        using var reader = File.OpenText("fixtures/openapi.yaml");
        yaml.Load(reader); // was invalid YAML from v0.10.0 until this phase
        var schemas = yaml.Documents[0].RootNode["components"]["schemas"];
        Assert.Equal(((YamlSequenceNode)schemas["PermissionCode"]["enum"]).Select(n => n.ToString()), Permissions.All.Select(p => p.Code));
        Assert.Equal(((YamlSequenceNode)schemas["FeatureFlagKey"]["enum"]).Select(n => n.ToString()).Order(), Rows("featureFlags").Select(f => f.GetString()!).Order());
    }
}
