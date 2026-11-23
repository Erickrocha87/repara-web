---
name: core-planning
description: Complexity rubric (S/M/L) based on what a change does, model and effort routing, proportional verification and review, escalation rules, and spec conventions. Used by the /feature orchestrator for triage and by the planner.
user-invocable: false
---

# Planning: complexity, routing, specs

Complexity measures **what the change does**, not how many files it touches.
A rename across 30 files can be S. A one-file change to a token-refresh interceptor can be L.
File count only matters for splitting work into tasks (see "Task sizing").

## Complexity rubric
Score each dimension 0, 1, or 2.

| Dimension | 0 | 1 | 2 |
|---|---|---|---|
| **Logic** | Mechanical or declarative: rename, copy/text, config value, wiring, adding a field or component exactly like existing ones | New conditionals, validation, data mapping, or UI/state transitions inside the existing design | Non-trivial algorithms, concurrency/async races, transactions, caching and invalidation, state machines, retries, cross-cutting behavior |
| **Blast radius** | Local: private to one component/function | Shared: a module, component, or service used by other features | System-wide: crosses front/back, changes persisted data shape, public contracts, global config, or app startup |
| **Novelty** | Follows an existing pattern | Adapts existing patterns | Introduces a new pattern, library, or architectural element |
| **Sensitivity** | None | Input validation, error handling, user-visible data | Auth/authorization, sessions/tokens, financial values, PII, migrations, public API contract changes, security controls |
| **Ambiguity** | Clear, testable acceptance criteria | Gaps resolvable by reading the code | Open product, UX, or contract questions |
| **Verification** | Unit tests or static checks suffice | Needs integration/component/widget tests | Needs E2E, multi-service, or manual verification |

Levels:
- **S**: total ≤ 2 and no dimension scored 2.
- **M**: total 3–6, or any single dimension scored 2.
- **L**: total ≥ 7, or any of these combinations:
  - Sensitivity 2 with Blast radius ≥ 1
  - Logic 2 with Blast radius 2
  - Logic 2 with Novelty 2

If Ambiguity is 2, resolve the blocking questions before routing any implementation.

### Calibration examples
| Change | Level | Why |
|---|---|---|
| Rename a prop/method across 25 files | S | Logic 0, Blast radius 1, everything else 0 |
| Fix a label, message, translation, or style token | S | Mechanical, local |
| Add a table column or form field exactly like the existing ones, from a documented API field | S | Logic 0–1, follows the pattern |
| New screen/page with loading/empty/error states consuming a documented endpoint | M | Logic 1, Novelty 0–1, Verification 1 |
| New endpoint following existing layering, with validation and error mapping | M | Logic 1, Sensitivity 1, Blast radius 1 |
| Change a shared component's API used by many features | M | Blast radius 1–2, Logic 1 |
| Token refresh or session handling change (even one file) | L | Logic 2, Sensitivity 2, Blast radius ≥ 1 |
| Feature spanning migration + API + UI | L | Blast radius 2, Sensitivity 2 |
| Introduce caching or concurrency control for financial data | L | Logic 2, Sensitivity 2 |

## Routing
| Level | Who plans | Plan artifact | Implementer | Review | Verification (qa) |
|---|---|---|---|---|---|
| S | Orchestrator (triage) | Mini-plan in the reply | `haiku` | `reviewer`, one diff-only pass | Focused tests + `--only format,lint,typecheck` |
| M | `planner`, effort `medium` | Compact spec in `docs/specs/` | `sonnet` | `reviewer` (+ `security-reviewer` if Sensitivity ≥ 1) after all tasks | Focused tests, then full gates with `--skip build` |
| L | `planner`, effort `high` | Full spec in `docs/specs/` | Per task: S → `haiku`, M → `sonnet` | `reviewer` + `security-reviewer` after each task group and at the end | Focused tests per task; full gates including build at the end |

- Approval before implementing: L always. M when `AGENTS.md` requires it or anything is ambiguous. S only when `AGENTS.md` requires it.
- Model and effort values passed per call must be aliases: models `haiku`, `sonnet`, `opus`; effort `low`, `medium`, `high`, `xhigh`, `max`.
- `qa` runs on `haiku`. `scout`, `contract-auditor`, and `reviewer` run on `sonnet`.
- `security-reviewer` runs whenever Sensitivity ≥ 1, at any level: on `sonnet` for Sensitivity 1, on `opus` for Sensitivity 2.

## Task sizing (separate from complexity)
- One task = one implementer run: a coherent change that can be verified on its own.
- Split by behavior, not by file count. A mechanical change across many files can be one S task (prefer the project's refactoring tools or codemods). A task that mixes a mechanical change with complex logic must be split, so the mechanical part can go to `haiku`.
- Order tasks so the build stays green after each one.

## Escalation (never downgrade mid-task)
1. A `haiku` task fails gates or gets Critical/High findings twice, or the implementer returns BLOCKED → rerun it on `sonnet`. If triage put it at S, re-triage: it may need `planner`.
2. A `sonnet` task fails twice → `planner` revises the task; then the user if it still fails.
3. A task turns out to touch a Sensitivity-2 surface → stop and re-plan with `planner` at effort `high`.
4. The planner at effort `medium` classifies the work as L → re-invoke it at `high` to write the full spec.

## Spec conventions
- Path: `docs/specs/YYYY-MM-DD-<slug>.md`. Template: [spec-template.md](references/spec-template.md).
- Status: `draft` → `needs-input` → `approved` → `in-progress` → `done` (or `abandoned`).
- Acceptance criteria have IDs (`AC-1`, ...) and are testable. Tasks reference the ACs they satisfy.
- Size: compact (M) up to ~120 lines; full (L) up to ~300 lines. Link to code by `path` plus symbol, not line numbers; don't paste it.
- Durable architecture decisions also go to `docs/DECISIONS.md`.
