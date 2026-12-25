-- What each program may do in the database. Run after 01-tables.sql, again after every new migration, with an account
-- that owns the database. It creates no logins and no passwords: see README.md.
-- A new table is closed for both APIs until it is added here; a test compares this file with the tables.

IF DATABASE_PRINCIPAL_ID('parawnews_admin_api') IS NULL CREATE ROLE parawnews_admin_api;
IF DATABASE_PRINCIPAL_ID('parawnews_public_api') IS NULL CREATE ROLE parawnews_public_api;
GO

-- ---------------------------------------------------------------- Admin API
-- Never changes a table's structure, an audit entry or an old version. Versions can only disappear with their whole
-- story (hard delete for data protection requests, administrators only).

GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.Articles TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.ArticleSection TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.ArticleTranslation TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.ArticleImage TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.ArticleCorrection TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.CorrectionProposal TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.Source TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.Users TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.UserPermissionGrants TO parawnews_admin_api;
GRANT SELECT, INSERT, DELETE ON dbo.RolePermission TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE ON dbo.Roles TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE ON dbo.Permissions TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE ON dbo.Sections TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE ON dbo.ContentTypes TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE ON dbo.Places TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE ON dbo.Media TO parawnews_admin_api;
GRANT SELECT, INSERT, UPDATE ON dbo.FeatureFlags TO parawnews_admin_api;
GRANT SELECT, INSERT, DELETE ON dbo.ArticleVersions TO parawnews_admin_api;
GRANT SELECT, INSERT ON dbo.AuditLog TO parawnews_admin_api;
GRANT SELECT ON dbo.__EFMigrationsHistory TO parawnews_admin_api;
-- Also when somebody later adds the account to a wider role.
DENY UPDATE, DELETE ON dbo.AuditLog TO parawnews_admin_api;
DENY UPDATE ON dbo.ArticleVersions TO parawnews_admin_api;
GO

-- ---------------------------------------------------------------- Public API
-- Reads single columns and writes nothing. No audit log, versions, waiting corrections, addresses or sealed sources.

GRANT SELECT ON dbo.Sections TO parawnews_public_api;
GRANT SELECT ON dbo.Places TO parawnews_public_api;
GRANT SELECT ON dbo.ArticleSection TO parawnews_public_api;
GRANT SELECT ON dbo.ArticleImage TO parawnews_public_api;
GRANT SELECT ON dbo.Articles (Id, Slug, Status, PlaceId, AuthorId, IsBylineHidden, PublishedAt, PublishedLanguages, IsBreaking,
    Breaking_ConfirmedAt, Breaking_TickerLabel_Fa, Breaking_TickerLabel_En, Breaking_TickerLabel_De) TO parawnews_public_api;
GRANT SELECT ON dbo.ArticleTranslation (ArticleId, Language, Status, Headline, Standfirst, KeyPoints, BodyHtml) TO parawnews_public_api;
GRANT SELECT ON dbo.ArticleCorrection (Id, ArticleId, At, Notes_Fa, Notes_En, Notes_De) TO parawnews_public_api;
GRANT SELECT ON dbo.Source (Id, ArticleId, Position, IsConfidential, Label_Fa, Label_En, Label_De, Url) TO parawnews_public_api;
GRANT SELECT ON dbo.Media (Id, Url, Alt_Fa, Alt_En, Alt_De, Caption_Fa, Caption_En, Caption_De, Credit, Width, Height) TO parawnews_public_api;
GRANT SELECT ON dbo.Users (Id, DisplayName_Fa, DisplayName_En, DisplayName_De) TO parawnews_public_api;
GO
