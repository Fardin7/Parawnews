using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using ParawNews.Core.Entities;
using ParawNews.Core.Rules;

namespace ParawNews.Data.Configurations;

internal abstract class TermConfiguration<T> : IEntityTypeConfiguration<T> where T : Term
{
    public virtual void Configure(EntityTypeBuilder<T> b)
    {
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).HasMaxLength(TaxonomyRules.SlugMax);
        b.Property(x => x.Slug).HasMaxLength(TaxonomyRules.SlugMax);
        b.HasIndex(x => x.Slug).IsUnique();
        b.Localized(x => x.Name, TaxonomyRules.NameMax);
        b.Revisioned(x => x.Revision);
    }
}

internal sealed class SectionConfiguration : TermConfiguration<Section>
{
    public override void Configure(EntityTypeBuilder<Section> b)
    {
        base.Configure(b);
        b.Localized(x => x.Description, 500);
        b.HasOne<Section>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class ContentTypeConfiguration : TermConfiguration<ContentType>;

internal sealed class PlaceConfiguration : TermConfiguration<Place>
{
    public override void Configure(EntityTypeBuilder<Place> b)
    {
        base.Configure(b);
        b.Localized(x => x.Region, PlaceRules.RegionMax);
        b.Property(x => x.Latitude).HasPrecision(9, PlaceRules.Decimals);
        b.Property(x => x.Longitude).HasPrecision(9, PlaceRules.Decimals);
    }
}

internal sealed class ArticleConfiguration : IEntityTypeConfiguration<Article>
{
    public void Configure(EntityTypeBuilder<Article> b)
    {
        b.Property(x => x.Id).ValueGeneratedNever();
        b.Property(x => x.Slug).HasMaxLength(100);
        b.HasIndex(x => x.Slug).IsUnique();
        b.HasIndex(x => new { x.Status, x.PublishedAt });
        b.Property(x => x.UnpublishReason).HasMaxLength(TextRules.ReasonMax);
        b.PrimitiveCollection(x => x.PublishedLanguages).ElementType().HasConversion<string>();
        b.HasOne<ContentType>().WithMany().HasForeignKey(x => x.TypeId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<Place>().WithMany().HasForeignKey(x => x.PlaceId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.AuthorId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedById).OnDelete(DeleteBehavior.Restrict);
        b.HasMany(x => x.Sections).WithOne().HasForeignKey(x => x.ArticleId);
        b.HasMany(x => x.Translations).WithOne().HasForeignKey(x => x.ArticleId);
        b.HasMany(x => x.Sources).WithOne().HasForeignKey(x => x.ArticleId);
        b.HasMany(x => x.Images).WithOne().HasForeignKey(x => x.ArticleId);
        b.HasMany(x => x.Corrections).WithOne().HasForeignKey(x => x.ArticleId);
        b.HasMany(x => x.CorrectionProposals).WithOne().HasForeignKey(x => x.ArticleId);
        b.OwnsOne(x => x.LastReview, r => r.Property(x => x.Text).HasMaxLength(WorkflowRules.CommentMax));
        b.Navigation(x => x.LastReview).IsRequired();
        b.OwnsOne(x => x.Breaking, r =>
        {
            r.Property(x => x.WithdrawReason).HasMaxLength(TextRules.ReasonMax);
            r.OwnsOne(x => x.TickerLabel);
            r.Navigation(x => x.TickerLabel).IsRequired();
        });
        b.Navigation(x => x.Breaking).IsRequired();
        b.Ignore(x => x.SectionIds);
        b.Ignore(x => x.OpenCorrection);
        b.Revisioned(x => x.Revision);
    }
}

internal sealed class ArticleSectionConfiguration : IEntityTypeConfiguration<ArticleSection>
{
    public void Configure(EntityTypeBuilder<ArticleSection> b)
    {
        b.HasKey(x => new { x.ArticleId, x.SectionId });
        b.HasOne<Section>().WithMany().HasForeignKey(x => x.SectionId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class ArticleTranslationConfiguration : IEntityTypeConfiguration<ArticleTranslation>
{
    public void Configure(EntityTypeBuilder<ArticleTranslation> b)
    {
        b.HasKey(x => new { x.ArticleId, x.Language });
        b.Property(x => x.Headline).HasMaxLength(ArticleRules.HeadlineMax);
        b.Property(x => x.Standfirst).HasMaxLength(ArticleRules.StandfirstMax);
        b.OwnsOne(x => x.LastReview, r => r.Property(x => x.Text).HasMaxLength(WorkflowRules.CommentMax));
        b.Navigation(x => x.LastReview).IsRequired();
    }
}

internal sealed class SourceConfiguration : IEntityTypeConfiguration<Source>
{
    public void Configure(EntityTypeBuilder<Source> b)
    {
        b.Property(x => x.Id).ValueGeneratedNever();
        b.Localized(x => x.Label, ArticleRules.SourceLabelMax);
        b.Property(x => x.Url).HasMaxLength(2000);
        b.Property(x => x.Note).HasMaxLength(ArticleRules.SourceNoteMax);
    }
}

internal sealed class ArticleImageConfiguration : IEntityTypeConfiguration<ArticleImage>
{
    public void Configure(EntityTypeBuilder<ArticleImage> b)
    {
        b.HasKey(x => new { x.ArticleId, x.MediaId });
        b.HasOne<MediaAsset>().WithMany().HasForeignKey(x => x.MediaId).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class ArticleCorrectionConfiguration : IEntityTypeConfiguration<ArticleCorrection>
{
    public void Configure(EntityTypeBuilder<ArticleCorrection> b)
    {
        b.Property(x => x.Id).ValueGeneratedNever();
        b.Property(x => x.Note).HasMaxLength(ArticleRules.CorrectionNoteMax);
    }
}

internal sealed class CorrectionProposalConfiguration : IEntityTypeConfiguration<CorrectionProposal>
{
    public void Configure(EntityTypeBuilder<CorrectionProposal> b)
    {
        b.Property(x => x.Id).ValueGeneratedNever();
        b.HasIndex(x => new { x.ArticleId, x.Status });
        b.Property(x => x.Note).HasMaxLength(ArticleRules.CorrectionNoteMax);
        b.Property(x => x.DecisionComment).HasMaxLength(WorkflowRules.CommentMax);
        b.PrimitiveCollection(x => x.Languages).ElementType().HasConversion<string>();
        b.HasOne<User>().WithMany().HasForeignKey(x => x.ProposedById).OnDelete(DeleteBehavior.Restrict);
    }
}

internal sealed class ArticleVersionConfiguration : IEntityTypeConfiguration<ArticleVersion>
{
    public void Configure(EntityTypeBuilder<ArticleVersion> b)
    {
        b.Property(x => x.Id).ValueGeneratedNever();
        b.HasIndex(x => new { x.ArticleId, x.Number }).IsUnique();
        b.HasOne<Article>().WithMany().HasForeignKey(x => x.ArticleId);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedById).OnDelete(DeleteBehavior.Restrict);
        b.Property(x => x.CorrectionNote).HasMaxLength(ArticleRules.CorrectionNoteMax);
    }
}

internal sealed class MediaAssetConfiguration : IEntityTypeConfiguration<MediaAsset>
{
    public void Configure(EntityTypeBuilder<MediaAsset> b)
    {
        b.Property(x => x.Id).ValueGeneratedNever();
        b.Property(x => x.Url).HasMaxLength(500);
        b.Property(x => x.FileName).HasMaxLength(260);
        b.Property(x => x.MimeType).HasMaxLength(60);
        b.Localized(x => x.Alt, MediaRules.AltMax);
        b.Localized(x => x.Caption, MediaRules.CaptionMax);
        b.Property(x => x.Credit).HasMaxLength(MediaRules.CreditMax);
        b.HasOne<User>().WithMany().HasForeignKey(x => x.UploadedById).OnDelete(DeleteBehavior.Restrict);
        b.Revisioned(x => x.Revision);
    }
}

internal sealed class AuditLogEntryConfiguration : IEntityTypeConfiguration<AuditLogEntry>
{
    public void Configure(EntityTypeBuilder<AuditLogEntry> b)
    {
        b.Property(x => x.Id).ValueGeneratedNever();
        b.Property(x => x.ActorRoleId).HasMaxLength(TaxonomyRules.SlugMax);
        b.Property(x => x.Action).HasMaxLength(60);
        b.Property(x => x.EntityType).HasMaxLength(40);
        b.Property(x => x.EntityId).HasMaxLength(100);
        b.HasIndex(x => x.At);
        b.HasIndex(x => new { x.EntityType, x.EntityId });
    }
}

internal sealed class FeatureFlagConfiguration : IEntityTypeConfiguration<FeatureFlag>
{
    public void Configure(EntityTypeBuilder<FeatureFlag> b)
    {
        b.HasKey(x => x.Key);
        b.Property(x => x.Key).HasMaxLength(60);
        b.Property(x => x.PlannedFor).HasMaxLength(300);
    }
}
