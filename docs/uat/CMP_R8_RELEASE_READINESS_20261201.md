# CMP R8 release readiness (P.08 and P.09)
Date: 2026-12-01. Existing feature branches only. No SQL or production operations executed.

## P.08
- New additive migration `20261201110000_p08_ghg_cases`; explicit sector and standard plus role; distinct from IAF/NACE. Criteria P.08 §4.3.1 are recorded by a human, not inferred by text. Verifier requires one recorded inventory and one verification project. Team leader requires effective verifier record in the exact sector/standard; reviewer requires effective team-leader record. This conservative same-scope prerequisite is a rollout decision to be approved by CTIC.
- Two current PDFs (evidence attachment and signed F.10.03), physical hashes, independent authorized Certification Department approver. Scope and evidence changes invalidate effective status. No signatures are synthesized. No automatic V&V assignment eligibility is claimed; sector catalog, GHG authorization and P.13 integration remain owner-controlled.
- F.10.02 seven general criteria with manual results and referenced active evidence, signed PDF independently reviewed against exact assessment and source. Technical, practice and witnessed audit data are explicitly recorded, with scope-owned evidence IDs and exact audit reference; final approved scope result remains unsigned/manual, not inferred from filenames. Existing QMS approval rollout switch CMP_P08_ENFORCE_F10 remains opt-in; no production change.
- Private owner-approved F.08.02/F.10.03 and F.10.02 controlled source imports remain required.

## P.09 isolated Windows preflight
From the exact backend checkout, privately configure the process environment as in CMP_R5_STAGING_READINESS_20261201.md, then run:
```powershell
powershell -NoProfile -File .\scripts\uat\P09-STAGING-PREFLIGHT.ps1
```
The wrapper uses a dedicated read-only command, not the ordinary launcher. Checks exact tracked source SHAs, isolated storage marker, actual database identity, separate principals, runtime DDL/control permissions, pending migration names, incomplete/unknown migration history and required table visibility. A read-only PASS is not authorization to migrate. No unredacted credentials or SQL logs in GitHub. A local authorized operator must review backup/restore evidence and separately approve staging migration, complete two independent SQL UAT runs and submit the evidence gate. No production/DEMO writes. Existing F.18 VI-CN remains blocked pending source approval.
