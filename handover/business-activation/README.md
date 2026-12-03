# CTIC CMP — Business Activation / local UAT

This package downloads the Operational Readiness exact SHA pair in release.json; the handover files are not a new runtime release. All seven exact GitHub Actions push runs must report success before Prepare/Install. No automatic update to HEAD. No production, DEMO, old SQL restoration or existing directory overwrite.

## On Windows after deleting SQL

1. Install Git for Windows and Node.js 24 LTS. Install SQL Server Express or Developer locally, with Mixed Mode authentication, a strong local SQL administrator credential, and local TCP on a known static port (default 1433). Start SQL Server and check the local TCP listener. Do not open the firewall or enable remote access. LibreOffice is separately needed for Word/PDF conversion. Official download pages: https://git-scm.com/download/win, https://nodejs.org/en/download, https://www.microsoft.com/en-us/sql-server/sql-server-downloads, https://www.libreoffice.org/download/download-libreoffice/. SQL Server Management Studio is optional for DBA inspection.
2. Extract the handover to a new directory. In cmd run CMP_HANDOVER.cmd -Mode Check. It checks Git, Node 24, SQL TCP and install folder without changing anything. A TCP check does not validate SQL credentials.
3. Run CMP_HANDOVER.cmd -Mode Prepare. It checks all exact CI gates online, clones both public repositories into a new source root and pins the tested commits on the existing local feature branch. Enter PREPARE_R10_LOCAL_ONLY. Do not reuse an existing or partially created directory.
4. Run CMP_HANDOVER.cmd -Mode Install. Enter the R9 setup confirmation CREATE_NEW_LOCAL_P09_TEST_ONLY, local SQL administrator credentials and a new CMP admin. Never copy the old .env or restore old fake data. If setup fails, stop and keep the state for DBA inspection; do not run legacy installers or repeat setup.
5. From <SourceRoot>\ctic-backend run CMP_DOCTOR.cmd then CMP_START.cmd. Open http://127.0.0.1:5173/. Stop with Ctrl+C. Use -InstallHome if customized in all commands.
6. Run CMP_MASTER_DATA.cmd -Mode Plan while local CMP runs. Follow MASTER_DATA.md. The application is a local UAT installation; actual data, scope and templates require owner approval.

Example alternate paths (same values for Check, Prepare, Install):
    CMP_HANDOVER.cmd -Mode Check -SourceRoot "E:\CMP-R10" -InstallHome "E:\CMP-private-R10" -SqlPort 1433

If PowerShell policy blocks a downloaded script, inspect the files, then unblock the approved downloaded archive/files according to your local policy. Do not globally weaken execution policy.

## Acceptance

Save the local clean-install-receipt.json, record DOCTOR_PASS, browser login and optional Word/PDF render on the actual Windows machine. Keep private credentials and backup manifests private. Stop all writers before CMP_BACKUP.cmd. Restore only using CMP_RESTORE.cmd and a fresh independent restore-test target; never the installed DB. Existing R10 UPDATE accepts only same-schema changes with separate candidate checkouts and a verified backup. Windows parser/CI SQL rehearsal is not a test on your machine. No production authorization.

The exact runtime gate records are in release.json. Handover files do not claim new runtime changes. If GitHub API is unavailable, rate limited, or any run is not successful, Prepare/Install stops. No bypass is supplied.


## Business acceptance (not production)
Run `node uat-packet.cjs init <new private absolute folder>` from this handover directory to create a NOT_RUN manifest and a checklist for the 16 scenarios. Complete actual UAT in the dedicated environment, using distinct approved roles. Use `node uat-packet.cjs hash <private folder>` to calculate file hashes for an edited report; this never sets PASS. The existing runtime `scripts/uat/p09-evidence-gate.cjs` checks the completed report with CMP_EXPECTED_BACKEND_SHA and CMP_EXPECTED_FRONTEND_SHA set to release.json pins. Keep records private. Never run old auto-derivation UAT or seed business data into the installation. Use the separate disposable CI SQL results only as automated evidence, not manual UAT. See MASTER_DATA.md and FORM_GATES.md. The prior R10.2 package remains available; do not reinstall over an existing local database.
