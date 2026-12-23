using ParawNews.Core.Common;

namespace ParawNews.Core.Security;

public enum PermissionArea { Articles, Translation, Breaking, Media, Structure, Users, Audit }

public sealed record PermissionDefinition(string Code, PermissionArea Area, LocalizedText Name, bool Dangerous = false);

/// <summary>
/// The FIXED permission list. Administrators combine these into roles; nobody can add one at runtime. A test keeps it
/// equal to the PermissionCode enum in contracts/openapi.yaml.
/// </summary>
public static class Permissions
{
    public const string ArticleRead = "article.read";
    public const string ArticleCreate = "article.create";
    public const string ArticleEditOwn = "article.edit.own";
    public const string ArticleEditAny = "article.edit.any";
    public const string ArticleSubmit = "article.submit";
    public const string ArticleReview = "article.review";
    public const string ArticleApprove = "article.approve";
    public const string ArticleSchedule = "article.schedule";
    public const string ArticlePublish = "article.publish";
    public const string ArticleUnpublish = "article.unpublish";
    public const string ArticleCorrect = "article.correct";
    public const string CorrectionApprove = "correction.approve";
    public const string WorkflowOverride = "workflow.override";
    public const string SourceConfidentialView = "source.confidential.view";
    public const string ArticleDeleteHard = "article.delete.hard";
    public const string TranslationEdit = "translation.edit";
    public const string TranslationApprove = "translation.approve";
    public const string BreakingConfirm = "breaking.confirm";
    public const string BreakingWithdraw = "breaking.withdraw";
    public const string MediaUpload = "media.upload";
    public const string MediaManage = "media.manage";
    public const string CategoryManage = "category.manage";
    public const string ContentTypeManage = "contenttype.manage";
    public const string LocationManage = "location.manage";
    public const string UserManage = "user.manage";
    public const string RoleManage = "role.manage";
    public const string AuditLogView = "auditlog.view";

    /// <summary>In display order. Dangerous = Administrator role only, never granted directly.</summary>
    public static readonly IReadOnlyList<PermissionDefinition> All =
    [
        new(ArticleRead, PermissionArea.Articles, new("خواندن همهٔ خبرها", "Read all stories", "Alle Beiträge lesen")),
        new(ArticleCreate, PermissionArea.Articles, new("نوشتن خبر تازه", "Create stories", "Beiträge anlegen")),
        new(ArticleEditOwn, PermissionArea.Articles, new("ویرایش پیش‌نویس‌های خود", "Edit own drafts", "Eigene Entwürfe bearbeiten")),
        new(ArticleEditAny, PermissionArea.Articles, new("ویرایش همهٔ خبرها، جابه‌جایی دسته، بازگرداندن نسخه", "Edit any story, move it between categories, restore versions", "Alle Beiträge bearbeiten, Kategorie ändern, Versionen wiederherstellen")),
        new(ArticleSubmit, PermissionArea.Articles, new("فرستادن برای بازبینی", "Submit for review", "Zur Prüfung einreichen")),
        new(ArticleReview, PermissionArea.Articles, new("بازبینی و بازگرداندن با یادداشت", "Review and send back with a comment", "Prüfen und mit Kommentar zurückgeben")),
        new(ArticleApprove, PermissionArea.Articles, new("تأیید خبر", "Approve stories", "Beiträge freigeben")),
        new(ArticleSchedule, PermissionArea.Articles, new("زمان‌بندی انتشار", "Schedule publishing", "Veröffentlichung planen")),
        new(ArticlePublish, PermissionArea.Articles, new("انتشار", "Publish", "Veröffentlichen")),
        new(ArticleUnpublish, PermissionArea.Articles, new("برداشتن از انتشار (با دلیل) و بازگرداندن", "Unpublish (with a reason) and bring back", "Zurückziehen (mit Grund) und wiederherstellen")),
        new(ArticleCorrect, PermissionArea.Articles, new("اصلاح خبر منتشرشده", "Correct published stories", "Veröffentlichte Beiträge korrigieren")),
        new(CorrectionApprove, PermissionArea.Articles, new("تأیید اصلاحیه‌ها", "Approve corrections", "Korrekturen freigeben")),
        new(WorkflowOverride, PermissionArea.Articles, new("تأیید خبر خود (استثنای قانون چهار چشم)", "Approve own story (four-eyes exception)", "Eigenen Beitrag freigeben (Ausnahme Vier-Augen-Prinzip)")),
        new(SourceConfidentialView, PermissionArea.Articles, new("دیدن منابع محرمانه", "See confidential sources", "Vertrauliche Quellen sehen")),
        new(ArticleDeleteHard, PermissionArea.Articles, new("حذف همیشگی", "Permanently delete records", "Endgültig löschen"), Dangerous: true),
        new(TranslationEdit, PermissionArea.Translation, new("نوشتن و ویرایش ترجمه", "Write and edit translations", "Übersetzungen schreiben und bearbeiten")),
        new(TranslationApprove, PermissionArea.Translation, new("تأیید ترجمه (فقط در زبان‌های بازبینی خود)", "Approve translations (own review languages only)", "Übersetzungen freigeben (nur eigene Prüfsprachen)")),
        new(BreakingConfirm, PermissionArea.Breaking, new("تأیید خبر فوری برای نوار خبر", "Confirm breaking news for the ticker", "Eilmeldungen für den Ticker bestätigen")),
        new(BreakingWithdraw, PermissionArea.Breaking, new("برداشتن خبر از نوار خبر فوری", "Remove an item from the ticker", "Meldung aus dem Ticker nehmen")),
        new(MediaUpload, PermissionArea.Media, new("بارگذاری تصویر", "Upload media", "Medien hochladen")),
        new(MediaManage, PermissionArea.Media, new("مدیریت کتابخانهٔ رسانه (ویرایش، بایگانی، بازگرداندن)", "Manage the media library (edit, archive, restore)", "Mediathek verwalten (bearbeiten, archivieren, wiederherstellen)")),
        new(CategoryManage, PermissionArea.Structure, new("مدیریت دسته‌ها", "Manage categories", "Kategorien verwalten")),
        new(ContentTypeManage, PermissionArea.Structure, new("مدیریت نوع‌های مطلب", "Manage content types", "Inhaltstypen verwalten")),
        new(LocationManage, PermissionArea.Structure, new("مدیریت مکان‌ها", "Manage locations", "Orte verwalten")),
        new(UserManage, PermissionArea.Users, new("مدیریت کاربران و دسترسی‌های مستقیم", "Manage users and direct permissions", "Benutzer und direkte Rechte verwalten"), Dangerous: true),
        new(RoleManage, PermissionArea.Users, new("مدیریت نقش‌ها و تنظیمات", "Manage roles and settings", "Rollen und Einstellungen verwalten"), Dangerous: true),
        new(AuditLogView, PermissionArea.Audit, new("دیدن گزارش فعالیت‌ها", "View the audit log", "Protokoll einsehen")),
    ];

    public static readonly IReadOnlySet<string> Codes = All.Select(p => p.Code).ToHashSet();
    public static readonly IReadOnlySet<string> Dangerous = All.Where(p => p.Dangerous).Select(p => p.Code).ToHashSet();

    public static bool IsDangerous(string code) => Dangerous.Contains(code);

    /// <summary>Codes in the fixed order; unknown codes and duplicates are dropped.</summary>
    public static IReadOnlyList<string> InOrder(IEnumerable<string> codes)
    {
        var wanted = codes.ToHashSet();
        return [.. All.Where(p => wanted.Contains(p.Code)).Select(p => p.Code)];
    }
}
