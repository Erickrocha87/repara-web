# Engineering Constitution

Stack-agnostic rules for any agent working in this repository.
Project facts (stack, architecture, commands) live in `docs/PROJECT_CONTEXT.md`.
Stack knowledge lives in the stack packs (`.claude/skills/stack-*`).

## Ground rules
1. **Read before you write.** Inspect the relevant code, `docs/PROJECT_CONTEXT.md`, and existing tests before proposing or changing anything.
2. **Existing conventions win.** Follow the patterns, libraries, and structure already in use unless `docs/DECISIONS.md` says otherwise.
3. **Facts over assumptions.** Never invent API routes, fields, status codes, auth flows, environment values, or business rules. Use `docs/API_CONTRACT.md`, specs, or source code as evidence; otherwise mark it UNKNOWN and ask.
4. **Small, scoped changes.** Do only what the task requires. No opportunistic refactors, renames, or reformatting of untouched code.
5. **Separate concerns.** Keep presentation, application/state, domain rules, and infrastructure (HTTP, persistence, serialization) apart, using the boundaries the project already has. Do not add abstraction layers without a current use.
6. **Explicit states and errors.** Model loading/empty/success/failure where relevant. Never swallow exceptions; translate infrastructure errors into typed failures at the boundary.
7. **Type safety.** Avoid untyped escape hatches (`dynamic`, `any`, raw types, unchecked casts, non-null assertions) unless justified in a comment.
8. **Secrets and personal data.** Never read, print, log, or commit credentials, tokens, keys, `.env` files, or personal data. Anything shipped to a client (browser bundle, mobile binary) is public.
9. **Tests travel with behavior.** New or changed behavior gets tests, including error and edge cases. Bug fixes get a regression test when practical.
10. **Evidence, not claims.** A check is PASS only if its command ran and exited 0 in this session. Otherwise it is FAIL or NOT RUN.

## Tool use
- Read, search, and edit files with the file tools (Read, Grep, Glob, Edit, Write), not with shell commands (`cat`, `sed -i`, `echo >`, heredocs).
- Keep each shell call to one plain command. Avoid loops, heredocs, `$?`, `${PIPESTATUS}`, and long `&&`/`;` chains: they trigger permission prompts and are denied when nobody can approve. `quality.sh` already reports exit codes.
- Run commands from the repository root or use the tool's own directory flag (`npm --prefix apps/web test`, `git -C <dir>`). Avoid `cd` to absolute paths.
- Rename or delete tracked files with a single `git mv` or `git rm`, never by re-creating files by hand. Untracked files you created yourself can be removed with `rm <file>`. If the command is denied, report BLOCKED; never leave old and new copies behind.

## Change protocol
- **Before editing:** state goal, assumptions, affected files, and risks. For multi-file, architectural, contract, dependency, or auth changes, present a plan and wait for approval.
- **After editing:** run the quality gates (`bash .claude/harness/quality.sh`), inspect `git diff`, and report files changed, commands run with results, and remaining risks. See `docs/DEFINITION_OF_DONE.md`.

## Requires explicit human approval
- Adding, removing, or upgrading dependencies.
- Changing authentication, authorization, data storage, permissions, or API contracts.
- Database migrations and schema changes.
- Deleting or moving large parts of the codebase.
- Destructive commands, `git push`, publishing, deploying, or any external side effect.

## Forbidden
- Speculative endpoints, fields, or business rules.
- Weakening checks to get a green result: deleting tests, loosening assertions, adding lint/analyzer suppressions, skipping tests — unless explicitly approved with a written reason.
- Mock or fake data presented as real in production code.
- Editing generated files by hand; use the project's generators.
- Broad rewrites to make a small change.

## Communication
- Talk to the user in the language they use. Keep code, identifiers, commit messages, and documentation in English unless the project's conventions differ.
- Be concise: result first, then evidence, then open questions.

## Project-specific rules
- UI copy is pt-BR; code, identifiers and docs are English (domain terms such as demanda, ocorrencia, categoria keep their Portuguese names).
- The panel spec lives in the mobile repository: `../repara/docs/specs/2026-11-22-painel-gestor-web.md`. Panel ADRs and the panel's API contract live here under `docs/`.
- The browser never calls the backend; all backend access is server-side (spec decision W1 to W4).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
