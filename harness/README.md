# CTIC Intelligent Skill Harness V3

One canonical backend extension of AGENTS.md, AI_context.md and Issue #1. Node built-ins; no provider API or new packages.

- node harness/cli.cjs check / list
- node harness/cli.cjs discover "UI design" (registered skills and pinned candidate references, no installation)
- node harness/cli.cjs route review "dashboard P.09" (metadata only)
- node harness/cli.cjs activate implementation "fix P.08 RBAC" (bootstrap + bounded checkpoint + selected skills + relevant methods; 12,000-character JSON context limit)
- node harness/cli.cjs receipt implementation (latest activation must match current HEAD/version/intent)
- node harness/cli.cjs method restore-old-sql (BLOCKED)
- node harness/cli.cjs resume ../ctic-frontend --remote (both clean checkout identities, branch and live HEAD match; fail closed)
- node --test harness/router.test.cjs

Resume without --remote is explicitly unverified. --remote checks canonical public GitHub refs only, no writes, no credentials printed; detached CI checkout allowed only if live ref matches. Quality and manual UAT remain distinct. Activation logs redacted metadata in Git directory; no task text. Discovery is lexical, reviewed catalog, not an internet crawler. Registry admission is NO_EXECUTION; no third-party hooks/scripts installed. methods.json holds concise proven/rejected records and limits. To explicitly request a method use --method <id>; rejected method fails closed. This guard does not control arbitrary AI actions outside CLI.

Pinned source review covers trees and selected instruction text, not all upstream scripts/dependencies. License notices: Taste MIT; Unslop UI by Damir Sokolovsky CC BY 4.0; Unslop copy MIT; Superpowers MIT; Agent Skills Apache 2.0; Vercel Skills and Walkinglabs MIT. Anthropic and Vercel Agent Skills require individual license checks before copying. Original CTIC guidance only.

P.08 date overflow fix: baseline pure Node Date.UTC normalized four impossible input dates; patched guard rejects them while retaining valid calendar date and ISO timestamp prefix behavior. Existing service transition spec verifies no write for invalid dates. Full app gate is existing Backend Quality, not manual UAT.

V3 separates composition, interaction and visual acceptance; source IDs reference the pinned discovery catalog, which reports registered match/reference-only/gap. Activation records context digest and version without task text. Receipt is a local process check, not proof an agent followed instructions or a security attestation. Existing CI executes CLI; owner gets Desktop images only. No external installs, second registry or new workflow.

### Evidence isolation and reuse (V3)
Frontend existing Focused Visual QA supports targeted diagnosis by scope; push remains full focused coverage, full Browser Quality and Frontend Quality remain required. P09 commercial tests use isolated contexts for navigation, Contract/F18, history, F03. `cmp-ux-review-light-*` carries a manifest tied to GitHub SHA, run/attempt, actual test result and per-image SHA256. Download light evidence first; retain full report/traces for failure analysis. Reuse previous visual acceptance only as historical evidence after dependency/diff review, retaining source SHA; never transplant a gate result to a changed SHA. A single failing case cannot suppress independent captures. No second Harness, new workflow, dependency or changed business rule. Connector-only activation remains pending until actual CLI receipt.
