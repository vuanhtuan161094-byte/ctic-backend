-- Disposable CI only. Exercise actual foreign keys and indexes, then roll back.
-- SQLCMD defaults vary by platform. Filtered indexes require these session options.
SET ANSI_NULLS, ANSI_PADDING, ANSI_WARNINGS, ARITHABORT, CONCAT_NULL_YIELDS_NULL, QUOTED_IDENTIFIER ON;
SET NUMERIC_ROUNDABORT OFF;
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME() <> N'CTIC_Certification_P09_test' OR ORIGINAL_LOGIN() <> N'cmp_runtime'
   OR ISNULL(IS_MEMBER('db_owner'), 1) <> 0 OR ISNULL(IS_SRVROLEMEMBER('sysadmin'), 1) <> 0
   THROW 51100, 'Unexpected workload identity', 1;
IF EXISTS (SELECT 1 FROM dbo.customers) OR EXISTS (SELECT 1 FROM dbo.work_items)
   OR EXISTS (SELECT 1 FROM dbo.experts) OR EXISTS (SELECT 1 FROM dbo.controlled_documents)
   THROW 51101, 'Workload requires a fresh database', 1;

BEGIN TRANSACTION;
CREATE TABLE #numbers (n int PRIMARY KEY, ref uniqueidentifier NOT NULL DEFAULT NEWID());
WITH digits(d) AS (SELECT * FROM (VALUES(0),(1),(2),(3),(4),(5),(6),(7),(8),(9)) t(d))
INSERT #numbers(n)
SELECT 1+a.d+10*b.d+100*c.d+1000*d.d+10000*e.d
FROM digits a CROSS JOIN digits b CROSS JOIN digits c CROSS JOIN digits d CROSS JOIN digits e
WHERE e.d < 5;

INSERT dbo.users (username,email,password_hash,status)
SELECT CONCAT('synthetic-',n),CONCAT('synthetic-',n,'@example.invalid'),'NO_LOGIN','inactive'
FROM #numbers WHERE n <= 100;
INSERT dbo.experts (user_id,employee_code,email,full_name,profile_status)
SELECT id,username,email,CONCAT(N'Chuyên gia thử nghiệm · 测试 · ',username),'DRAFT' FROM dbo.users WHERE username LIKE 'synthetic-%';
INSERT dbo.customers (id,customer_code,tax_code,company_name)
SELECT ref,CONCAT('SYN-',n),CONCAT('SYN-TAX-',n),CONCAT(N'Tổ chức thử nghiệm · Synthetic · 测试机构 ',n)
FROM #numbers WHERE n <= 500;
INSERT dbo.certification_applications (customer_id,application_code,application_date,standard_name,certification_scope)
SELECT c.ref,CONCAT('SYN-APP-',a.n),DATEADD(day,a.n%365,'20230101'),
       IIF(a.n%2=0,'ISO 9001:2015','ISO 14001:2015'),N'Synthetic scope · Phạm vi thử nghiệm'
FROM #numbers a JOIN #numbers c ON c.n=1+(a.n-1)%500 WHERE a.n <= 1000;
INSERT dbo.certification_projects (application_id,project_code,standard_name)
SELECT id,REPLACE(application_code,'APP','PRJ'),standard_name FROM dbo.certification_applications WHERE application_code LIKE 'SYN-APP-%';

CREATE TABLE #plans (n int PRIMARY KEY, plan_id uniqueidentifier, project_id uniqueidentifier, planned date);
INSERT #plans
SELECT n.n,NEWID(),p.id,DATEADD(day,n.n%365,DATEFROMPARTS(2024+(n.n-1)/1000,1,1))
FROM #numbers n JOIN dbo.certification_projects p ON p.project_code=CONCAT('SYN-PRJ-',1+(n.n-1)%1000)
WHERE n.n <= 3000;
INSERT dbo.audit_plans (id,project_id,plan_code,plan_date,planned_end_date,audit_type,status)
SELECT plan_id,project_id,CONCAT('SYN-PLAN-',n),planned,DATEADD(day,1,planned),
       IIF(n<=1000,'stage_1','surveillance'),'draft' FROM #plans;
INSERT dbo.controlled_documents (document_number,document_code,document_name,document_type,entity_type,entity_id,project_id)
SELECT CONCAT('SYN-DOC-',n.n),'SYN',CONCAT(N'Bản nháp thử nghiệm ',n.n),'SYNTHETIC','audit_plan',p.plan_id,p.project_id
FROM #numbers n JOIN #plans p ON p.n=1+(n.n-1)%3000 WHERE n.n<=10000;
INSERT dbo.controlled_document_versions (document_id,version_no) SELECT id,1 FROM dbo.controlled_documents;
IF (SELECT COUNT(*) FROM dbo.customers)<>500 OR (SELECT COUNT(*) FROM dbo.experts)<>100
   OR (SELECT COUNT(*) FROM dbo.certification_projects)<>1000 OR (SELECT COUNT(*) FROM dbo.audit_plans)<>3000
   OR (SELECT COUNT(*) FROM dbo.controlled_document_versions)<>10000
   THROW 51102, 'Unexpected fixture cardinality', 1;

DECLARE @tier int=1000, @prior int=0, @trial int, @start datetime2, @p50 int, @p95 int;
DECLARE @samples TABLE (elapsed_us int);
DECLARE @repetition int;
DECLARE @page TABLE (id uniqueidentifier);
WHILE @tier<=50000
BEGIN
  INSERT dbo.work_items (source_key,work_type,action_code,title,entity_type,entity_id,project_id,audit_plan_id,assigned_role,due_at)
  SELECT CONCAT('SYN-WORK-',n.n),'AUDIT_PLAN','SYN_REVIEW',CONCAT(N'Kiểm tra kế hoạch ',p.n),'audit_plan',
         CONVERT(nvarchar(36),p.plan_id),p.project_id,p.plan_id,'COORDINATOR',DATEADD(day,-7,p.planned)
  FROM #numbers n JOIN #plans p ON p.n=1+(n.n-1)%3000 WHERE n.n>@prior AND n.n<=@tier;

  IF (SELECT COUNT(*) FROM dbo.work_items w JOIN dbo.audit_plans p ON p.id=w.audit_plan_id AND p.project_id=w.project_id)<>@tier
    THROW 51103, 'Inconsistent plan links', 1;
  DELETE FROM @samples;
  SET @trial=0;
  WHILE @trial<21
  BEGIN
    -- One page often takes less than one host clock tick. Time a batch, including table-variable reuse.
    SET @repetition=0;
    SET @start=SYSUTCDATETIME();
    WHILE @repetition<200
    BEGIN
      DELETE FROM @page;
      INSERT @page SELECT id FROM dbo.work_items
      WHERE assigned_role='COORDINATOR' AND status='OPEN'
      ORDER BY due_at,id OFFSET 50 ROWS FETCH NEXT 50 ROWS ONLY;
      IF @@ROWCOUNT<>50 THROW 51104, 'Missing page rows', 1;
      SET @repetition+=1;
    END;
    IF @trial>0 INSERT @samples VALUES (DATEDIFF(microsecond,@start,SYSUTCDATETIME()));
    SET @trial+=1;
  END;
  SELECT TOP 1 @p50=PERCENTILE_DISC(0.5) WITHIN GROUP (ORDER BY elapsed_us) OVER (),
               @p95=PERCENTILE_DISC(0.95) WITHIN GROUP (ORDER BY elapsed_us) OVER () FROM @samples;
  PRINT CONCAT('::notice::Synthetic SQL page 2, 50 rows, 20 batches of 200, work_items=',@tier,', batch_p50_us=',@p50,', batch_p95_us=',@p95);
  SET @prior=@tier;
  SET @tier=IIF(@tier=1000,10000,@tier*5);
END;
DECLARE @first date, @last date, @payload bigint;
SELECT @first=MIN(plan_date), @last=MAX(planned_end_date) FROM dbo.audit_plans;
SELECT @payload=SUM(CONVERT(bigint,DATALENGTH(title))+DATALENGTH(source_key)) FROM dbo.work_items;
PRINT CONCAT('::notice::Plan dates ',CONVERT(char(10),@first,23),' through ',CONVERT(char(10),@last,23),', work item title and source_key bytes=',@payload);
ROLLBACK TRANSACTION;
IF EXISTS (SELECT 1 FROM dbo.work_items) OR EXISTS (SELECT 1 FROM dbo.customers)
  THROW 51105, 'Rollback verification failed', 1;
PRINT '::notice::Rollback verified after 500 customers, 100 experts, 1000 projects, 3000 draft plans and 10000 draft document versions';
