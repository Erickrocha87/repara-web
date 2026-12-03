---
title: Fix two dev errors on /demandas (Button event handler, `new Date()` in the session DAL)
status: in-progress
approved-by: owner (2026-11-30)
level: L
created: 2026-11-30
areas: [web]
---
# Fix two dev errors on /demandas (Button event handler, `new Date()` in the session DAL)

## Summary
In `npm run dev` (`api` mode, local backend), the first load of `/demandas` after login breaks with two server errors: (1) `Event handlers cannot be passed to Client Component props` for the "Aplicar filtros" `<button>`, and (2) `Route "/demandas": Next.js encountered the unstable value new Date() while prerendering` in the session seal check. This spec makes `src/ui/Button.tsx` a Client Component, makes the session DAL wait for a real request before opening the seal, and adds regression guards. No dependency, contract or auth-rule change.

## Complexity
| Logic | Blast radius | Novelty | Sensitivity | Ambiguity | Verification | Total | Level |
|---|---|---|---|---|---|---|---|
| 0 | 1 | 0 | 2 | 0 | 2 | 5 | L |

Rationale:
- Blast radius 1: `Button` is the shared design-system button; `abrirCookieDeSessao` is on the path of every page, layout, Server Action and the photo Route Handler.
- Sensitivity 2: the change sits in the session DAL (`src/server/session/dal.ts`), even though no auth decision changes.
- Verification 2: both errors come from the RSC boundary and the Cache Components prerender stages, which jsdom/Vitest and very likely `npm run build` cannot reproduce; the definitive check is a manual `next dev` load in a browser (no E2E in this project).
- L by the combination Sensitivity 2 with Blast radius ≥ 1. (Orchestrator scored Novelty 1 and Verification 1; corrected: `connection()` is already used by two Route Handlers, and the proof is manual.)

## Context
- `src/ui/Button.tsx` — no `"use client"`, yet always passes an inline `onClick` wrapper to `<button>` (blocks clicks while `pending`/`softDisabled`). Rendered from a Server Component, React refuses the function prop (the error shows `type="submit"`, `aria-busy`, `onClick={function onClick}`).
- Server Component importers of `@/ui/Button` (files without `"use client"`, verified by grep):
  - `src/features/demandas/FiltrosFila.tsx` (via Server `FilaDemandas.tsx`): `<Button type="submit" variant="secondary">Aplicar filtros</Button>` — serializable props only. This is the failing render.
  - `src/features/servidores/TabelaServidores.tsx`: no directive, but imported only by Client `AreaServidores.tsx`, so it runs in the client graph.
  - `src/ui/States.tsx`: `ErrorState` renders `<Button onClick={onRetry}>` only when `onRetry` is given; every `ErrorState` importer is a Client file (`app/(painel)/error.tsx`, `ErroDaDemanda.tsx`, `ErroDaFila.tsx`, `UnirDemandas.tsx`). Server importers use only `EmptyState` with a `<Link>` action.
  - Every other importer of `Button` is already `"use client"`.
- Sweep of `src/ui`: files with JSX event-handler attributes are `Button.tsx` (bug), `Dialog.tsx` and `Tabs.tsx` (already `"use client"`), `States.tsx` (above). `Field.tsx` and `Panel.tsx` use only `useId` (allowed in Server Components). No other non-client file under `src/` attaches a handler except `TabelaServidores.tsx` (client graph only).
- `src/server/session/dal.ts` `abrirCookieDeSessao` — `await cookies()`, config, `obterPainel()`, then `abrir(valor, segredo)` from `src/server/session/selo.ts`, whose default parameter `agora: Date = new Date()` is the flagged call. Callers: `verificar` (→ `lerSessaoPainel`, `getGestorAtual`, `sessaoParaAcao`, `executarComSessao`, `executarComoAdministrador`) and `executarComSessaoSelada` (photo Route Handler). `lerSessaoSelada` (same file) has the same `cookies()` → `abrir` shape and no production caller today.
- Next 16.4.6 facts (version-matched docs and source):
  - `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/partialPrefetching.md` and `02-guides/optimizing-prefetching.md` ("Include session data in the shell"): with `partialPrefetching: true` a route that reads `cookies()` gets an App Shell rendered with session data, so `cookies()` resolves in that prerender and does not make later code request-time.
  - `02-guides/building.md` and `migrating-to-cache-components.md`: `new Date()`, `Math.random()`, `crypto.randomUUID()` still fail a prerender; the fix is `connection()` before them, inside Suspense.
  - `03-api-reference/04-functions/connection.md`: `connection()` makes the following code run only for a real request; with Cache Components it must sit under a Suspense boundary.
  - `node_modules/next/dist/server/request/connection.js`: in `request` it resolves (Server Actions, Route Handlers, pages at runtime); in `prerender`, `prerender-client` and `prerender-runtime` it returns a promise that never resolves (shell shows the fallback); it throws inside `"use cache"`, `"use cache: private"`, `unstable_cache` and `after()`; with no request store at all (plain Vitest) it throws.
- Existing patterns: `src/app/entrar/google/retorno/route.ts` and `src/app/sessao/expirada/route.ts` already `await connection()`; their tests mock it with `vi.mock("next/server", async (importarOriginal) => ({ ...real, connection: ... }))`. Static guard tests: `src/app/(painel)/dal-em-todas-as-paginas.test.ts` (comment stripping, explicit `EXCECOES` with reasons, self-tests of the checker).
- The panel has no `"use cache"` anywhere in `src/` and no DAL call inside `after()` (`src/server/session/revogar.ts` only revokes).
- Every DAL entry point is already under Suspense: `(painel)/layout.tsx` wraps `GuardaDoPainel`; `/entrar` wraps `TelaEntrar`.
- Pages read the clock only after the DAL (`FilaDemandas.tsx`, `DetalheDemanda.tsx`, `DetalheRevisao.tsx` call `sessaoOuTela()` before their `new Date()`), so a `connection()` inside the DAL covers them too, and also `Date.now()` in `src/server/api/client.ts` during `gestorAtual`.

## Acceptance criteria
- **AC-1**: `src/ui/Button.tsx` starts with the `"use client"` directive; its behaviour is unchanged (existing `src/ui/forms.test.tsx` Button tests pass unchanged: pending/softDisabled still block clicks and keep focus).
- **AC-2**: Every Server Component that renders `Button` passes only serializable props (today `FiltrosFila.tsx`: `type`, `variant`, string children). No Server Component passes a function prop to `Button` or to `ErrorState`.
- **AC-3**: A static Vitest guard fails when a non-test `.tsx` file under `src/ui/` contains a JSX event-handler attribute (`on[A-Z]…={`, comments ignored) and does not begin with `"use client"`, unless the file is listed in an explicit exception map with a written reason. `States.tsx` is the only exception (its handler exists only when a Client caller passes `onRetry`). The guard also checks that each exception file exists, has a reason, and still contains a handler, and has self-tests (flags a handler without directive, ignores handlers in comments, accepts a file with the directive).
- **AC-4**: `abrirCookieDeSessao` awaits `connection()` (from `next/server`) before calling `abrir(...)` and before `obterPainel()`; `lerSessaoSelada` awaits it before `abrir(...)`. Nothing else in the DAL's decisions changes (same failures, same cookie clearing, same backend calls).
- **AC-5**: Unit tests (Vitest, `connection` mocked) prove: (a) every DAL entry point that opens the cookie (`lerSessaoPainel`, `getGestorAtual`, `sessaoParaAcao`, `executarComSessao`, `executarComSessaoSelada`, `lerSessaoSelada`) calls `connection()`; (b) while `connection()` has not resolved, `obterPainel` and `gestorAtual` are not called (no backend request before a real request exists); (c) all existing DAL, forged-action and photo-without-session tests still pass.
- **AC-6**: The opt-in local suite `tests/local/leituras-foto.local.test.ts`, which runs the real DAL, mocks `connection` alongside its `next/headers` mock (`vi.doMock` / `vi.doUnmock` symmetry kept), so `npm run test:local` keeps working. (Not a gate; not run in this task unless the BE-0 harness is up.)
- **AC-7**: Gates pass: `bash .claude/harness/quality.sh` including `build` (lint 0 errors, typecheck, `npm test`, `npm run build`).
- **AC-8** (manual, user): with `npm run dev` in `api` mode against the local backend, logging in and landing on `/demandas` shows the queue with no `Event handlers cannot be passed…` and no `unstable value new Date()` error in the terminal or the dev overlay; "Aplicar filtros" still submits the GET form; `/entrar`, a demanda detail, `/revisao`, `/admin/servidores` and a photo also load without these errors.

## Out of scope
- Making `States.tsx`, `TabelaServidores.tsx` or other shared components client modules (not needed; see Context).
- Extending the static guard beyond `src/ui/` (feature folders are covered by their own directive discipline; noted as a risk).
- Removing the `new Date()` default from `selo.ts` `abrir` or threading a clock through the DAL (would not fix later clock reads in pages and `client.ts`).
- Any change to `next.config.ts` (`cacheComponents`, `partialPrefetching`), to proxy, cookies, seal format, roles, or the API contract.

## Design
1. **Button boundary.** Add `"use client"` as the first line of `src/ui/Button.tsx`. It exports only the `Button` component and types, so it is a valid client module. Server callers keep importing it; React now serializes their props (all serializable, AC-2). Alternative considered: attach the wrapper `onClick` only when `pending || softDisabled || onClick` — rejected: a Server caller passing `pending` would still break, and the component is interactive by design.
2. **Static guard** `src/ui/use-client-nos-handlers.test.ts` (`// @vitest-environment node`), modelled on `dal-em-todas-as-paginas.test.ts`: list `src/ui/*.tsx` except `*.test.tsx`; strip comments; detect `/\son[A-Z][A-Za-z]*=\{/`; require the first statement to be the `"use client"` directive (single or double quotes); `EXCECOES = { "States.tsx": "<reason>" }`; checker self-tests on in-memory sources. pt-BR test names like the existing guard.
3. **Request-time session check.** In `src/server/session/dal.ts` import `connection` from `next/server` and `await connection()` right after `await cookies()` in `abrirCookieDeSessao` (before config, `obterPainel()` and `abrir`) and in `lerSessaoSelada` (before `abrir`). Update the file's doc comment (why: Cache Components runtime prerender / `partialPrefetching` resolves `cookies()`, and the seal check reads the clock; the session check must run only for a real request; never call these from `"use cache"` or `after()`). Effect per context: pages and layouts at runtime and Server Actions and Route Handlers — resolves; App Shell/runtime prerender — suspends at the existing Suspense fallback (`CarregandoPainel`, `/entrar` `null`), so no session data or backend call enters a prefetch. In demo mode `executarComSessaoSelada` → `executarComSessao` awaits it twice; harmless.
   - Alternatives considered: `"use cache: private"` around the check (docs' auth-helper example) — rejected: it would cache a security check in the browser per session (ADR-005 wants a backend check per call) and forbids `connection()`. `io()` — docs prefer it for shell exclusion, but `connection()` states the real intent ("must run for a real request") and matches the two existing Route Handlers.
4. **Tests.** Add to `dal.test.ts`, `acao-forjada.test.ts`, `fotos-sem-sessao.test.ts` the established mock `vi.mock("next/server", async (importarOriginal) => ({ ...real, connection: mocks.connection }))` with `mocks.connection = vi.fn(async () => undefined)` (reset in `beforeEach`). New `dal.test.ts` cases for AC-5 (a) per entry point and (b) with a deferred promise: call `lerSessaoPainel()` with a valid cookie, assert `obterPainel`/`gestorAtual` not called, resolve, assert the normal result. Mirror in `tests/local/leituras-foto.local.test.ts` with `vi.doMock("next/server", …)` / `vi.doUnmock("next/server")` next to the `next/headers` ones. Any other test that newly fails because it runs the real DAL gets the same mock (the implementer runs `npm test` to find them; none expected besides the three).
5. **Docs.** One bullet in `src/server/session/README.md`: the DAL awaits `connection()` before opening the seal (Cache Components + `partialPrefetching`), so DAL calls are request-time only and must not run inside `"use cache"`, `"use cache: private"` or `after()`. `src/server/painel/README.md` "needs dynamic data first" stays true; no change needed. No ADR (implementation detail of ADR-005/ADR-009).

## Tasks
| ID | Title | Files | ACs | Depends on | Level | Model | Done when |
|---|---|---|---|---|---|---|---|
| T1 | `Button` as a Client Component + `src/ui` handler guard | `src/ui/Button.tsx`, new `src/ui/use-client-nos-handlers.test.ts` | AC-1, AC-2, AC-3 | — | S | haiku | Directive added; guard passes and its self-tests fail on a handler without directive; `npm test -- src/ui` green; `--only lint,typecheck` PASS |
| T2 | Session DAL waits for a real request (`connection()`) | `src/server/session/dal.ts`, `src/server/session/dal.test.ts`, `src/server/session/acao-forjada.test.ts`, `src/server/painel/fotos-sem-sessao.test.ts`, `tests/local/leituras-foto.local.test.ts`, `src/server/session/README.md` | AC-4, AC-5, AC-6, AC-7 | — (independent of T1) | L (Sensitivity 2, mechanical) | sonnet | AC-5 tests pass; full `npm test` green; full gates including `build` PASS |

Review: `reviewer` + `security-reviewer` (opus, Sensitivity 2) after T2, then one final pass over both. AC-8 is handed to the user.

## Test plan
- Unit/static: T1 guard (AC-3) and existing `forms.test.tsx` (AC-1); grep evidence for AC-2 in the T1 report. T2 `dal.test.ts` new cases (AC-4, AC-5); existing `acao-forjada.test.ts`, `fotos-sem-sessao.test.ts`, `dal-em-todas-as-paginas.test.ts`, `sessao-selada-so-nas-fotos.test.ts` unchanged in assertions.
- Gates: `bash .claude/harness/quality.sh` with build (AC-7). Note: build likely passed before the fix too (build prerender stops at `cookies()`), so it is not evidence for AC-8.
- Manual (user, AC-8): `npm run dev` in `api` mode, log in, load `/demandas` (hard reload and client navigation), apply a filter, open a detail, `/revisao`, `/admin/servidores`, a photo, sign out and `/entrar`; terminal and overlay free of both errors.
- Optional: `npm run test:local` (AC-6) when the BE-0 harness is up.

## Risks and mitigations
- `connection()` throws outside a request store: any test running the real DAL without the mock fails loudly (good: no silent skip). Mitigation: the mock pattern above; full `npm test` in T2.
- Future use of the DAL inside `"use cache"`, `"use cache: private"` or `after()` would throw. Mitigation: README bullet and doc comment.
- The App Shell for panel routes now holds only the Suspense fallback (no session data prefetched). Same as before in practice (the backend check was never prefetchable); navigation shows `CarregandoPainel` briefly.
- Other `next dev` prerender errors may surface once these two are gone (e.g. another clock read before the DAL). Mitigation: AC-8 manual sweep of all panel routes; report back any new message verbatim.
- The guard covers only `src/ui/`. A feature component without the directive that attaches handlers and is imported by a Server Component would not be caught. Accepted (today only `TabelaServidores.tsx`, client graph only).
- Not verified by a harness: the RSC boundary and the prerender stages (manual only).

## Assumptions
- The diagnosis of error 2 (runtime prerender with `partialPrefetching` resolves `cookies()`) is consistent with the docs and `connection.js`; even if the dev error came from another prerender stage, `connection()` before the clock read is the documented fix for every stage.
- Adding `connection()` is not an "authentication change" requiring separate owner approval: the session rules, cookie and backend checks are unchanged; only when the check may run is restricted.

## Open questions
| # | Question | Blocking? | Owner | Answer |
|---|---|---|---|---|
| 1 | After the fix, does `next dev` show any other error on the panel routes? | No | user (AC-8) | |

## Progress
- 2026-11-30 T1 (haiku): done. `"use client"` on `src/ui/Button.tsx`; guard `src/ui/use-client-nos-handlers.test.ts`. No escalation.
- 2026-11-30 T2 (sonnet): done. `await connection()` in `dal.ts` `abrirCookieDeSessao` and `lerSessaoSelada`; mocks and regression tests (incl. a rejecting `connection()` case). No escalation.
- Review (opus): reviewer APPROVE, security-reviewer APPROVE; no Critical/High/Medium. Deferred Lows: the `States.tsx` exception covers the whole file; the guard misses `onClick ={...}`, spread handlers and `//` inside strings; no order test for `lerSessaoSelada`; the photo timeout does not cover the session phase.
- QA: `bash .claude/harness/quality.sh` PASS (lint 0 errors / 2 known warnings, typecheck, `npm test` 94 files / 3276 tests, build, whitespace).
- Open: AC-8, the manual `next dev` check by the user. The status stays `in-progress` until it is confirmed.
