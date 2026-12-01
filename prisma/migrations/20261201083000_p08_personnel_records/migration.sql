-- Additive P08 governance records. Never run against production as part of source QA.
SET XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;
  CREATE TABLE [dbo].[p08_personnel_records] (
    [id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT [DF_p08_personnel_id] DEFAULT NEWID(),
    [expert_id] UNIQUEIDENTIFIER NOT NULL,
    [form_code] NVARCHAR(20) NOT NULL,
    [status] NVARCHAR(20) NOT NULL,
    [reference_date] DATE NOT NULL,
    [next_review_date] DATE NULL,
    [payload_json] NVARCHAR(MAX) NOT NULL,
    [criteria_template_id] UNIQUEIDENTIFIER NULL,
    [criteria_sha256] NVARCHAR(64) NULL,
    [created_by] UNIQUEIDENTIFIER NOT NULL,
    [created_at] DATETIME2 NOT NULL CONSTRAINT [DF_p08_personnel_created_at] DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT [PK_p08_personnel_records] PRIMARY KEY ([id]),
    CONSTRAINT [FK_p08_personnel_expert] FOREIGN KEY ([expert_id]) REFERENCES [dbo].[experts]([id]),
    CONSTRAINT [FK_p08_personnel_actor] FOREIGN KEY ([created_by]) REFERENCES [dbo].[users]([id]),
    CONSTRAINT [CK_p08_personnel_form_status] CHECK (([form_code]=N'F.06-P.08' AND [status]=N'DRAFT') OR ([form_code]=N'F.07-P.08' AND [status]=N'RECORDED')),
    CONSTRAINT [CK_p08_personnel_payload] CHECK (ISJSON([payload_json])=1)
  );
  CREATE INDEX [IX_p08_personnel_expert_form_date] ON [dbo].[p08_personnel_records]([expert_id],[form_code],[reference_date]);
  COMMIT TRANSACTION;
END TRY
BEGIN CATCH
  IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
