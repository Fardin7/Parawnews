using ParawNews.Core.Entities;

namespace ParawNews.Data.Seed;

/// <summary>Starting data, the same as on the public site. New lists on every call: EF Core must not share instances.</summary>
internal static class SeedData
{
    public static IEnumerable<Section> Sections() => Ordered<Section>(
    [
        new() { Id = "politics", Name = new("سیاست", "Politics", "Politik"),
            Description = new("پارلمان‌ها، شوراهای شهر و تصمیم‌هایی که زندگی عمومی را شکل می‌دهند؛ بی‌طرفانه و دقیق.", "Parliaments, city halls and the decisions that shape public life, reported without spin.", "Parlamente, Rathäuser und Entscheidungen, die das öffentliche Leben prägen – sachlich berichtet.") },
        new() { Id = "economy", Name = new("اقتصاد", "Economy", "Wirtschaft"),
            Description = new("اشتغال، قیمت‌ها، کسب‌وکار و تجارت؛ با اعدادی که برای خانواده‌ها مهم است.", "Jobs, prices, businesses and trade, explained with the numbers that matter to households.", "Arbeit, Preise, Unternehmen und Handel – erklärt mit den Zahlen, die für Haushalte zählen.") },
        new() { Id = "culture", Name = new("فرهنگ", "Culture", "Kultur"),
            Description = new("کتاب، موسیقی، میراث فرهنگی و هنر؛ از صحنه‌های محلی تا جشنواره‌های بین‌المللی.", "Books, music, heritage and the arts, from local stages to international festivals.", "Bücher, Musik, Kulturerbe und Kunst – von lokalen Bühnen bis zu internationalen Festivals.") },
        new() { Id = "sports", Name = new("ورزش", "Sports", "Sport"),
            Description = new("نتایج، باشگاه‌ها و ورزشکاران؛ با توجه ویژه به ورزش همگانی و ورزش بانوان.", "Results, clubs and athletes, with room for grassroots and women's sport.", "Ergebnisse, Vereine und Athletinnen und Athleten – mit Platz für Breiten- und Frauensport.") },
        new() { Id = "tech", Name = new("فناوری", "Tech", "Technik"),
            Description = new("علم و فناوری‌ای که زندگی روزمره را تغییر می‌دهد؛ بدون اغراق.", "Science and technology that changes daily life, without the hype.", "Wissenschaft und Technik, die den Alltag verändern – ohne Hype.") },
        new() { Id = "local", Name = new("محلی و منطقه‌ای", "Local & Regional", "Lokales & Regionales"),
            Description = new("محله‌ها، حمل‌ونقل و خدمات شهری در شهرها و مناطقی که پوشش می‌دهیم.", "Neighbourhoods, transport and services in the cities and regions we cover.", "Stadtviertel, Verkehr und Dienstleistungen in den Städten und Regionen, über die wir berichten.") },
    ]);

    public static IEnumerable<ContentType> ContentTypes() => Ordered<ContentType>(
    [
        new() { Id = "news", Name = new("خبر", "News", "Nachricht") },
        new() { Id = "article", Name = new("مقاله", "Article", "Artikel") },
        new() { Id = "report", Name = new("گزارش", "Report", "Bericht") },
    ]);

    public static IEnumerable<Place> Places() => Ordered<Place>(
    [
        new() { Id = "berlin", Name = new("برلین", "Berlin", "Berlin"), Region = new("آلمان", "Germany", "Deutschland"), Latitude = 52.52m, Longitude = 13.4m },
        new() { Id = "cologne", Name = new("کلن", "Cologne", "Köln"), Region = new("آلمان", "Germany", "Deutschland"), Latitude = 50.94m, Longitude = 6.96m },
        new() { Id = "munich", Name = new("مونیخ", "Munich", "München"), Region = new("آلمان", "Germany", "Deutschland"), Latitude = 48.14m, Longitude = 11.58m },
        new() { Id = "kermanshah", Name = new("کرمانشاه", "Kermanshah", "Kermanschah"), Region = new("ایران", "Iran", "Iran"), Latitude = 34.31m, Longitude = 47.07m },
        new() { Id = "tehran", Name = new("تهران", "Tehran", "Teheran"), Region = new("ایران", "Iran", "Iran"), Latitude = 35.69m, Longitude = 51.39m },
        new() { Id = "shiraz", Name = new("شیراز", "Shiraz", "Schiras"), Region = new("ایران", "Iran", "Iran"), Latitude = 29.59m, Longitude = 52.58m },
    ]);

    /// <summary>Keys of the contract's FeatureFlagKey. A switch only counts once the integration is connected (ConnectedFeatures), so what a host connects is on from the start.</summary>
    public static IEnumerable<FeatureFlag> FeatureFlags() =>
    [
        new() { Key = "aiTranslation", PlannedFor = "Provider decision open (cost, privacy) — Hedi, Elena" },
        new() { Key = "realAuth", IsEnabled = true, PlannedFor = "C# back end + identity provider (architecture sync)" },
        new() { Key = "passwordReset", PlannedFor = "C# back end + email" },
        new() { Key = "serverPermissions", IsEnabled = true, PlannedFor = "C# Admin.Api" },
        new() { Key = "externalSignIn", IsEnabled = true, PlannedFor = "Microsoft chosen (2026-12-23); the connection to Microsoft is not set up yet" },
        new() { Key = "twoFactorAuth", IsEnabled = true, PlannedFor = "Identity provider; required for editors, chief editor, administrators" },
        new() { Key = "fileStorage", PlannedFor = "C# back end + storage" },
        new() { Key = "scheduledPublishing", PlannedFor = "C# back end job runner" },
        new() { Key = "emailNotifications", PlannedFor = "C# back end + email provider" },
    ];

    private static T[] Ordered<T>(T[] terms) where T : Term
    {
        for (var i = 0; i < terms.Length; i++) (terms[i].Slug, terms[i].Order) = (terms[i].Id, i + 1);
        return terms;
    }
}
