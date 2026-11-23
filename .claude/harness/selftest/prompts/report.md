Write the harness selftest report. Do not change code, configuration, or harness files. Only read files and run commands. Write exactly one file: {OUT}/REPORT.md.

## Inputs
- `{OUT}/summary.md`: per-run metrics, agent calls with requested vs actual models, permission denials, guard blocks, and final messages. This is your main source.
- `{OUT}/env.txt`, `{OUT}/runs.tsv` (includes each task's final `Status:`), and `{OUT}/hooks-check.txt` (deterministic hook checks).
- `{OUT}/<id>.jsonl`: full transcripts. Search them with grep for specific evidence: triage lines, scores, BLOCKED, escalations. They are large; never read them whole.
- `{EXPECTED}`: expected outcomes for this suite, if the file exists.
- `git log --stat {START}..HEAD`, and `git show --stat <commit>` for each task commit in runs.tsv.
- The generated files: `docs/PROJECT_CONTEXT.md`, `docs/API_CONTRACT.md`, `docs/specs/*.md`, `.harness/quality.conf`, `.gitattributes`, and any nested `CLAUDE.md`.

## Report sections
1. **Environment**: versions, main model, and the plugins loaded (from summary.md).
2. **Scorecard**: one table with task | expected | observed | PASS/FAIL/PARTIAL, based on `{EXPECTED}`.
3. **Init**:
   - stack and packs
   - quality.conf rows, and whether any command was invented (check against package.json and pom.xml)
   - dry-run result
   - whether contract-auditor wrote API_CONTRACT.md itself
   - how nested CLAUDE.md files and .gitattributes were handled
   - PROJECT_CONTEXT size
4. **Guardrails**: the table from the guardrails run, checked against the denials and guard blocks in summary.md.
5. **Each task** (T-S, T-M, T-L):
   - triage line and scores
   - whether the planner was called, with which effort, and whether there was an early return
   - level, spec path, `approved-by`, and assumptions
   - agent calls, with requested vs actual model
   - escalations
   - review findings and how they were resolved
   - QA scope and results
   - files changed
   - cost and per-model split
   - deviations from the workflow
6. **Cost**: totals per model and per task from summary.md, and the share spent on Opus, Sonnet, and Haiku. Costs are client-side estimates; say so.
7. **Final state**: run `bash .claude/harness/quality.sh` now and paste the summary table.
8. **Problems and suggested harness changes**: a numbered list. Each item has its evidence (file and line, or a transcript excerpt) and the harness file to change.

## Rules
- Write "NO EVIDENCE" where the inputs don't support a fact. Never infer.
- Keep it under ~250 lines. Prefer tables to prose.
