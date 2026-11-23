---
name: harness-review
description: Independent read-only review of the current changes, or of a given git ref range, by the reviewer agent and, when relevant, the security-reviewer agent.
disable-model-invocation: true
argument-hint: "[git ref or range; default: uncommitted changes]"
---

# /harness-review

Scope: $ARGUMENTS (empty = uncommitted changes, staged and unstaged; if there are none, the last commit).

1. Determine the diff: `git status --short` and `git diff HEAD --stat`, or the given range. If it is empty, say so and stop.
2. Delegate `reviewer` with the range and the list of changed files.
3. In parallel, delegate `security-reviewer` (model `opus` when the diff touches auth, money, PII, migrations, or a public contract; otherwise its default) if the diff touches auth, sessions/tokens, authorization, storage, input handling, file upload, external calls, logging of user data, permissions, or config/secrets.
4. Merge the findings: remove duplicates, order Critical → Low, keep `path:line`, the failure scenario, and the fix. Drop style preferences that the project's conventions don't back.
5. Do not edit code. Offer to apply the fixes through `implementer`.
