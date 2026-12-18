# CTIC Intelligent Skill Harness — foundation

Canonical backend extension of AGENTS.md, AI_context.md and Issue #1. No provider API or extra package. Node 22/24 built-ins only. Use explicit commands; ChatGPT/GitHub connector agents can read the registry and selected SKILL.md but cannot claim CLI execution without a checkout.

- node harness/cli.cjs list / search <query> / check
- node harness/cli.cjs route review "dashboard P.09"
- node harness/cli.cjs activate implementation "fix P.08 RBAC"
- node harness/cli.cjs resume <frontend-checkout>
- node --test harness/router.test.cjs

Activation emits selected skill text and appends a redacted event under .git/ctic-harness-activation.jsonl; no task text, secrets or uploads. A normal Git checkout is required. Routing is deterministic lexical matching, not semantic AI or live external discovery; explicit intent is required. Review all selected scopes and split large tasks. Recovery reports actual local HEADs, not remote validation. Verify GitHub exact refs and evidence before editing.

Upstream registry pins observed revisions and reported licenses; ADAPT means independently authored CTIC guidance, no imported script/code, no installation. Full upstream code/license/dependency audit remains required before direct adoption. Taste is primarily public web UI; no landing-page patterns in CMP. Use existing Jest/Playwright/Storybook/CI, not a second testing stack. Private source procedure references are knowledge aids, not approval. P.13 uploaded procedure is GHG verification, not evidence of PV/VAL authorization. Do not publish controlled sources.

Baseline: former mandatory master directive 35,149 chars; new bootstrap is bounded plus current checkpoint and selected skills. Actual token/time savings and paired checkout test still pending. No changes to app runtime or installer pins.
