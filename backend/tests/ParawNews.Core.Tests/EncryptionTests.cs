using System.Security.Cryptography;
using ParawNews.Core.Common;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;
using ParawNews.Core.Security;
using ParawNews.Core.Services;

namespace ParawNews.Core.Tests;

public class EncryptionTests
{
    private static readonly string Old = SecretBox.NewKey(), New = SecretBox.NewKey();
    private static SecretBox Box(string current, params (string Id, string Key)[] keys) => new(keys.ToDictionary(k => k.Id, k => k.Key), current);

    // ---- the box

    [Fact]
    public void A_value_opens_only_with_its_key_and_for_its_purpose()
    {
        var box = Box("a", ("a", Old));
        var value = box.Seal("راز", "source:1");
        Assert.Equal("راز", box.Open(value, "source:1"));
        Assert.NotEqual(value, box.Seal("راز", "source:1")); // equal texts cannot be recognised
        Assert.ThrowsAny<CryptographicException>(() => box.Open(value, "source:2"));
        Assert.ThrowsAny<CryptographicException>(() => Box("a", ("a", New)).Open(value, "source:1"));
        Assert.ThrowsAny<CryptographicException>(() => Box("b", ("b", Old)).Open(value, "source:1"));
        var middle = value.Length - 6;
        Assert.ThrowsAny<CryptographicException>(() => box.Open(value[..middle] + (value[middle] == 'A' ? 'B' : 'A') + value[(middle + 1)..], "source:1"));
    }

    [Fact]
    public void A_replaced_key_still_opens_old_values_and_writes_no_new_ones()
    {
        var value = Box("a", ("a", Old)).Seal("text", "x");
        var both = Box("b", ("a", Old), ("b", New));
        Assert.Equal("text", both.Open(value, "x"));
        Assert.False(both.IsCurrent(value));
        Assert.True(both.IsCurrent(both.Seal("text", "x")));
        Assert.Contains(Box("a", ("a", Old)).Fingerprint("text"), both.Fingerprints("text"));
        Assert.NotEqual(Box("a", ("a", Old)).Fingerprint("text"), both.Fingerprint("text"));
    }

    [Theory]
    [InlineData("a", "a", "")]
    [InlineData("a", "a", "c2hvcnQ=")]
    [InlineData("a", "A key", null)]
    [InlineData("b", "a", null)]
    public void A_wrong_key_setting_stops_the_start(string current, string id, string? key) =>
        Assert.Throws<ArgumentException>(() => Box(current, (id, key ?? New)));

    // ---- stories

    /// <summary>Everything that is stored about the story, as text.</summary>
    private static async Task<string> Stored(Newsroom room, Guid id)
    {
        var story = await room.Read(id);
        return string.Join("\n", [
            .. story.Sources.Select(s => $"{s.Label} {s.Url} {s.Note} {s.Sealed}"), .. story.CorrectionProposals.Select(p => p.ContentJson),
            .. (await room.Versions(id)).Select(v => v.SnapshotJson + v.Summary), .. (await room.Audit()).Select(e => e.Summary + e.Reason)]);
    }

    [Fact]
    public async Task A_confidential_source_is_never_stored_readable()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Reporter);
        await room.Update(Newsroom.Reporter, id, new() { Sources = [new(null, new("شهرداری")), new(null, new("", "OMID-LABEL"), "https://omid-link.example/", true, "OMID-NOTE")] });
        await room.Move(Newsroom.Reporter, id, new(ArticleAction.Submit));
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Approve));
        await room.Move(Newsroom.Editor, id, new(ArticleAction.Publish));
        await room.Propose(Newsroom.Editor, id, new(new("متن اصلاح شد")) { Sources = [new(null, new("شهرداری تهران")), new(null, new("", "OMID-SECOND"), null, true, "OMID-NOTE")] });

        var stored = await Stored(room, id);
        Assert.Contains("v1.test.", stored);
        Assert.DoesNotContain("OMID", stored, StringComparison.OrdinalIgnoreCase);
        // Escaped JSON would hide Persian text from the check above.
        Assert.DoesNotContain("omid-", System.Text.RegularExpressions.Regex.Unescape(stored.Replace("\\\"", "")), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Showing_needs_the_right_and_leaves_one_entry_each_time()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Reporter);
        Task<int> Entries() => room.Audit("source.view").ContinueWith(t => t.Result.Count);

        await Expect.Refused("forbidden", () => room.Show(Newsroom.Admin, id));
        await Expect.Refused("not_found", () => room.Show(Newsroom.OtherReporter, id));
        Assert.Equal(0, await Entries());

        foreach (var (who, n) in new[] { (Newsroom.Reporter, 1), (Newsroom.Editor, 2), (Newsroom.Editor, 3) })
        {
            var source = Assert.Single(await room.Show(who, id));
            Assert.Equal(("منبع محرمانه", "phone"), (source.Label.Fa, source.Note));
            Assert.Equal(n, await Entries());
        }
        var entry = (await room.Audit("source.view"))[0];
        Assert.Equal((Newsroom.Editor, "article", id.ToString()), (entry.ActorId, entry.EntityType, entry.EntityId));
        Assert.DoesNotContain("phone", entry.Summary);
    }

    [Fact]
    public async Task Versions_and_corrections_show_their_own_sources()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.Published(Newsroom.Reporter);
        var old = (await room.Versions(id)).MaxBy(v => v.Number)!.Id;
        var kept = (await room.Read(id)).Sources.Single(s => s.IsConfidential).Id;
        var proposal = (await room.Propose(Newsroom.Editor, id, new(new("یادداشت اصلاح", "A note here", "Ein Hinweis"))
            { Sources = [new(null, new("شهرداری")), new(kept, null, null, true), new(null, new("تازه"), null, true)] })).OpenCorrection!;

        Assert.Equal(["منبع محرمانه", "تازه"], (await room.Show(Newsroom.Chief, id, correction: proposal.Id)).Select(s => s.Label.Fa));
        await room.Decide(Newsroom.Chief, id, CorrectionAction.Approve);
        Assert.Equal(["منبع محرمانه", "تازه"], (await room.Show(Newsroom.Chief, id)).Select(s => s.Label.Fa));
        Assert.Equal(["منبع محرمانه"], (await room.Show(Newsroom.Chief, id, version: old)).Select(s => s.Label.Fa));
        Assert.Equal(3, (await room.Audit("source.view")).Count);
    }

    [Fact]
    public async Task An_unopened_source_is_kept_and_never_uncovered_by_a_save()
    {
        using var room = await Newsroom.OpenAsync();
        var id = await room.ReadyDraft(Newsroom.Reporter);
        var secret = (await room.Read(id)).Sources.Single(s => s.IsConfidential);
        var open = new SourceInput(null, new("شهرداری"));

        await room.Update(Newsroom.Editor, id, new() { Sources = [open, new(secret.Id, null, null, true)] });
        var after = (await room.Read(id)).Sources.Single(s => s.IsConfidential);
        Assert.Equal((secret.Id, secret.Sealed), (after.Id, after.Sealed));

        // A changed label replaces it, and the names in other languages stay.
        await room.Update(Newsroom.Editor, id, new() { Sources = [open, new(secret.Id, new(En: "Baker"), null, true, "new note")] });
        var shown = Assert.Single(await room.Show(Newsroom.Editor, id));
        Assert.Equal((new LocalizedText("منبع محرمانه", "Baker"), "new note"), (shown.Label, shown.Note));

        // Made public: only what was sent now.
        await room.Update(Newsroom.Editor, id, new() { Sources = [open, new(secret.Id, new(De: "Bäcker"))] });
        var uncovered = (await room.Read(id)).Sources.Single(s => s.Id == secret.Id);
        Assert.Equal((new LocalizedText(De: "Bäcker"), null, null), (uncovered.Label, uncovered.Note, uncovered.Sealed));
    }

    // ---- accounts

    [Fact]
    public async Task An_address_is_stored_sealed_and_found_after_the_key_is_replaced()
    {
        var user = new User { Id = Guid.NewGuid() };
        new EmailVault(Box("a", ("a", Old))).Set(user, " Neda@Example.org ");
        Assert.DoesNotContain("neda", $"{user.SealedEmail} {user.EmailFingerprint}", StringComparison.OrdinalIgnoreCase);

        var both = new EmailVault(Box("b", ("a", Old), ("b", New)));
        Assert.True(both.Has("neda@example.org")(user));
        Assert.True(both.Renew(user));
        Assert.False(both.Renew(user));
        var onlyNew = new EmailVault(Box("b", ("b", New)));
        Assert.Equal("neda@example.org", onlyNew.Read(user));
        Assert.True(onlyNew.Has("NEDA@example.org")(user));
        Assert.False(onlyNew.Has("")(user));

        using var room = await Newsroom.OpenAsync();
        var actor = await room.As(Newsroom.Reporter);
        Assert.All(await room.Ask<AccountService, IReadOnlyList<AccountView>>(s => s.ListPeopleAsync(actor)), v => Assert.Equal("", v.Email));
    }
}
