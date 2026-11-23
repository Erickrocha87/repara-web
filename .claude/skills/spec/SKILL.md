---
name: spec
description: Size a task and write its spec with the planner agent (Opus, high effort) without implementing anything. Also revises an existing spec.
disable-model-invocation: true
argument-hint: "[--auto] <task description> | <docs/specs/file.md> [feedback]"
---

# /spec

Input: $ARGUMENTS

1. If `docs/PROJECT_CONTEXT.md` says `NOT_INITIALIZED`, stop and ask for `/harness-init`.
2. Delegate to `planner` with the request (or the spec path plus the user's feedback to revise it) and any context you already have.
3. Relay to the user, in their language: level with rubric scores, spec path (or the mini-plan for S), the task table with level and model, risks, and blocking questions.
4. In `--auto` mode, skip this step: the planner records assumptions instead. Otherwise, ask the blocking questions (use AskUserQuestion when the options are clear), send the answers to `planner`, and repeat until no blocking question remains.
5. Do not implement anything. Next step after the user approves: `/feature docs/specs/<file>.md`.
