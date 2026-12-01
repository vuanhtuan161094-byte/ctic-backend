# CMP consolidation R2 — 2026-12-01
## Controlled form source
F.08/F.16 output now requires an ACTIVE/EFFECTIVE DOCX source with its own code, stored SHA-256, physical integrity and a validated typed row contract. No F.03 shell substitution in these service paths. Import and approve owner-reviewed candidate files privately; never commit CTIC originals to public GitHub. F.08 pads to 20 rows to avoid a blank second page in the local conversion preview; the legacy original had 22. F.16 retains six rows minimum. F.18 VN-CN source remains blocked until the corrected source is formally approved and its hash explicitly pinned. F.18 VN/VN-EN remain unsigned drafts. Local conversion preview is not runtime SQL or controlled-template approval.

## P.08 source traceability (v2.3, effective 22/01/2026)
| Form | Existing foundation | Remaining controlled deliverable |
|---|---|---|
| F.01 | competency scopes, scheme/master data | job-specific requirement matrix and QMR approval |
| F.02 | conflicts and independence | signed confidentiality/impartiality commitment |
| F.03 | expert training records | QMR-approved training plan |
| F.04 | training records | attendance roster and signatory evidence |
| F.05 | evaluateTraining | effectiveness form, evaluation evidence |
| F.06 | roles, assignments | personnel job assignment and acknowledgment |
| F.07 | competency reviews | 1–5 rating by criterion, QMR actions for 1–2 |
| F.08 / .02 GHG | competency actions, history | personnel update sheet and GHG variant |
| F.09 | witness items and monitoring records | controlled assessor output |
| F.10.02 / .03 GHG | competency approval | initial approval evidence routes (trainee 5 audits + witness, experienced 5 mandays per standard or 20 related mandays; interview/test >=8/10 if applicable), NACE/product/GHG scope, code assignment |
| F.11 | expert list | approved roster export |
| F.12 | monitoring records | monitoring plan, 3-year witness interval and quarterly meeting |
Also recruitment proposal and labor contract; personnel annual monitoring under 4.1.3; F.15-P.13 audit log referenced in P.08. This is a source-to-code gap map, not a claim all forms exist. Do not hard-block based on invented criteria or change QMR role mapping without authority.

## Staging evidence
Run the existing p09-evidence-gate CLI with CMP_EXPECTED_BACKEND_SHA and CMP_EXPECTED_FRONTEND_SHA set to the exact release pair. No default acceptance when SHA is absent; two distinct SQL run proof references required. The validator still checks manifest structure only; independent verification of evidence is required.
No SQL, DEMO or production migration performed in this source commit.
