# CTIC CMP — operational readiness (P.08/P.09)
Scope: local UAT, no production, no old SQL, no new modules. R10.2 runtime and handover remain the verified installation baseline until a new exact pair is accepted. No source changes to schema, installer, approval policy or existing business data in this change.

## Industry master data candidate preparation
Source bytes must be downloaded privately and reviewed, not inferred from the internet titles alone. Sources:
- UNSD ISIC Rev.4 structure: https://unstats.un.org/unsd/classifications/Family/Detail/27
- UNSD ISIC Rev.4 / NACE Rev.2 correspondence: https://unstats.un.org/unsd/classifications/Econ/tables/ISIC/ISIC4_NACE2/ISIC4_NACE2.txt
- NACE Rev.2 structure from Eurostat (or the EEA/Eionet official vocabulary mirror).
- IAF document index: https://iaf.nu/en/iaf-documents-/ ; legacy candidate rules are IAF ID 1:2023 and IAF MD 22:2023 snapshot from the existing repository. Verify the applicable accreditation body rules, document revisions and effective dates; no new claim of authoritative transcription.
Use a local JSON manifest (revision ISIC_REV_4_NACE_REV_2, nace_format CSV or TSV; sources.isic, sources.nace, sources.correspondence each with file basename, reference, lowercase SHA256). Run node scripts/install/cmp-prepare-industry.cjs <manifest> <new output dir>. Never run the legacy direct-to-DEV loader. No DB connection. The converter uses existing parsers, validates parents and correspondence, preserves partial-match indicators, writes separate level batches, candidate hash manifest, IAF candidates and review exceptions. Vietnamese titles remain blank for owner-approved translations. Dates blank pending owner review. OHSMS ambiguous 20.13 and outside-table classes are not automatically mapped. Review exceptions and all other IAF candidates against exact official source before using them; completeness is not asserted. No source or output should be called approved by this command.
After owner approval, use existing CMP_MASTER_DATA Plan/Preview/Review and the authorized UI; do not use SQL direct inserts or automatic mapping publication.

## Local operational gates
1. Windows: R10.2 handover Check/Prepare/Install; record clean install receipt, Doctor, local login and LibreOffice conversion. No old SQL. Actual Windows SQL and app smoke remain owner-run.
2. P.08: owner assigns actual QMR and F10 approver identities, approves source versions, F.01 requirement matrix and F.10 evidence criteria. Enable initial QMS/EMS/OHSMS F10 enforcement only after isolated UAT; GHG sector authority and P.13 integration are separate.
3. P.09: controlled F.08/F.16 DOCX, independently verified signed F.16, VI/VI-EN F.18 drafts and corrected VN-CN approval; no legal signature synthesized. Real role-based 3-year SQL UAT twice, evidence integrity and performance gates as documented in P09_RELEASE_GATES_20261113.md.
4. Do not publish real customer/certificate data, or promote to production, until owner approvals and local evidence exist.

## Automated operational SQL evidence
Two independent CI jobs each require 21 P.08/P.09 SQL suites with zero pending tests. Each creates a fresh CTIC_Certification_P09_test container and private storage. Schema creation uses a migration login. Service tests use a separate runtime login with data reader, data writer and view definition grants. Job 1 also exercises the paired browser build. Job 2 checks a rolled-back synthetic workload before Jest. Timings describe batches of 200 page reads, with no SLA implied. The SQL fixtures cover selected states and automated transitions. Manual role-driven UAT, review of the rendered evidence and release authorization remain separate gates.

The UNSD original correspondence includes section, division, group and class rows; preserve all 996 valid pairs and partial flags, not just level 4. A separate public-source job attempts actual original-byte downloads and candidate export without any private CTIC data. It fails closed if source availability/format/validation fails; no incomplete artifact is promoted. A successful download is not owner approval.

First independent SQL runs: 24/34 in each, five suites failed. Investigation: outdated test fixtures bypassed new SUBMIT and P09 independent restoration requirements, missing physical OOXML source and storage layout, missing isolated import actor. Tests updated to exercise current guarded workflow; no product approval guard relaxed. No PASS asserted until repeat runs complete.

## Current owner readiness coordination
See [TOTAL BUSINESS READINESS 2026-12-22](CMP_TOTAL_BUSINESS_READINESS_20261222.md). Historical SQL and install baselines remain separate from current candidate; no installer repin.
