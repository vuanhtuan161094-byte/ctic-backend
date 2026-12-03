# Master data — CTIC owner review required

The installed schema intentionally contains no customer, expert, project, scheme, standard, IAF, NACE or template records. Prepare approved source files separately; do not seed examples.

## Source register

| Data | Controlled source | Status |
|---|---|---|
| Organization and legal identity | Current enterprise/CB legal records and approved branding | Owner supply |
| Certification programmes and standard editions | CTIC approved programme register; applicable standards and transition decisions | Owner supply |
| ISIC Rev.4 | UN Statistics Division: https://unstats.un.org/unsd/classifications/Family/Detail/27 | Reference; review exact source bytes |
| NACE Rev.2 | Eurostat: https://ec.europa.eu/eurostat/web/nace/guidance | Reference; review exact source bytes |
| ISIC Rev.4 to NACE Rev.2 | UNSD correspondence: https://unstats.un.org/unsd/classifications/Econ/tables/ISIC/ISIC4_NACE2/ISIC4_NACE2.txt | Reference; review exact source bytes |
| QMS/EMS accreditation sectors | IAF ID 1:2023 Issue 3 Version 2, IAF document index https://iaf.nu/en/iaf-documents/ | Reference; check applicable AB requirements |
| OHSMS accreditation sectors | IAF MD 22:2023 Issue 2 Version 2, same official index | Reference; check exceptions and applicable AB requirements |
| CTIC capability | Actual accreditation/recognition scope and approved internal competence matrix | Owner supply; never infer from IAF catalogue |
| Numbering and cycle policies | Approved CTIC administrative/business rules | Owner supply |
| P.08/P.09 controlled templates | Approved source/version, language, owner decision, exact physical SHA-256 | Owner supply; no private originals in public GitHub |
| P.08 QMR/F10 approval | Authorized actual account identities and written delegation | Owner supply |

The operational revisions in the current code are ISIC_REV_4 and NACE_REV_2, not Rev.5 or Rev.2.1. New classification revisions require an approved transition design; do not silently substitute them. QMS, EMS and OHSMS are distinct mapping systems. GHG sector and verification competence are not inferred from IAF. The legacy official industry loader targets another database and can publish directly; do not run it.

## Load order

1. Start local CMP, use CMP_MASTER_DATA.cmd -Mode Plan. Save the exported header-only CSVs and source register in the private installation folder.
2. Confirm legal identity and approve programme/standard editions. Use Configuration > Programmes & standards (Chương trình & tiêu chuẩn).
3. Import SCHEME, STANDARD_EDITION and IAF_SCOPE using approved CSVs. For each source record the revision, effective date, SHA-256 and owner approval. Dates are YYYY-MM-DD; preserve leading zeros in codes as text.
4. Import INDUSTRY_CLASSIFICATION in separate batches by parent level 1, 2, 3, 4, for ISIC and NACE. Commit each parent batch before validating children.
5. Import ISIC_NACE_MAPPING and NACE_IAF_MAPPING; review draft mappings against exact source and exceptions, then explicitly publish in the authorized UI. Mapping types EXACT/PARTIAL/ONE_TO_MANY; systems QMS/EMS/OHSMS.
6. Configure organization, numbering, programme rules and CTIC-specific scope; use approved templates via Document Control. Do not treat the full IAF catalogue as accredited scope.
7. Run Plan again, check readiness, and review every blocker before opening actual business workflows.

For any approved CSV, calculate Get-FileHash -Algorithm SHA256, then run CMP_MASTER_DATA.cmd -Mode Preview -EntityType <type> -File <absolute CSV> -ExpectedSha256 <lowercase digest> -SourceReference <controlled source ID>. Review in the authorized UI. CMP_MASTER_DATA.cmd -Mode Review -Receipt <absolute preview-receipt.json> compares the saved preview to the live import job. Neither command approves or publishes. Record warnings, approval and publication separately; do not share the private receipts publicly.

P.08 source-specific form authority (including F.01, F.08.02, F.10.02, F.10.03), P.09 F.08/F.16/F.18 legal form decisions and signed source hashes remain owner gates. P.10/P.11/P.13 are not represented as completed operational modules by this handover.

## Operational data candidate
The exact backend CI run 47022837757 includes public-reference-candidate; download the artifact named industry-reference-candidate-NOT-APPROVED. The 766 ISIC, 996 NACE, 996 correspondence and 39 IAF candidate records are not accredited capability. Review 1,832 NACE/IAF candidate rows and 14 exceptions (including OHSMS 20.13), preserve source digests and approve translations separately. Do not import REVIEW_EXCEPTIONS.csv as mappings. Do not infer current standard editions or transition dates from P.09 v1.3. Owner must provide applicable programme register, accreditation scope, current legal details and numbering policies. No new programme authorization is supplied.
