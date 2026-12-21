---
name: verification
description: Verify actual changes before completion
---

# Verify actual changes before completion

Use existing focused tests first. Exact commit and paired SHA evidence; distinguish mock, SQL, manual UAT and release gates. Never repin installer or weaken a quality gate without acceptance.

Scope: core. Follow AGENTS.md and current checkpoint. Record only redacted evidence.

## Evidence isolation
Use independent feature-level browser cases with shared controlled fixture setup; no serial dependency between captures. Separate navigation and return, document readback/history, programme, F04 and F05; keep required cross-feature journey assertions in navigation tests. A failed locator must not block unrelated captures. Use the existing frontend Focused Visual QA scoped dispatch for diagnosis, lightweight image manifest (SHA, run, case, viewport/project, result, digest), and full diagnostics when needed. Historical PASS images are reusable only as visual baseline for unchanged dependencies after diff review; do not claim exact current SHA or skip mandatory full quality gates. Screenshot presence is not PASS; failed cases remain diagnostic. No fake approvals or UAT.
