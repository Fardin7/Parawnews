IF OBJECT_ID(N'[__EFMigrationsHistory]') IS NULL
BEGIN
    CREATE TABLE [__EFMigrationsHistory] (
        [MigrationId] nvarchar(150) NOT NULL,
        [ProductVersion] nvarchar(32) NOT NULL,
        CONSTRAINT [PK___EFMigrationsHistory] PRIMARY KEY ([MigrationId])
    );
END;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [AuditLog] (
        [Id] uniqueidentifier NOT NULL,
        [At] datetime2 NOT NULL,
        [ActorId] uniqueidentifier NOT NULL,
        [ActorRoleId] nvarchar(60) NOT NULL,
        [Action] nvarchar(60) NOT NULL,
        [EntityType] nvarchar(40) NOT NULL,
        [EntityId] nvarchar(100) NOT NULL,
        [Summary] nvarchar(max) NOT NULL,
        [Reason] nvarchar(max) NULL,
        CONSTRAINT [PK_AuditLog] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [ContentTypes] (
        [Id] nvarchar(60) NOT NULL,
        [Slug] nvarchar(60) NOT NULL,
        [Name_Fa] nvarchar(60) NOT NULL,
        [Name_En] nvarchar(60) NOT NULL,
        [Name_De] nvarchar(60) NOT NULL,
        [IsActive] bit NOT NULL,
        [Order] int NOT NULL,
        [Revision] int NOT NULL,
        CONSTRAINT [PK_ContentTypes] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [FeatureFlags] (
        [Key] nvarchar(60) NOT NULL,
        [IsEnabled] bit NOT NULL,
        [PlannedFor] nvarchar(300) NOT NULL,
        CONSTRAINT [PK_FeatureFlags] PRIMARY KEY ([Key])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [Permissions] (
        [Code] nvarchar(60) NOT NULL,
        [Area] nvarchar(40) NOT NULL,
        [Name_Fa] nvarchar(200) NOT NULL,
        [Name_En] nvarchar(200) NOT NULL,
        [Name_De] nvarchar(200) NOT NULL,
        [IsDangerous] bit NOT NULL,
        [Order] int NOT NULL,
        CONSTRAINT [PK_Permissions] PRIMARY KEY ([Code])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [Places] (
        [Id] nvarchar(60) NOT NULL,
        [Region_Fa] nvarchar(60) NOT NULL,
        [Region_En] nvarchar(60) NOT NULL,
        [Region_De] nvarchar(60) NOT NULL,
        [Latitude] decimal(9,6) NOT NULL,
        [Longitude] decimal(9,6) NOT NULL,
        [Slug] nvarchar(60) NOT NULL,
        [Name_Fa] nvarchar(60) NOT NULL,
        [Name_En] nvarchar(60) NOT NULL,
        [Name_De] nvarchar(60) NOT NULL,
        [IsActive] bit NOT NULL,
        [Order] int NOT NULL,
        [Revision] int NOT NULL,
        CONSTRAINT [PK_Places] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [Roles] (
        [Id] nvarchar(60) NOT NULL,
        [Name_Fa] nvarchar(60) NOT NULL,
        [Name_En] nvarchar(60) NOT NULL,
        [Name_De] nvarchar(60) NOT NULL,
        [Description_Fa] nvarchar(300) NOT NULL,
        [Description_En] nvarchar(300) NOT NULL,
        [Description_De] nvarchar(300) NOT NULL,
        [IsActive] bit NOT NULL,
        [RequiresTwoFactor] bit NOT NULL,
        [Order] int NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [Revision] int NOT NULL,
        CONSTRAINT [PK_Roles] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [Sections] (
        [Id] nvarchar(60) NOT NULL,
        [ParentId] nvarchar(60) NULL,
        [Description_Fa] nvarchar(500) NOT NULL,
        [Description_En] nvarchar(500) NOT NULL,
        [Description_De] nvarchar(500) NOT NULL,
        [Slug] nvarchar(60) NOT NULL,
        [Name_Fa] nvarchar(60) NOT NULL,
        [Name_En] nvarchar(60) NOT NULL,
        [Name_De] nvarchar(60) NOT NULL,
        [IsActive] bit NOT NULL,
        [Order] int NOT NULL,
        [Revision] int NOT NULL,
        CONSTRAINT [PK_Sections] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Sections_Sections_ParentId] FOREIGN KEY ([ParentId]) REFERENCES [Sections] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [RolePermission] (
        [RoleId] nvarchar(60) NOT NULL,
        [PermissionCode] nvarchar(60) NOT NULL,
        CONSTRAINT [PK_RolePermission] PRIMARY KEY ([RoleId], [PermissionCode]),
        CONSTRAINT [FK_RolePermission_Permissions_PermissionCode] FOREIGN KEY ([PermissionCode]) REFERENCES [Permissions] ([Code]) ON DELETE NO ACTION,
        CONSTRAINT [FK_RolePermission_Roles_RoleId] FOREIGN KEY ([RoleId]) REFERENCES [Roles] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [Users] (
        [Id] uniqueidentifier NOT NULL,
        [DisplayName_Fa] nvarchar(120) NOT NULL,
        [DisplayName_En] nvarchar(120) NOT NULL,
        [DisplayName_De] nvarchar(120) NOT NULL,
        [SealedEmail] nvarchar(1200) NOT NULL,
        [EmailFingerprint] nvarchar(64) NOT NULL,
        [ExternalSubjectId] nvarchar(200) NULL,
        [RoleId] nvarchar(60) NOT NULL,
        [Status] nvarchar(40) NOT NULL,
        [ReviewLanguages] nvarchar(max) NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [InvitedAt] datetime2 NULL,
        [InvitedById] uniqueidentifier NULL,
        [FirstSignInAt] datetime2 NULL,
        [LastSeenAt] datetime2 NULL,
        [Revision] int NOT NULL,
        CONSTRAINT [PK_Users] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Users_Roles_RoleId] FOREIGN KEY ([RoleId]) REFERENCES [Roles] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [Articles] (
        [Id] uniqueidentifier NOT NULL,
        [Slug] nvarchar(100) NOT NULL,
        [Status] nvarchar(40) NOT NULL,
        [TypeId] nvarchar(60) NOT NULL,
        [PlaceId] nvarchar(60) NULL,
        [Tags] nvarchar(max) NOT NULL,
        [AuthorId] uniqueidentifier NOT NULL,
        [IsBylineHidden] bit NOT NULL,
        [IsBreaking] bit NOT NULL,
        [Breaking_FlaggedById] uniqueidentifier NULL,
        [Breaking_FlaggedAt] datetime2 NULL,
        [Breaking_ConfirmedById] uniqueidentifier NULL,
        [Breaking_ConfirmedAt] datetime2 NULL,
        [Breaking_TickerLabel_Fa] nvarchar(max) NOT NULL,
        [Breaking_TickerLabel_En] nvarchar(max) NOT NULL,
        [Breaking_TickerLabel_De] nvarchar(max) NOT NULL,
        [Breaking_WithdrawnById] uniqueidentifier NULL,
        [Breaking_WithdrawnAt] datetime2 NULL,
        [Breaking_WithdrawReason] nvarchar(1000) NULL,
        [LastReview_ById] uniqueidentifier NULL,
        [LastReview_At] datetime2 NULL,
        [LastReview_Text] nvarchar(2000) NULL,
        [Deadline] datetime2 NULL,
        [ScheduledAt] datetime2 NULL,
        [PublishedAt] datetime2 NULL,
        [LastPublishedAt] datetime2 NULL,
        [PublishedById] uniqueidentifier NULL,
        [PublishedLanguages] nvarchar(max) NOT NULL,
        [CorrectedAt] datetime2 NULL,
        [UnpublishedAt] datetime2 NULL,
        [UnpublishedById] uniqueidentifier NULL,
        [UnpublishReason] nvarchar(1000) NULL,
        [ApprovedById] uniqueidentifier NULL,
        [ApprovedAt] datetime2 NULL,
        [CreatedAt] datetime2 NOT NULL,
        [CreatedById] uniqueidentifier NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        [Revision] int NOT NULL,
        CONSTRAINT [PK_Articles] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Articles_ContentTypes_TypeId] FOREIGN KEY ([TypeId]) REFERENCES [ContentTypes] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Articles_Places_PlaceId] FOREIGN KEY ([PlaceId]) REFERENCES [Places] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Articles_Users_AuthorId] FOREIGN KEY ([AuthorId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_Articles_Users_CreatedById] FOREIGN KEY ([CreatedById]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [Media] (
        [Id] uniqueidentifier NOT NULL,
        [Url] nvarchar(500) NOT NULL,
        [FileName] nvarchar(260) NOT NULL,
        [MimeType] nvarchar(60) NOT NULL,
        [SizeBytes] bigint NOT NULL,
        [Width] int NOT NULL,
        [Height] int NOT NULL,
        [Alt_Fa] nvarchar(250) NOT NULL,
        [Alt_En] nvarchar(250) NOT NULL,
        [Alt_De] nvarchar(250) NOT NULL,
        [Caption_Fa] nvarchar(300) NOT NULL,
        [Caption_En] nvarchar(300) NOT NULL,
        [Caption_De] nvarchar(300) NOT NULL,
        [Credit] nvarchar(200) NOT NULL,
        [Status] nvarchar(40) NOT NULL,
        [UploadedById] uniqueidentifier NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [Revision] int NOT NULL,
        CONSTRAINT [PK_Media] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Media_Users_UploadedById] FOREIGN KEY ([UploadedById]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [UserPermissionGrants] (
        [Id] uniqueidentifier NOT NULL,
        [UserId] uniqueidentifier NOT NULL,
        [PermissionCode] nvarchar(60) NOT NULL,
        [Reason] nvarchar(1000) NOT NULL,
        [GrantedById] uniqueidentifier NOT NULL,
        [GrantedAt] datetime2 NOT NULL,
        [ExpiresAt] datetime2 NULL,
        [RemovedById] uniqueidentifier NULL,
        [RemovedAt] datetime2 NULL,
        [RemovalReason] nvarchar(1000) NULL,
        CONSTRAINT [PK_UserPermissionGrants] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_UserPermissionGrants_Permissions_PermissionCode] FOREIGN KEY ([PermissionCode]) REFERENCES [Permissions] ([Code]) ON DELETE NO ACTION,
        CONSTRAINT [FK_UserPermissionGrants_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [ArticleCorrection] (
        [Id] uniqueidentifier NOT NULL,
        [ArticleId] uniqueidentifier NOT NULL,
        [At] datetime2 NOT NULL,
        [ById] uniqueidentifier NOT NULL,
        [ApprovedById] uniqueidentifier NOT NULL,
        [Notes_Fa] nvarchar(1000) NOT NULL,
        [Notes_En] nvarchar(1000) NOT NULL,
        [Notes_De] nvarchar(1000) NOT NULL,
        CONSTRAINT [PK_ArticleCorrection] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ArticleCorrection_Articles_ArticleId] FOREIGN KEY ([ArticleId]) REFERENCES [Articles] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [ArticleSection] (
        [ArticleId] uniqueidentifier NOT NULL,
        [SectionId] nvarchar(60) NOT NULL,
        [Position] int NOT NULL,
        CONSTRAINT [PK_ArticleSection] PRIMARY KEY ([ArticleId], [SectionId]),
        CONSTRAINT [FK_ArticleSection_Articles_ArticleId] FOREIGN KEY ([ArticleId]) REFERENCES [Articles] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_ArticleSection_Sections_SectionId] FOREIGN KEY ([SectionId]) REFERENCES [Sections] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [ArticleTranslation] (
        [ArticleId] uniqueidentifier NOT NULL,
        [Language] nvarchar(40) NOT NULL,
        [Status] nvarchar(40) NOT NULL,
        [Headline] nvarchar(200) NOT NULL,
        [Standfirst] nvarchar(400) NOT NULL,
        [KeyPoints] nvarchar(max) NOT NULL,
        [BodyHtml] nvarchar(max) NOT NULL,
        [Origin] nvarchar(40) NOT NULL,
        [ReviewerId] uniqueidentifier NULL,
        [ReviewedAt] datetime2 NULL,
        [SourceChangedAt] datetime2 NULL,
        [LastReview_ById] uniqueidentifier NULL,
        [LastReview_At] datetime2 NULL,
        [LastReview_Text] nvarchar(2000) NULL,
        [UpdatedAt] datetime2 NULL,
        [UpdatedById] uniqueidentifier NULL,
        CONSTRAINT [PK_ArticleTranslation] PRIMARY KEY ([ArticleId], [Language]),
        CONSTRAINT [FK_ArticleTranslation_Articles_ArticleId] FOREIGN KEY ([ArticleId]) REFERENCES [Articles] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [ArticleVersions] (
        [Id] uniqueidentifier NOT NULL,
        [ArticleId] uniqueidentifier NOT NULL,
        [Number] int NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [CreatedById] uniqueidentifier NOT NULL,
        [ApprovedById] uniqueidentifier NULL,
        [Kind] nvarchar(40) NOT NULL,
        [Summary] nvarchar(max) NOT NULL,
        [CorrectionNotes_Fa] nvarchar(1000) NOT NULL,
        [CorrectionNotes_En] nvarchar(1000) NOT NULL,
        [CorrectionNotes_De] nvarchar(1000) NOT NULL,
        [RestoredFromId] uniqueidentifier NULL,
        [SnapshotJson] nvarchar(max) NOT NULL,
        CONSTRAINT [PK_ArticleVersions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_ArticleVersions_Articles_ArticleId] FOREIGN KEY ([ArticleId]) REFERENCES [Articles] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_ArticleVersions_Users_CreatedById] FOREIGN KEY ([CreatedById]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [CorrectionProposal] (
        [Id] uniqueidentifier NOT NULL,
        [ArticleId] uniqueidentifier NOT NULL,
        [Status] nvarchar(40) NOT NULL,
        [ProposedById] uniqueidentifier NOT NULL,
        [ProposedAt] datetime2 NOT NULL,
        [Notes_Fa] nvarchar(1000) NOT NULL,
        [Notes_En] nvarchar(1000) NOT NULL,
        [Notes_De] nvarchar(1000) NOT NULL,
        [Languages] nvarchar(max) NOT NULL,
        [ContentJson] nvarchar(max) NOT NULL,
        [RestoredFromId] uniqueidentifier NULL,
        [DecidedById] uniqueidentifier NULL,
        [DecidedAt] datetime2 NULL,
        [DecisionComment] nvarchar(2000) NULL,
        CONSTRAINT [PK_CorrectionProposal] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_CorrectionProposal_Articles_ArticleId] FOREIGN KEY ([ArticleId]) REFERENCES [Articles] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_CorrectionProposal_Users_ProposedById] FOREIGN KEY ([ProposedById]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [Source] (
        [Id] uniqueidentifier NOT NULL,
        [ArticleId] uniqueidentifier NOT NULL,
        [Position] int NOT NULL,
        [Label_Fa] nvarchar(300) NOT NULL,
        [Label_En] nvarchar(300) NOT NULL,
        [Label_De] nvarchar(300) NOT NULL,
        [Url] nvarchar(2000) NULL,
        [IsConfidential] bit NOT NULL,
        [Sealed] nvarchar(max) NULL,
        [Note] nvarchar(1000) NULL,
        CONSTRAINT [PK_Source] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Source_Articles_ArticleId] FOREIGN KEY ([ArticleId]) REFERENCES [Articles] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE TABLE [ArticleImage] (
        [ArticleId] uniqueidentifier NOT NULL,
        [MediaId] uniqueidentifier NOT NULL,
        [Position] int NOT NULL,
        [Role] nvarchar(40) NOT NULL,
        CONSTRAINT [PK_ArticleImage] PRIMARY KEY ([ArticleId], [MediaId]),
        CONSTRAINT [FK_ArticleImage_Articles_ArticleId] FOREIGN KEY ([ArticleId]) REFERENCES [Articles] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_ArticleImage_Media_MediaId] FOREIGN KEY ([MediaId]) REFERENCES [Media] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_ArticleCorrection_ArticleId] ON [ArticleCorrection] ([ArticleId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_ArticleImage_MediaId] ON [ArticleImage] ([MediaId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_Articles_AuthorId] ON [Articles] ([AuthorId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_Articles_CreatedById] ON [Articles] ([CreatedById]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_Articles_PlaceId] ON [Articles] ([PlaceId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Articles_Slug] ON [Articles] ([Slug]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_Articles_Status_PublishedAt] ON [Articles] ([Status], [PublishedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_Articles_TypeId] ON [Articles] ([TypeId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_ArticleSection_SectionId] ON [ArticleSection] ([SectionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE UNIQUE INDEX [IX_ArticleVersions_ArticleId_Number] ON [ArticleVersions] ([ArticleId], [Number]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_ArticleVersions_CreatedById] ON [ArticleVersions] ([CreatedById]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_AuditLog_At] ON [AuditLog] ([At]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_AuditLog_EntityType_EntityId] ON [AuditLog] ([EntityType], [EntityId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE UNIQUE INDEX [IX_ContentTypes_Slug] ON [ContentTypes] ([Slug]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_CorrectionProposal_ArticleId_Status] ON [CorrectionProposal] ([ArticleId], [Status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_CorrectionProposal_ProposedById] ON [CorrectionProposal] ([ProposedById]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_Media_UploadedById] ON [Media] ([UploadedById]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Places_Slug] ON [Places] ([Slug]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_RolePermission_PermissionCode] ON [RolePermission] ([PermissionCode]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_Sections_ParentId] ON [Sections] ([ParentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Sections_Slug] ON [Sections] ([Slug]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_Source_ArticleId] ON [Source] ([ArticleId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_UserPermissionGrants_PermissionCode] ON [UserPermissionGrants] ([PermissionCode]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_UserPermissionGrants_UserId] ON [UserPermissionGrants] ([UserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Users_EmailFingerprint] ON [Users] ([EmailFingerprint]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [IX_Users_ExternalSubjectId] ON [Users] ([ExternalSubjectId]) WHERE [ExternalSubjectId] IS NOT NULL');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    CREATE INDEX [IX_Users_RoleId] ON [Users] ([RoleId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261223182752_Initial'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261223182752_Initial', N'10.0.16');
END;

COMMIT;
GO

