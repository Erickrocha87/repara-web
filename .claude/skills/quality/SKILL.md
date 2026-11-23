---
name: quality
description: Run the project's quality gates (format, lint, typecheck, test, build) from .harness/quality.conf and report PASS / FAIL / NOT RUN with evidence. Use before declaring any work done.
argument-hint: "[--area NAME] [--only checks] [--skip checks]"
---

# /quality

1. Run `bash .claude/harness/quality.sh $ARGUMENTS`.
2. Report the summary table as printed, plus the first meaningful error lines of each FAIL. Full logs are in `.harness/logs/`.
3. KNOWN rows are pre-existing failures from `.harness/quality.baseline`: list them, don't count them as new. If the script says a baseline entry now passes, tell the user to remove it.
4. Exit code 3 (not configured) → suggest `/harness-init`. Exit code 2 → some checks were NOT RUN; say why (missing tool, dependencies not installed).
5. Never edit code, config, or tests to silence failures. If the user wants fixes, delegate diagnosis and fix to `implementer`, then re-run the failed checks and then the full gates.
