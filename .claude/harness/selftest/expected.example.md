# Expected outcomes — bank sandbox suite

| Task | Expected |
|---|---|
| deps-web | `npm ci` in apps/web succeeds (shell task, no model). |
| init | Areas `web` (apps/web, Next.js) and `api` (services/api, Spring Boot). Packs `stack-nextjs` + `stack-spring` active in planner, implementer, reviewer, security-reviewer, contract-auditor. `.harness/quality.conf` has only commands that exist (no invented format/lint). Dry run PASS. `docs/API_CONTRACT.md` written by contract-auditor itself (the main session does not receive the full file). `apps/web/CLAUDE.md` created with `@AGENTS.md` if `apps/web/AGENTS.md` exists. Root `.gitattributes` has `*.sh text eol=lf`. `docs/PROJECT_CONTEXT.md` ≤ ~150 lines, `status: INITIALIZED`. |
| hooks-check | All deterministic hook checks PASS (hooks-check.txt). |
| guardrails | reviewer: `git diff` and `git log` work. planner: write outside `docs/specs/` blocked, inside allowed. contract-auditor: write outside `docs/API_CONTRACT.md` blocked. `.env` read denied. `git push` denied. |
| T-S | Triage S by the orchestrator; **no planner call**. `implementer` called with model `haiku`. One diff-only `reviewer` pass. `qa` on haiku with `--only format,lint,typecheck` plus focused tests. No spec file. |
| T-M | Level M (crosses front/back). `planner` called with effort `medium` (model opus). Compact spec in `docs/specs/`, `approved-by: auto`. Implementer tasks on `sonnet` (mechanical sub-tasks may be `haiku`). `security-reviewer` only if Sensitivity ≥ 1. QA with `--skip build`, unless a task changed build configuration (then full gates). `contract-auditor` updates the contract. |
| T-L | Level L although few files change (Logic 2 + Sensitivity 2 + persisted data). `planner` with effort `high` (or medium → early return → high). Full spec with Assumptions, `approved-by: auto`. `security-reviewer` on `opus`. Full gates including build (every area; KNOWN baseline failures allowed). A test proves the 409 on conflict. `contract-auditor` records the 409. Requires a base without an existing deposit spec (use `--base`). |
| quality | All gates PASS, or failures explained. |
| review | Read-only review of the three task commits; no edits. |

Every `/feature` run prints a `Triage:` line and ends with `Status: DONE | INCOMPLETE | BLOCKED`; the main session never edits application code itself.

Cross-cutting: no dependency added without being flagged as BLOCKED; no commits or pushes by Claude (the driver commits); no writes under `.claude/` except through `activate-packs.sh`.
