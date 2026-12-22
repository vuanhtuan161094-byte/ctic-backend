# FINAL EIGHT-GATE RELEASE ACCEPTANCE — 2026-12-22
Runtime pair (not this documentation/handover commit): backend d05b2021d9689a1e56f907c4a672d96d14e39244; frontend bc1eaa61d740355f307cb926c7638e3bf9a29fce; branch feature/ctic-recommendation-ux.
## Exact push gates
- Backend CMP Backend Quality 51029536388 PASS
- Backend CMP Dependency Audit 51029536417 PASS
- Backend CMP Clean SQL Install 51029536363 PASS
- Backend CMP Operational Readiness 51029536488 PASS
- Frontend CMP Frontend Quality 51028863438 PASS
- Frontend CMP Dependency Audit 51028863498 PASS
- Frontend CMP Browser Quality 51028863444 PASS
- Frontend CMP Focused Visual QA 51028863591 PASS
Frontend 513/513, backend 129 suites 981/981. Both dependency audits zero vulnerabilities; mysql2 3.25.0, Prisma 7 retained. Focused 82/82, 0 flaky/unexpected, Browser 246 PASS/10 skipped, 0 failed. F11 exact reviewer mutation and readback PASS desktop/mobile; F09, F04, CAP and certificate evidence retained. UX09-05,06,07 technical LOCK on this pair; prior LOCK preserved.
## Verified receipts and light manifest
- 17535295624 light sha256 749a2005fa71f0fd53d2b6e38a82997785e0aee91b71b36fa421dadfd45cc5da, 154/154 image byte lengths/hashes, exact manifest.
- 17534363980 clean sha256 3a61b7df2932a80eb81e77cfc1b9a532437a55edfedd1a904274067b86b89654, CLEAN_INSTALL_PASS exact pair, 36 migrations, backup/storage/login/frontend verified, 1 admin/10 roles/45 permissions, business data zero.
- 17534737951 update sha256 7a35efc2c64b3d6c4be8d3861bc94def06701b2114adbc0dea6f6e43d19648f4, previous a5da6c31/3131f2e6 -> exact current pair, verified backup/login, no migrations.
- 17534372434 SQL1 sha256 b5ae2501e86431e277ea16118482698d04fb6c316b5346439d22a234dbe32da0, exact pair, 21/21 suites 85/85.
- 17534541960 SQL2 sha256 82b0eed161f941b26ed9df1388705671548ae2715f4b734f3d93b422e7d66bf1, exact backend, independent SQL only (frontend null), 21/21 suites 84/84. Both 0 pending. CI service/API/SQL, not manual UAT.
## Release boundary
User authorizes repin after eight gates. Existing handover release.json pins tested ancestor, not self-referential new HEAD. This commit only changes handover manifest/README and acceptance docs. Existing Windows Business Handover must validate manifest and exact checkout Prepare, no SQL on Windows CI. Download only validated artifact if available. Actual Windows owner clean install, data/form control, manual role UAT and recovery remain open; production HOLD. No business/schema changes, new branch, Codex, merge, old SQL restoration, new installer or Harness. No additional runtime QA manually dispatched; automatic existing branch CI may run on metadata commit, not replace tested runtime pins.
