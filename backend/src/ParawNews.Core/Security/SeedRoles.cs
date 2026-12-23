using ParawNews.Core.Common;

namespace ParawNews.Core.Security;

public sealed record SeedRole(string Id, LocalizedText Name, LocalizedText Description, IReadOnlyList<string> PermissionCodes, bool RequiresTwoFactor = true);

/// <summary>The four roles a new system starts with. Afterwards roles are data: administrators edit them or add their own.</summary>
public static class SeedRoles
{
    public const string Reporter = "reporter";
    public const string Editor = "editor";
    public const string Chief = "chief";

    /// <summary>The only role that may hold the dangerous permissions, and it always holds them.</summary>
    public const string Administrator = "admin";

    public static readonly IReadOnlyList<SeedRole> All =
    [
        new("reporter", new("خبرنگار", "Reporter", "Reporter:in"),
            new("خبر خودش را می‌نویسد و برای بازبینی می‌فرستد.", "Writes and submits own stories.", "Schreibt eigene Beiträge und reicht sie ein."),
            [Permissions.ArticleCreate, Permissions.ArticleEditOwn, Permissions.ArticleSubmit, Permissions.TranslationEdit, Permissions.MediaUpload], RequiresTwoFactor: false),
        new("editor", new("دبیر", "Editor", "Redakteur:in"),
            new("خبر را ویرایش، تأیید، زمان‌بندی، منتشر و اصلاح می‌کند و اصلاحیهٔ دیگران را تأیید می‌کند.", "Edits, approves, schedules, publishes and corrects stories, and approves corrections by others.", "Bearbeitet, gibt frei, plant, veröffentlicht und korrigiert Beiträge und gibt Korrekturen anderer frei."),
            [Permissions.ArticleRead, Permissions.ArticleCreate, Permissions.ArticleEditAny, Permissions.ArticleSubmit, Permissions.ArticleReview, Permissions.ArticleApprove, Permissions.ArticleSchedule, Permissions.ArticlePublish, Permissions.ArticleUnpublish, Permissions.ArticleCorrect, Permissions.CorrectionApprove, Permissions.SourceConfidentialView, Permissions.TranslationEdit, Permissions.TranslationApprove, Permissions.BreakingWithdraw, Permissions.MediaUpload, Permissions.MediaManage, Permissions.AuditLogView]),
        new("chief", new("سردبیر", "Chief editor", "Chefredaktion"),
            new("همهٔ کارهای دبیر، به‌علاوهٔ تأیید خبر فوری و مدیریت ساختار.", "Everything an editor does, plus confirming breaking news and managing the structure.", "Alles wie Redaktion, dazu Eilmeldungen bestätigen und Struktur verwalten."),
            [Permissions.ArticleRead, Permissions.ArticleCreate, Permissions.ArticleEditAny, Permissions.ArticleSubmit, Permissions.ArticleReview, Permissions.ArticleApprove, Permissions.ArticleSchedule, Permissions.ArticlePublish, Permissions.ArticleUnpublish, Permissions.ArticleCorrect, Permissions.CorrectionApprove, Permissions.WorkflowOverride, Permissions.SourceConfidentialView, Permissions.TranslationEdit, Permissions.TranslationApprove, Permissions.BreakingConfirm, Permissions.BreakingWithdraw, Permissions.MediaUpload, Permissions.MediaManage, Permissions.CategoryManage, Permissions.ContentTypeManage, Permissions.LocationManage, Permissions.AuditLogView]),
        new("admin", new("تیم فنی", "Administrator", "Administration"),
            new("حساب‌ها، نقش‌ها، ساختار و تنظیمات؛ خبر نمی‌نویسد و منتشر نمی‌کند.", "Accounts, roles, structure and settings; does not write or publish.", "Konten, Rollen, Struktur und Einstellungen; schreibt und veröffentlicht nicht."),
            [Permissions.ArticleRead, Permissions.ArticleDeleteHard, Permissions.MediaManage, Permissions.CategoryManage, Permissions.ContentTypeManage, Permissions.LocationManage, Permissions.UserManage, Permissions.RoleManage, Permissions.AuditLogView]),
    ];
}
