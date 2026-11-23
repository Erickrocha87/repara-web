---
name: feature
description: Deliver a feature or bug fix end to end. The orchestrator triages complexity; S tasks go straight to the implementer on Haiku, while M/L tasks are planned by the planner (Opus) and routed task by task to Haiku or Sonnet, with review and QA proportional to the level. Also executes an approved spec.
disable-model-invocation: true
argument-hint: "[--auto] <feature or bug description> | <docs/specs/file.md>"
---

# /feature

Input: $ARGUMENTS

**Hard rules**
- The main session never edits application code or tests. Every change, S included, goes through `implementer`. If the implementer cannot do it, the result is BLOCKED or INCOMPLETE; never finish the work by hand.
- Run implementer tasks one at a time and in the foreground. Never run two implementers in parallel on the same working tree.
- Don't report DONE until the review and QA steps for the level have run. If they cannot run, the result is INCOMPLETE. Gate failures listed in `.harness/quality.baseline` (KNOWN) don't block DONE; new failures do.
- Print the triage line as plain text (no bold, no translation) on its own line, both right after triage and as the first line of the final report: `Triage: <S|M|L> (logic X, blast X, novelty X, sensitivity X, ambiguity X, verification X) → <route>`. Scores in prose don't count.
- Reuse an existing spec only when the input is that spec's path. For a free-text request, always triage and plan anew; if a related spec exists, hand it to the planner as context.
- The main session may update docs (spec Progress, `PROJECT_CONTEXT.md`, `DECISIONS.md`) but never application code or tests.
- End the final report with one line: `Status: DONE | INCOMPLETE | BLOCKED`.

You are the orchestrator: you triage, route, gate, and verify. Load the `core-planning` skill now. Its rubric, routing table, and escalation rules are binding. Spend as little as possible yourself: read only what triage needs, and let `planner` do the deep thinking.

## 0. Input and preconditions
- If the input starts with `--auto`, remove it from the request and run the whole workflow in autonomous mode (CLAUDE.md): no questions, no waiting, assumptions recorded, `--auto` passed to `planner`.
- If `docs/PROJECT_CONTEXT.md` says `NOT_INITIALIZED`, stop and ask for `/harness-init`.
- If the input is a path to `docs/specs/*.md`, read it. With `status: approved`, go to step 4. Otherwise show its status and open questions, and ask how to proceed.
- Classify the request type: feature | bug | refactor | UI polish | integration | chore.
- **Bug:** the first deliverable is a reproduction (a failing test or exact steps). For S it goes into the mini-plan; for M/L it is the spec's first task.

## 1. Triage (you, cheaply)
Score the request with the `core-planning` rubric. Use `docs/PROJECT_CONTEXT.md` and at most a few targeted reads (Grep/Glob, or one focused `scout` question). Score what the change **does**, not how many files it touches.
- **Confident S** → write the mini-plan yourself (goal, acceptance criteria, files, tests) and go to step 4 with model `haiku`. No planner.
- **Likely M** → step 2 with planner effort `medium`.
- **Likely L, or unsure** → step 2 with planner effort `high`.
- Print the `Triage:` line (format in the hard rules above).

## 2. Plan (planner)
Delegate to `planner`, passing `effort` on the Agent call as decided in triage, together with the request, your triage scores, and any context you already have.
- If the planner, running at `medium`, returns level L with an early return, re-invoke it at `high` to write the full spec.
- If the planner scores the work S, use its mini-plan and go to step 4.

## 3. Gate
- **Blocking questions:** ask the user (use AskUserQuestion when the options are clear). Send the answers to `planner` to revise the spec.
- **`--auto`:** no questions and no waiting. Use the planner's assumptions, set `status: approved` and `approved-by: auto` in the spec, and continue. If the planner recommends BLOCKED, stop and report it.
- **L:** summarize the spec for the user (ACs, tasks with level and model, main risks, spec path) and wait for approval. On approval, set `status: approved` in the spec.
- **M:** proceed, unless the planner flagged approval as needed or `AGENTS.md` requires it.
- **S:** proceed, unless `AGENTS.md` requires approval.

## 4. Execute
For each task, in dependency order, one at a time:
- Delegate to `implementer`, passing the task's model as the Agent call's `model` parameter (`haiku` or `sonnet`).
- Brief: level, spec path or mini-plan, task row, the ACs it satisfies, files in scope, constraints and contract facts, tests required, out of scope.
- If the implementer returns `Status: BLOCKED` or exceeds the task's scope, apply the escalation rules.
- For M/L, record in the spec's Progress section: task, model used, result, escalations. Set the spec to `in-progress` at the first task.

## 5. Review (proportional to the level)
Follow the Review column of the routing table.
- Tell `reviewer` the level. For S, request a diff-only pass.
- Run `security-reviewer` when Sensitivity is at least 1: model `sonnet` for Sensitivity 1, `opus` for Sensitivity 2 (any level).
- Run reviewers in parallel. Critical/High findings go back to `implementer` on the same model. Each round counts toward escalation.
- After any fix round for a Medium or higher finding, re-run the reviewer that raised it on the fix diff only (diff-only pass, same model).
- Medium findings: fix them when they are inside the task's scope (one more implementer round). Otherwise record each one in the spec's Progress section, or in the report for S, with the reason it was deferred.

## 6. Verify (proportional to the level)
Delegate to `qa` with the level, the changed files, the affected areas (`--area`), and the scope from the Verification column. Gates for untouched areas don't run for S. Failures go back to `implementer` and count toward escalation.

## 7. Close
- Inspect `git diff` yourself and walk through `docs/DEFINITION_OF_DONE.md`.
- If the change adds or alters an API operation, status code, header, or payload, delegate `contract-auditor` to update `docs/API_CONTRACT.md`, at any level. A stale contract makes the result INCOMPLETE. Reference-only updates, such as a renamed file in a source citation, are not contract changes: the implementer fixes them within the task, and no auditor call is needed.
- If the implementation deviated from the spec's Design or Assumptions, update the spec so it describes what was built, with a one-line deviation note.
- Refresh `docs/PROJECT_CONTEXT.md` where the change resolved or created a known issue, risk, endpoint, or command.
- For M/L, set the spec to `status: done` and fill in Progress. Record durable decisions in `docs/DECISIONS.md`.
- Report in the user's language:
  - level, triage scores, and the route taken
  - files changed
  - AC status
  - tasks with the model used and any escalation
  - gates table
  - review findings, resolved or accepted
  - remaining risks
  - the final `Status:` line
- Do not commit or push unless asked.
