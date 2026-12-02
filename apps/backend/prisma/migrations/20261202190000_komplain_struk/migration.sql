BEGIN TRY

BEGIN TRAN;

-- CreateTable
-- Komplain anggota atas transaksi yang sudah dikonfirmasi admin (K57). Keputusan diambil admin;
-- komplain yang diterima menurunkan transaksi lewat entri pembalik, bukan dengan mengubah ledger.
CREATE TABLE [dbo].[Complaint] (
    [id] INT NOT NULL IDENTITY(1,1),
    [groupId] INT NOT NULL,
    [transactionId] INT NOT NULL,
    [userId] INT NOT NULL,
    [message] NVARCHAR(500) NOT NULL,
    [status] NVARCHAR(10) NOT NULL CONSTRAINT [Complaint_status_df] DEFAULT 'OPEN',
    [decidedBy] INT,
    [decidedAt] DATETIME2,
    [decisionNote] NVARCHAR(500),
    [createdAt] DATETIME2 NOT NULL CONSTRAINT [Complaint_createdAt_df] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [Complaint_pkey] PRIMARY KEY CLUSTERED ([id])
);

-- CreateIndex
CREATE NONCLUSTERED INDEX [Complaint_groupId_status_idx] ON [dbo].[Complaint]([groupId], [status]);
CREATE NONCLUSTERED INDEX [Complaint_transactionId_idx] ON [dbo].[Complaint]([transactionId]);
CREATE NONCLUSTERED INDEX [Complaint_userId_idx] ON [dbo].[Complaint]([userId]);

-- AddForeignKey
ALTER TABLE [dbo].[Complaint] ADD CONSTRAINT [Complaint_groupId_fkey] FOREIGN KEY ([groupId]) REFERENCES [dbo].[Group]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[Complaint] ADD CONSTRAINT [Complaint_transactionId_fkey] FOREIGN KEY ([transactionId]) REFERENCES [dbo].[Transaction]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[Complaint] ADD CONSTRAINT [Complaint_userId_fkey] FOREIGN KEY ([userId]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;
ALTER TABLE [dbo].[Complaint] ADD CONSTRAINT [Complaint_decidedBy_fkey] FOREIGN KEY ([decidedBy]) REFERENCES [dbo].[User]([id]) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- Pengaman: status terbatas, dan keputusan selalu lengkap (siapa dan kapan) begitu bukan OPEN.
ALTER TABLE [dbo].[Complaint] ADD CONSTRAINT [CK_Complaint_status] CHECK ([status] IN (N'OPEN', N'ACCEPTED', N'REJECTED'));
ALTER TABLE [dbo].[Complaint] ADD CONSTRAINT [CK_Complaint_decided] CHECK (
    ([status] = N'OPEN' AND [decidedBy] IS NULL AND [decidedAt] IS NULL)
    OR ([status] <> N'OPEN' AND [decidedBy] IS NOT NULL AND [decidedAt] IS NOT NULL)
);

COMMIT TRAN;
END TRY
BEGIN CATCH
IF @@TRANCOUNT > 0 ROLLBACK TRAN;
THROW
END CATCH
