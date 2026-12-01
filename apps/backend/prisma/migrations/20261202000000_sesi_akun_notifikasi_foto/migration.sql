BEGIN TRY

BEGIN TRAN;

-- AlterTable
ALTER TABLE [dbo].[User] ADD [deletedAt] DATETIME2;

-- AlterTable
ALTER TABLE [dbo].[Group] ADD [photoUrl] NVARCHAR(500);

-- CreateTable
CREATE TABLE [dbo].[RefreshToken] (
    [id] INT NOT NULL IDENTITY(1,1),
    [userId] INT NOT NULL,
    [familyId] CHAR(36) NOT NULL,
    [tokenHash] CHAR(64) NOT NULL,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [RefreshToken_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [expiresAt] DATETIME2 NOT NULL,
    [usedAt] DATETIME2,
    [revokedAt] DATETIME2,
    [replacedByTokenId] INT,
    CONSTRAINT [RefreshToken_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [RefreshToken_tokenHash_key] UNIQUE NONCLUSTERED ([tokenHash])
);

-- CreateTable
CREATE TABLE [dbo].[AccountToken] (
    [id] INT NOT NULL IDENTITY(1,1),
    [userId] INT NOT NULL,
    [purpose] NVARCHAR(15) NOT NULL,
    [tokenHash] CHAR(64) NOT NULL,
    [newEmail] NVARCHAR(254),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [AccountToken_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [expiresAt] DATETIME2 NOT NULL,
    [usedAt] DATETIME2,
    [revokedAt] DATETIME2,
    CONSTRAINT [AccountToken_pkey] PRIMARY KEY CLUSTERED ([id]),
    CONSTRAINT [AccountToken_tokenHash_key] UNIQUE NONCLUSTERED ([tokenHash])
);

-- CreateTable
CREATE TABLE [dbo].[EmailOutbox] (
    [id] INT NOT NULL IDENTITY(1,1),
    [toUserId] INT,
    [toEmail] NVARCHAR(254) NOT NULL,
    [template] NVARCHAR(30) NOT NULL,
    [payload] NVARCHAR(max) NOT NULL CONSTRAINT [EmailOutbox_payload_df] DEFAULT '{}',
    [status] NVARCHAR(10) NOT NULL CONSTRAINT [EmailOutbox_status_df] DEFAULT 'PENDING',
    [attempts] INT NOT NULL CONSTRAINT [EmailOutbox_attempts_df] DEFAULT 0,
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [EmailOutbox_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    [sentAt] DATETIME2,
    CONSTRAINT [EmailOutbox_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RefreshToken_userId_idx] ON [dbo].[RefreshToken]([userId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [RefreshToken_familyId_idx] ON [dbo].[RefreshToken]([familyId]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [AccountToken_userId_purpose_idx] ON [dbo].[AccountToken]([userId], [purpose]);

-- CreateIndex
CREATE NONCLUSTERED INDEX [EmailOutbox_status_createdAt_idx] ON [dbo].[EmailOutbox]([status], [createdAt]);

-- AddForeignKey
ALTER TABLE [dbo].[RefreshToken] ADD CONSTRAINT [RefreshToken_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[AccountToken] ADD CONSTRAINT [AccountToken_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE [dbo].[EmailOutbox] ADD CONSTRAINT [EmailOutbox_toUserId_fkey] FOREIGN KEY ([toUserId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

COMMIT TRAN;

END TRY
BEGIN CATCH

IF @@TRANCOUNT > 0
BEGIN
    ROLLBACK TRAN;
END;
THROW

END CATCH

-- ============================================================================
-- Pengaman SQL mentah untuk tabel baru, dan pelebaran CHECK sumber ekstraksi.
-- ============================================================================
BEGIN TRY
BEGIN TRAN;

ALTER TABLE [dbo].[AccountToken] ADD CONSTRAINT [CK_AccountToken_purpose] CHECK ([purpose] IN (N'PASSWORD_RESET', N'EMAIL_CHANGE'));
ALTER TABLE [dbo].[AccountToken] ADD CONSTRAINT [CK_AccountToken_newEmail] CHECK ([purpose] = N'EMAIL_CHANGE' OR [newEmail] IS NULL);

ALTER TABLE [dbo].[EmailOutbox] ADD CONSTRAINT [CK_EmailOutbox_status] CHECK ([status] IN (N'PENDING', N'SENT', N'FAILED'));
ALTER TABLE [dbo].[EmailOutbox] ADD CONSTRAINT [CK_EmailOutbox_payload] CHECK (ISJSON([payload]) = 1);

-- Versi ekstraksi hasil suntingan penalang (nominal dan item dikoreksi sebelum dikirim) bersumber PAYER.
ALTER TABLE [dbo].[ReceiptExtraction] DROP CONSTRAINT [CK_ReceiptExtraction_source];
ALTER TABLE [dbo].[ReceiptExtraction] ADD CONSTRAINT [CK_ReceiptExtraction_source] CHECK ([source] IN (N'AI', N'ADMIN', N'PAYER'));

COMMIT TRAN;
END TRY
BEGIN CATCH
IF @@TRANCOUNT > 0 ROLLBACK TRAN;
THROW
END CATCH
