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
INSERT dbo.certification_applications (status,customer_id,application_code,application_date,standard_name,certification_scope)
SELECT 'accepted',c.ref,CONCAT('SYN-APP-',a.n),DATEADD(day,a.n%365,'20180101'),
       IIF(a.n%2=0,'ISO 9001:2015','ISO 14001:2015'),N'Synthetic scope · Phạm vi thử nghiệm'
FROM #numbers a JOIN #numbers c ON c.n=1+(a.n-1)%500 WHERE a.n <= 1000;
INSERT dbo.certification_projects (status,application_id,project_code,standard_name)
SELECT 'completed',id,REPLACE(application_code,'APP','PRJ'),standard_name FROM dbo.certification_applications WHERE application_code LIKE 'SYN-APP-%';

CREATE TABLE #plans (n int PRIMARY KEY, plan_id uniqueidentifier, project_id uniqueidentifier, planned date);
INSERT #plans
SELECT n.n,NEWID(),p.id,DATEADD(year,(n.n-1)/1000,DATEADD(day,((n.n-1)%1000)%340,CONVERT(date,'20190101')))
FROM #numbers n JOIN dbo.certification_projects p ON p.project_code=CONCAT('SYN-PRJ-',1+(n.n-1)%1000)
WHERE n.n <= 3000;
INSERT dbo.audit_plans (id,project_id,plan_code,plan_date,planned_end_date,audit_type,status)
SELECT plan_id,project_id,CONCAT('SYN-PLAN-',n),planned,DATEADD(day,1,planned),
       CASE WHEN n<=1000 THEN 'stage2' WHEN n<=2000 THEN 'surveillance1' ELSE 'surveillance2' END,'completed' FROM #plans;
-- Historical read models only. No issuance, decisions, permissions, files or outbound delivery.
DECLARE @reviewer uniqueidentifier=(SELECT id FROM dbo.users WHERE username='synthetic-1');
DECLARE @alternate uniqueidentifier=(SELECT id FROM dbo.users WHERE username='synthetic-3');
DECLARE @author uniqueidentifier=(SELECT id FROM dbo.users WHERE username='synthetic-2');
INSERT dbo.expert_work_experiences(id,expert_id,organization,position,start_date,end_date)
SELECT NEWID(),id,CONCAT(N'SYN · Tổ chức ',y),N'Chuyên viên thử nghiệm',DATEFROMPARTS(y,1,1),DATEFROMPARTS(y+1,12,31)
FROM dbo.experts CROSS JOIN (VALUES(2015),(2017)) t(y);
INSERT dbo.expert_training_records(id,expert_id,training_type,title,provider,start_date,end_date,duration_hours,status,
 effectiveness_method,effectiveness_score,effectiveness_result,evaluated_by,evaluated_at,created_by,created_at,updated_at)
SELECT NEWID(),id,'INTERNAL',CONCAT(N'SYN · Đánh giá nội bộ · 内审 ',y),'SYN Training',DATEFROMPARTS(y,3,1),DATEFROMPARTS(y,3,2),16,'COMPLETED',
 'TEST',score,IIF(score=60,'IMPROVEMENT_REQUIRED','SATISFACTORY'),IIF(user_id=@reviewer,@alternate,@reviewer),DATEFROMPARTS(y,3,5),@author,DATEFROMPARTS(y,2,1),DATEFROMPARTS(y,3,5)
FROM dbo.experts CROSS JOIN (VALUES(2019,60),(2020,85),(2021,90)) t(y,score);
-- Synthetic snapshots only. Every assessor differs from the subject.
INSERT dbo.expert_certificates(id,expert_id,certificate_type,certificate_name,certificate_number,issuing_organization,
 standard_code,issue_date,expiry_date,note,created_at,updated_at)
SELECT NEWID(),id,'TRAINING',N'SYN · Khóa học nội bộ',CONCAT('SYN-TRAIN-',employee_code,'-',y),
 'SYN Training',standard,DATEFROMPARTS(y,3,6),DATEFROMPARTS(y+2,3,5),N'SYN · Không có giá trị',
 DATEFROMPARTS(y,3,6),DATEFROMPARTS(y,3,6)
FROM dbo.experts CROSS JOIN (VALUES(2020,'ISO 9001:2015'),(2021,'ISO 14001:2015')) t(y,standard);
INSERT dbo.expert_availability_periods(id,expert_id,start_datetime,end_datetime,availability_type,reason,created_by,created_at,updated_at)
SELECT NEWID(),id,DATEFROMPARTS(y,3,1),DATEFROMPARTS(y,3,3),'OTHER_COMMITMENT',N'SYN · Đào tạo',@author,
 DATEFROMPARTS(y,2,1),DATEFROMPARTS(y,2,1)
FROM dbo.experts CROSS JOIN (VALUES(2019),(2020),(2021)) t(y);
INSERT dbo.expert_monitoring_records(id,expert_id,monitoring_method,monitoring_content,planned_date,due_date,
 status,performed_date,assessor_user_id,result,score,summary,required_action,next_monitoring_date,
 created_by,completed_by,created_at,updated_at)
SELECT NEWID(),id,'INTERVIEW',N'SYN · Theo dõi sau đào tạo',DATEFROMPARTS(y,4,5),DATEFROMPARTS(y,4,10),
 'COMPLETED',DATEFROMPARTS(y,4,6),reviewer,assessment,score,N'SYN · Kiểm tra hồ sơ thực hành',
 IIF(y=2019,N'SYN · Bổ sung bài tập',NULL),DATEFROMPARTS(y+1,4,5),@author,reviewer,DATEFROMPARTS(y,3,8),DATEFROMPARTS(y,4,6)
FROM dbo.experts CROSS JOIN (VALUES(2019,60,'IMPROVEMENT_REQUIRED'),(2020,85,'SATISFACTORY'),(2021,90,'SATISFACTORY')) t(y,score,assessment)
CROSS APPLY (SELECT IIF(user_id=@reviewer,@alternate,@reviewer)) r(reviewer);
IF (SELECT COUNT(*) FROM dbo.expert_monitoring_records m JOIN dbo.experts e ON e.id=m.expert_id
    JOIN dbo.expert_training_records tr ON tr.expert_id=e.id AND YEAR(tr.start_date)=YEAR(m.planned_date)
    JOIN dbo.expert_availability_periods av ON av.expert_id=e.id AND av.start_datetime=tr.start_date
    WHERE m.assessor_user_id<>e.user_id AND tr.evaluated_by<>e.user_id AND m.performed_date>tr.evaluated_at
      AND m.performed_date<=m.due_date AND tr.end_date<av.end_datetime)<>300
 OR (SELECT COUNT(*) FROM dbo.expert_certificates WHERE expiry_date>issue_date)<>200
 THROW 51107, 'Invalid synthetic personnel history', 1;
PRINT '::notice::Verified 200 training credentials and 300 training, availability and independent monitoring links';

INSERT dbo.certification_application_sites(application_id,site_no,site_name,address,activities,employee_count,is_headquarters)
SELECT id,num,CONCAT(N'SYN · Cơ sở ',num),CONCAT('SYN-',application_code,'-',num),activity,25*num,IIF(num=1,1,0)
FROM dbo.certification_applications CROSS JOIN (VALUES(1,N'Điều hành'),(2,N'Sản xuất')) t(num,activity);
INSERT dbo.reports(audit_plan_id,report_code,report_date,audit_start_date,audit_end_date,status,prepared_by,prepared_at,created_at,updated_at)
SELECT plan_id,CONCAT('SYN-R-',n),DATEADD(day,2,planned),planned,DATEADD(day,1,planned),'technical_review_completed',@author,
 DATEADD(day,2,planned),DATEADD(day,2,planned),DATEADD(day,5,planned) FROM #plans;
INSERT dbo.technical_reviews(id,report_id,reviewer_id,status,created_at,completed_at,updated_at)
SELECT NEWID(),id,@reviewer,'completed',report_date,DATEADD(day,3,report_date),DATEADD(day,3,report_date) FROM dbo.reports;
-- Two dated customer responses per finding, with review and closure before technical completion.
INSERT dbo.audit_findings(id,report_id,finding_code,finding_type,description,objective_evidence,detected_date,due_date,
 status,created_by,closed_by,closed_at,close_comment,created_at,updated_at)
SELECT NEWID(),id,CONCAT('SYN-NC-',report_code),'minor_nc',N'SYN · Nhật ký bảo trì thiếu ngày ghi nhận',
 N'SYN · Mẫu nhật ký tại cơ sở 2',audit_start_date,DATEADD(day,20,audit_start_date),'closed',
 @author,@author,DATEADD(day,4,audit_start_date),N'SYN · Đã đối chiếu nhật ký sửa đổi',audit_start_date,DATEADD(day,4,audit_start_date)
FROM dbo.reports;
DECLARE @respondent uniqueidentifier=(SELECT id FROM dbo.users WHERE username='synthetic-4');
INSERT dbo.corrective_actions(id,finding_id,version_no,root_cause,correction,corrective_action_plan,target_date,
 status,submitted_by,submitted_at,reviewed_by,reviewed_at,review_comment,created_at,updated_at)
SELECT NEWID(),id,v,N'SYN · Biểu ghi thiếu trường ngày',N'SYN · Bổ sung mốc thời gian',
 IIF(v=1,N'SYN · Sửa biểu ghi',N'SYN · Sửa biểu ghi, hướng dẫn và kiểm tra mẫu tại hai cơ sở'),
 DATEADD(day,4,detected_date),IIF(v=1,'revision_required','accepted'),@respondent,
 DATEADD(day,2*v-1,detected_date),@author,DATEADD(day,2*v,detected_date),
 IIF(v=1,N'SYN · Cần kiểm tra cả hai cơ sở',N'SYN · Đã đối chiếu hai cơ sở'),
 DATEADD(day,2*v-1,detected_date),DATEADD(day,2*v,detected_date)
FROM dbo.audit_findings CROSS JOIN (VALUES(1),(2)) t(v);
IF (SELECT COUNT(*) FROM dbo.audit_findings f
 JOIN dbo.corrective_actions a ON a.finding_id=f.id AND a.version_no=1 AND a.status='revision_required'
 JOIN dbo.corrective_actions b ON b.finding_id=f.id AND b.version_no=2 AND b.status='accepted'
 JOIN dbo.technical_reviews tr ON tr.report_id=f.report_id
 WHERE a.submitted_at<a.reviewed_at AND a.reviewed_at<b.submitted_at AND b.submitted_at<b.reviewed_at
 AND b.reviewed_at<=f.closed_at AND f.closed_at<tr.completed_at AND f.closed_at<=f.due_date
 AND a.submitted_by<>a.reviewed_by AND b.submitted_by<>b.reviewed_by)<>3000
 THROW 51108, 'Invalid synthetic response chronology', 1;
PRINT '::notice::Verified 3000 closed synthetic findings with 6000 versioned responses and technical review chronology';

INSERT dbo.certificate_series(project_id,series_code,status,created_at,updated_at)
SELECT project_id,CONCAT('SYN-VOID-',n),'closed',DATEADD(day,10,planned),DATEADD(year,3,DATEADD(day,10,planned))
FROM #plans WHERE n<=1000;
DECLARE @v int=1;
WHILE @v<=2
BEGIN
 INSERT dbo.certificates(technical_review_id,certificate_series_id,supersedes_certificate_id,version_no,cert_number,
  issue_date,expire_date,status,organization_name,standard_name,certification_scope,created_at,updated_at)
 SELECT t.id,s.id,prev.id,@v,s.series_code,DATEADD(day,10,p.planned),s.updated_at,IIF(@v=1,'replaced','expired'),
  c.company_name,a.standard_name,CONCAT(N'SYN · Không có giá trị · ',a.certification_scope,' v',@v),
  DATEADD(day,10,p.planned),IIF(@v=1,DATEADD(day,10,revision.planned),s.updated_at)
 FROM #plans p JOIN #plans revision ON revision.project_id=p.project_id AND revision.n BETWEEN 1001 AND 2000 JOIN dbo.reports r ON r.audit_plan_id=p.plan_id JOIN dbo.technical_reviews t ON t.report_id=r.id
 JOIN dbo.certificate_series s ON s.project_id=p.project_id JOIN dbo.certification_projects j ON j.id=s.project_id
 JOIN dbo.certification_applications a ON a.id=j.application_id JOIN dbo.customers c ON c.id=a.customer_id
 LEFT JOIN dbo.certificates prev ON prev.certificate_series_id=s.id AND prev.version_no=@v-1
 WHERE p.n BETWEEN 1+1000*(@v-1) AND 1000*@v;
 SET @v+=1;
END;
INSERT dbo.certificate_status_histories(certificate_id,from_status,to_status,reason,effective_date,created_at)
SELECT id,'active',status,N'SYN · Historical fixture only',updated_at,updated_at FROM dbo.certificates;
IF (SELECT COUNT(*) FROM dbo.certificates c JOIN dbo.certificates old ON old.id=c.supersedes_certificate_id
 JOIN dbo.certificate_status_histories h ON h.certificate_id=old.id AND h.to_status='replaced' AND h.effective_date=c.issue_date
 JOIN dbo.certificate_status_histories f ON f.certificate_id=c.id AND f.to_status='expired' AND f.effective_date=c.expire_date
 WHERE c.certificate_series_id=old.certificate_series_id AND c.issue_date>old.issue_date AND c.issue_date<c.expire_date)<>1000
 OR (SELECT COUNT(*) FROM dbo.expert_training_records WHERE evaluated_at>end_date)<>300
 OR (SELECT COUNT(*) FROM dbo.certification_application_sites)<>2000
 OR (SELECT COUNT(*) FROM dbo.technical_reviews)<>3000
 THROW 51106, 'Invalid synthetic training, site, review or series history', 1;
PRINT '::notice::Verified 300 evaluated trainings, 2000 sites, 3000 reviews, 1000 closed series with replacement and expiry (2000 versions)';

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
-- Keep the identical OPEN benchmark at all three tiers, then reconcile the historical backlog.
UPDATE w SET status='DONE',created_at=DATEADD(day,-14,p.plan_date),completed_at=DATEADD(day,-8,p.plan_date),
 updated_at=DATEADD(day,-8,p.plan_date),completed_by=@author
FROM dbo.work_items w JOIN dbo.audit_plans p ON w.audit_plan_id=p.id;
IF (SELECT COUNT(*) FROM dbo.work_items WHERE status='DONE' AND created_at<completed_at AND completed_at<=due_at)<>50000
 THROW 51109, 'Unreconciled synthetic work items', 1;
ROLLBACK TRANSACTION;
IF EXISTS (SELECT 1 FROM dbo.corrective_actions) OR EXISTS (SELECT 1 FROM dbo.expert_monitoring_records)
   OR EXISTS (SELECT 1 FROM dbo.certificates) OR EXISTS (SELECT 1 FROM dbo.expert_training_records)
   OR EXISTS (SELECT 1 FROM dbo.work_items) OR EXISTS (SELECT 1 FROM dbo.customers)
  THROW 51105, 'Rollback verification failed', 1;
PRINT '::notice::Rollback verified after 500 customers, 100 experts, 1000 projects, 3000 historical plans and 10000 draft document versions';
