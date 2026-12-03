# R10 — foundation local UAT only

Existing R9 setup/doctor/start/backup is retained. No old SQL restore, production or DEMO use. The new update path supports **same-schema source updates only**, not migration upgrades. Prepare two separate candidate checkouts of the existing feature branch (full approved SHA pair; history must contain the installed commits), run npm ci in each. Stop CMP and every other database/storage writer. From the candidate backend run:

    CMP_UPDATE.cmd -InstalledBackendPath "C:\CMP\backend-old" -FrontendPath "C:\CMP\frontend-new" -ExpectedBackendSha <40-hex> -ExpectedFrontendSha <40-hex>

Use the existing private InstallHome if customized. The old backend/frontend must be unchanged. The updater verifies ancestry, rejects changes under prisma/migrations, schema.prisma or prisma.config.ts, runs the old doctor, locks the update and marks installation UPDATING, takes verified SQL/storage backup, generates and builds candidate, checks schema and tests actual existing-admin login. Only then does it atomically pin the new pair. No seed, migration or overwrite of old checkouts. Start from the candidate backend only. Failure after marking UPDATING leaves the installation blocked and retains the old private config, update lock and backup if completed. An authorized operator must inspect, verify the old schema and source pair, and recover configuration manually; never run SETUP over an existing DB. This is not an automatic rollback or concurrent-writer lock; all other writers must be stopped. Windows execution and a real old-to-new update rehearsal remain required.

## Master data

Start the local installed release; run CMP_MASTER_DATA.cmd -Mode Plan for current readiness and six header-only CSV files in the private install home. Use only CTIC-approved, versioned source bytes. Run CMP_MASTER_DATA.cmd -Mode Preview -EntityType IAF_SCOPE -File <approved.csv> -ExpectedSha256 <64-hex> -SourceReference <controlled-source-id> to create a validation job and private receipt. This is CREATE_ONLY; preview writes an import job, not operational rows. Review and commit through existing authorized Master Data UI; mapping publication is separately explicit. Import in dependency order, and configure organization, numbering, scheme rules, approved capabilities and controlled templates through their existing UI. No invented content, automatic approvals or direct SQL writes. Independent owner approval is still required; existing ADMIN permission is not a substitute for organizational authority. Do not use the legacy industry reference loader: it targets a different DB.

## Security

Audit keeps failing on unresolved findings. The CI workflow now emits advisory ranges and provenance, and generates a non-forced candidate patch without writeback. Review exact advisory and lockfile, rerun dependency, quality and clean-install/browser gates before acceptance. This commit does not claim remediation.


## R10 paired backup and restore drill

New R10 backups include a storage-tree SHA-256 and SQL BackupSetGUID. CMP_RESTORE.cmd accepts the paired SQL file and snapshot root; the SQL path is interpreted by the local SQL instance. Restores only a new named P09 restore_test/dr_test DB and new storage directory, verifies SQL checksum/header, exact backup pairing, DBCC CHECKDB, physical storage digest and counts. No REPLACE, no DROP. R9 snapshots lack the new paired manifest; do not restore them through the R10 wrapper. Take a new R10 backup first. The restore drill is not a production disaster-recovery certification or application smoke in the restored database.

CI includes a disposable SQL restore and old-to-new same-schema update rehearsal, plus local API bootstrap plan/preview. Check the exact run result; Windows runtime and owner-controlled real data remain separate.
