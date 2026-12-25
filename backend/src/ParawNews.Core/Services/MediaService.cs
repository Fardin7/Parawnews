using ParawNews.Core.Abstractions;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;

namespace ParawNews.Core.Services;

public sealed record UpdateMedia(LocalizedPatch? Alt = null, LocalizedPatch? Caption = null, string? Credit = null, MediaStatus? Status = null);

public sealed record NewMedia(string FileName, string ContentType, long Size, ReadOnlyMemory<byte> Head, LocalizedText Alt, LocalizedText Caption, string Credit);

/// <summary>Texts and archive state of images. Uploading waits for file storage (flag fileStorage).</summary>
public sealed class MediaService(IMediaRepository media, IUnitOfWork unit, AuditWriter audit)
{
    public async Task<PagedResult<MediaAsset>> ListAsync(Actor actor, string? search = null, MediaStatus status = MediaStatus.Active, int page = 1, int pageSize = 20, CancellationToken ct = default)
    {
        actor.RequireActive();
        var text = TextRules.NormalizeForSearch(search);
        var found = (await media.ListAllAsync(status, ct)).OrderByDescending(m => m.CreatedAt).ThenBy(m => m.Id)
            .Where(m => TextRules.NormalizeForSearch($"{m.Alt} {m.Caption} {m.Credit} {m.FileName}").Contains(text, StringComparison.Ordinal));
        return PagedResult<MediaAsset>.Of([.. found], page, pageSize);
    }

    public async Task<MediaAsset> GetAsync(Actor actor, Guid id, CancellationToken ct = default)
    {
        actor.RequireActive();
        return await media.FindAsync(id, ct) ?? throw new DomainException(Violation.NotFound());
    }

    /// <summary>Runs every check on a new image, then stops: there is no file storage yet and nothing may pretend otherwise.</summary>
    public Task UploadAsync(Actor actor, NewMedia input)
    {
        actor.Require(Permissions.MediaUpload);
        var errors = new FieldErrors();
        if (MediaRules.CheckFile(input.FileName, input.ContentType, input.Size, input.Head.Span, MediaRules.ReadWidth(input.Head.Span)) is { } key) errors["file"] = key;
        foreach (var (field, message) in MediaRules.CheckTexts(input.Alt, input.Caption, input.Credit)?.Errors ?? new Dictionary<string, string>()) errors[field] = message;
        errors.ToViolation().ThrowIfRefused();
        throw new DomainException(Violation.NotConnected());
    }

    public async Task<MediaAsset> UpdateAsync(Actor actor, Guid id, UpdateMedia patch, int? expectedRevision = null, CancellationToken ct = default)
    {
        if (!actor.CanAny(Permissions.MediaUpload, Permissions.MediaManage)) throw new DomainException(Violation.Forbidden());
        var asset = await media.FindAsync(id, ct) ?? throw new DomainException(Violation.NotFound());
        Guard.Revision(asset.Revision, expectedRevision);
        var archives = patch.Status is { } status && status != asset.Status;
        if (archives) actor.Require(Permissions.MediaManage);

        var alt = patch.Alt?.ApplyTo(asset.Alt) ?? asset.Alt;
        var caption = patch.Caption?.ApplyTo(asset.Caption) ?? asset.Caption;
        var credit = patch.Credit?.Trim() ?? asset.Credit;
        var texts = alt != asset.Alt || caption != asset.Caption || credit != asset.Credit;
        if (texts) MediaRules.CheckTexts(alt, caption, credit).ThrowIfRefused();
        if (!archives && !texts) return asset;

        if (texts)
        {
            if (alt != asset.Alt) asset.Alt = alt;
            if (caption != asset.Caption) asset.Caption = caption;
            asset.Credit = credit;
            audit.Write(actor, "media.update", "media", id.ToString(), "Alt text, caption or credit changed");
        }
        if (archives)
        {
            asset.Status = patch.Status!.Value;
            audit.Write(actor, asset.Status == MediaStatus.Archived ? "media.archive" : "media.restore", "media", id.ToString(),
                asset.Status == MediaStatus.Archived ? "Archived; stories that use it keep it" : "Back in the library");
        }
        asset.Revision++;
        await unit.SaveChangesAsync(ct);
        return asset;
    }
}
