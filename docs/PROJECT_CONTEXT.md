---
status: INITIALIZED
mode: brownfield
generated: 2026-11-22
packs: [stack-nextjs]
---
# Project context

## Summary
Repara manager panel ("painel do servidor"): a desktop web app where municipal staff work a single queue of demandas, see occurrences with photos, change status with the official protocol, and fix groupings (merge, split, change category, review `EM_REVISAO`). This repository holds only the panel. The citizen mobile app is in `../repara` (Flutter); the backend is a separate Spring app (`C:\repara\backend\repara-backend`).

The backend has the staff login (Google with an allowlist, BK1 to BK9), the server admin routes and the panel data routes under `/gestor/**`. The panel's contract for them is `docs/API_CONTRACT.md`, synced from the backend contract at commit `0db20e2` (WD0). The panel runs in `api` mode by default: `criarPainel` (`src/server/painel/repositorio.ts`) builds the HTTP adapters through `src/server/painel/painel-http.ts` (WD7). Demo mode (`PAINEL_MODO=demo`) remains for development, isolated behind one import point and refused in production (ADR-006).

The adapters and the photo route ran against the local backend (BE-0 harness: PostgreSQL, MinIO, stub Google and Voyage) on 2026-11-28 through the opt-in suite `tests/local` (WD8, 62/62); what was asserted is in `docs/API_CONTRACT.md` "Run evidence (WD8)". Not run: real Google sign-in in a browser (needs Q18), Vercel, production storage.

Specs: the panel spec (approved 2026-11-22, P0 and D1 too) is `../repara/docs/specs/2026-11-22-painel-gestor-web.md`. The staff login spec (approved 2026-11-23, H1 and H2) is `../repara/docs/specs/2026-11-23-backend-login-servidor-limite-e-revogacao.md`. The panel's remaining tasks are in `docs/specs/2026-11-26-plano-pendencias-painel.md`, with one spec per task in `docs/specs/`. UI copy is pt-BR; code and docs are English.

## Task status (spec tasks)
| Task | State |
|---|---|
| T0 foundation, T1 test runner, T2 server config and API client, T3 design system | done |
| T4 domain, ports, demo repository, T5 sealed session and DAL, T6 login screen, T7 shell | done |
| T8 queue, T9 photo proxy, T10 demanda detail | done |
| T11 change status, T12 merge, T13 split and change category, T14 review | done (T14 review fixes applied) |
| T17 docs (README, this file, ADRs, contract) | done |
| PW1 client IP and panel key headers; PW2 to PW4 Google login (code + PKCE), HTTP auth adapter and revocation retry; PW5 servers page (`/admin/servidores`) and backend routes map | done (not run against the real backend or Google, NOT RUN) |
| T15 HTTP adapters (data) | replaced by WD0 to WD7 below |
| T16 Playwright E2E | cancelled by the owner on 2026-11-23 (no E2E; dependency D3 not added) |
| WD0 contract sync (`docs/API_CONTRACT.md`) | done (`e319fcd`) |
| WD1 read adapter (`leitura-http.ts`) | done (`ded26d5`) |
| WD2 photo adapter and paced thumbnails (`foto-http.ts`) | done (`40d102c`) |
| WD3 status change (`situacao-http.ts`) | done (`7cd3307`) |
| WD4 review (`revisao-http.ts`) | done, uncommitted (spec `docs/specs/2026-11-26-wd4-revisao.md`) |
| WD5 split and category (`ocorrencia-http.ts`) | done, uncommitted (spec `docs/specs/2026-11-27-wd5-separar-categoria.md`) |
| WD6 merge "Unir" (`uniao-http.ts`, `unir/regra.ts`) | done, uncommitted (spec `docs/specs/2026-11-27-wd6-unir.md`) |
| WD-A16 photo route without `GET /gestor/me` in `api` mode | done, uncommitted (ADR-012; owner decision 1 taken under the standing instruction, not confirmed in person) |
| WD7 `api` mode plugged into `criarPainel`; refresh after an unknown mutation outcome | done, uncommitted (ADR-013; spec `docs/specs/2026-11-27-wd7-modo-api.md`) |
| WD8 end to end against a local backend (login, queue, photo, every mutation) | done for the server side, uncommitted (spec `docs/specs/2026-11-28-wd8-ponta-a-ponta-local.md`; opt-in suite `tests/local`, 62/62 on 2026-11-28 with stub Google); real Google sign-in in a browser waits for Q18 |
| WD9 this file | done (2026-11-27) |

## Areas
| Area | Path | Stack (version) | Build / package tool | Pack |
|---|---|---|---|---|
| web | `.` | Next 16.4.6, React 19.3.0, TypeScript ^5, Tailwind 4.3.3 (`package.json`) | npm (`package-lock.json`) | stack-nextjs |

## Architecture
- App Router, alias `@/*` (`tsconfig.json`). Turbopack with `@tailwindcss/turbopack` (`next.config.ts`); `cacheComponents: true` and `partialPrefetching: true` are on, so rendering and caching follow the Cache Components rules (ADR-009). Security headers `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff` on every path. Next ships version-matched docs in `node_modules/next/dist/docs/`; read them before writing Next code (`AGENTS.md`).
- Routes (`src/app/`): `/` (redirects to the queue), `/entrar` (public login, e-mail and password), `/convite` (public staff link page: invitation or new password), `(painel)/demandas` (queue), `(painel)/demandas/[id]` (detail), `(painel)/revisao` and `(painel)/revisao/[ocorrenciaId]` (review), `(painel)/mapa` (map of open demandas, ADR-014), `(painel)/admin/servidores` (servers, administrators only), `api/fotos/[id]` (photo proxy, GET), `sessao/expirada` (clears the caller's cookie on a backend 401). Routes are thin: they mount a feature component.
- `src/features/<screen>/` (components, Server Actions, validation, tests): `entrar` (login form and action), `shell` (sidebar, menu with counters, gestor badge, sign-out, demo banner, session and configuration failure screens, `sessaoOuTela`), `demandas` (queue: tabs, filters, search by text or tracking code, pagination), `demanda` (detail; sub-folders `situacao`, `unir`, `ocorrencia` for the mutations; `unir/regra.ts` is the panel-side union guard of ADR-011), `revisao` (review queue, candidates, decision, notices), `servidores` (servers list and authorization).
- `src/server/` (all `server-only`):
  - `config.ts`: environment validation, names only in errors.
  - `api/`: the shared backend client (`client.ts`: JSON, 1 MiB body cap, `redirect: "error"`, `no-store`, route templates for logs), the error envelope mapping (`erros.ts`, `mapearErro`), and `falhas.ts` (`PainelFailure`, pt-BR messages, `resultadoIncerto` and `MENSAGEM_RESULTADO_INCERTO`).
  - `painel/`: ports (`portas.ts`), domain (`dominio.ts`), the selection point (`repositorio.ts`), the composition of the HTTP adapters (`painel-http.ts`, `criarPainelHttp`), the adapters `autenticacao-http.ts`, `administracao-http.ts`, `leitura-http.ts` (reads), `foto-http.ts` (photos, own `fetch`), `situacao-http.ts`, `ocorrencia-http.ts` (split, category), `revisao-http.ts` (review) and `uniao-http.ts` (candidates, union); the photo proxy `fotos.ts` with its checks in `regras-foto.ts`; configuration error text (`erro-configuracao.ts`). See its `README.md` for the adapter requirements.
  - `session/`: AES-256-GCM seal (`selo.ts`), cookie and DAL (`dal.ts`): `executarComSessao` (full check), `executarComSessaoSelada` (photo route only, ADR-012) and `executarComoAdministrador`. See its `README.md`.
  - `demo/`: fixtures and the in-memory demo repository, imported only by `repositorio.ts`.
- `src/ui/` (design system: Button, Dialog, Field, Table, Tabs, Toast, StatusPill, CategoriaBadge, States, ...), `src/lib/format/` (dates, days open, tracking code `RPR-XXXX-XXXX`, search text cleaning in `busca.ts`), `src/proxy.ts` (optimistic redirect only; never the security boundary).
- Decisions: `docs/DECISIONS.md` (ADR-001 to ADR-013). Autonomous-session decisions with reasons and how to revert: `docs/RELATORIO_DECISOES.md`.

## Conventions to preserve
- pt-BR UI strings; code, identifiers and docs in English (domain words keep Portuguese names).
- No secrets in `NEXT_PUBLIC_*`; the browser never calls the backend (ADR-001).
- Demo data must never be shown as real: demo is refused in production, isolated behind one import point, and always bannered (ADR-006).
- Every page, Server Action and Route Handler calls the session DAL itself; layout and `proxy.ts` are not boundaries (ADR-005). The photo route is the one exception to the full check in `api` mode: it checks the sealed cookie locally and leaves liveness to the backend (ADR-012).
- Mutations: DAL, own validation, fresh read, then the port; the backend is the authority on concurrency (ADR-008). A mutation is never resent. After an unknown outcome the screen refreshes and says so (ADR-013).
- Tracking codes, protocols, reasons, search text, staff names and e-mails are never logged, put in URLs or stored by the panel (contract client obligation 1). Log route templates only.
- Messages for failures are app-owned pt-BR text chosen by failure type, never the server's text, URL, body or token (ADR-004).
- Focused notice groups are named by their message (`aria-labelledby`), not by a bare label, and are not also live regions (one announcement).
- Tests mirror the code next to it (`*.test.ts(x)`); assert by role, label or text content (`jest-dom` is not installed).

## Commands
| Area | Purpose | Command | Defined in |
|---|---|---|---|
| web | install | `npm ci` | `package-lock.json` |
| web | run (demo) | `npm run dev` with `PAINEL_MODO=demo` (see `README.md`) | `package.json` |
| web | run (api) | `npm run dev` with the `api` variables (see Environments); needs a backend | `package.json` |
| web | lint | `npm run lint` | `.harness/quality.conf` |
| web | typecheck | `npx next typegen && npx tsc --noEmit` (also `npm run typecheck`) | `.harness/quality.conf` |
| web | test | `npm test` | `.harness/quality.conf` |
| web | build | `npm run build` | `.harness/quality.conf` |
| repo | gates | `bash .claude/harness/quality.sh` | `.claude/harness/` |
| web | local end to end (opt-in, not a gate) | `npm run test:local` with `WD8_API_BASE_URL=http://127.0.0.1:8090`, `WD8_BE0_DIR` (BE-0 scratch dir, outside any git tree) and a fresh `WD8_RODADA` (1..9); needs the backend's BE-0 harness up (profile `completo`, both stubs). Each run sends 16 citizen reports (backend limit 60/h per IP) | `vitest.local.config.ts`, spec WD8 |

There is no `format` gate (no formatter configured).

## Testing
Vitest 4 + Testing Library with jsdom (`vitest.config.ts`, `vitest.setup.ts`; tests are `src/**/*.test.{ts,tsx}`, run with `npm test`). Dependencies approved as D1 by the owner on 2026-11-22. `vitest` is pinned to major 4 because vitest 5 requires `@types/node` 22 or newer and the project has 20; `jest-dom` is not installed. `vitest.setup.ts` polyfills `CSS.escape` (jsdom lacks it). Tests use an injected `fetch` and mocked server modules, no MSW, and make no network request.

Latest run, in the session that wrote this text (2026-11-27), on the working tree with WD4 to WD7 uncommitted:
- `bash .claude/harness/quality.sh --skip build`: PASS (lint with 0 errors and 2 warnings, typecheck, `npm test`, whitespace check).
- `npm test`: 93 files, 3235 tests, all passed.
- `npm run build`: PASS.

Not covered: a real browser (no E2E; T16 is cancelled), a screen reader, the `__Host-` cookie in Safari or on a non-localhost http host, the real backend, Google and PostgreSQL. The WD8 manual checks are listed in `docs/specs/2026-11-27-wd-a16-foto-sem-me.md` (a photo after a sign-out in another tab expects 401 and a cleared cookie).

## Environments and configuration
Server-only variables, names in `.env.example` (never values); a variable with the `NEXT_PUBLIC_` prefix and a panel name is a configuration error.
- `PAINEL_MODO`: `api` (default) or `demo`. `demo` is refused when `NODE_ENV=production`. `api` builds the HTTP adapters (`painel-http.ts`); the demo is never loaded in `api` mode.
- `REPARA_API_BASE_URL`: backend base URL, required in `api` mode; `https`, or `http` only for `localhost`/`127.0.0.1` outside production; no userinfo, query or fragment. Without it the configuration screen names this variable.
- `PAINEL_SESSION_SECRET`: base64, at least 32 bytes after decoding, seals the session cookie. Changing it ends every session.
- `PAINEL_NOME_ORGAO`: optional agency name shown in the panel (default "Painel da prefeitura").
- `PAINEL_MAPTILER_KEY`: optional MapTiler key for the map tiles and address search (ADR-014). Public by nature (the browser uses it): restrict it to the panel origin. Without it the maps use the OpenStreetMap demo tiles and the address search uses Photon (OpenStreetMap data, light use only).
- `PAINEL_IP_CLIENTE` (`desligado` default or `vercel`) and `PAINEL_CHAVE_IP` (at least 32 characters, required with `vercel`): with `vercel`, the client IP is read from `x-forwarded-for` and sent to the backend as `X-Repara-Cliente-Ip`, with the secret in `X-Repara-Painel-Chave`, on every `/gestor/**` call (spec AC-12, ADR-024). `PAINEL_CHAVE_IP` must equal one of the backend's `REPARA_PAINEL_CHAVES`. Without it no IP is sent. A production build on Vercel (`VERCEL=1`) in `api` mode refuses `desligado`: every request would reach the backend from Vercel's shared egress, and one anonymous caller could lock the sign-in for all staff.
- Staff sign-in is e-mail and password only, by invitation (ADR-020, ADR-021). The Google sign-in was removed from the panel on 2026-12-05: `PAINEL_GOOGLE_CLIENT_ID`, `PAINEL_GOOGLE_CLIENT_SECRET` and `PAINEL_URL_PUBLICA` are ignored. The backend needs `REPARA_GESTOR_LOGIN_SENHA=true`, `REPARA_PAINEL_URL` and, for the invitation e-mail, `REPARA_EMAIL_*`.
- Set on the backend (names only; the panel does not read them): `REPARA_PAINEL_CHAVES` (0 to 2 keys, 32 characters or more each), `REPARA_GESTOR_ADMINS_INICIAIS` (first administrators, e-mails kept out of git), `REPARA_GESTOR_AUDITORIA_CHAVE_IP` (audit IP key; empty = IP not recorded). With the staff login on and no panel key, the backend refuses to start outside the `local`, `dev` or `test` profiles.
- Development logging: `next.config.ts` sets `logging: false`, so `next dev` prints no request, Server Function or fetch lines (they can carry `q`, protocols and reasons). It affects only the development terminal (assumption W7-9, pending owner confirmation).

An invalid configuration renders a pt-BR error screen that names the variables, never their values (AC-1).

## Risks and known issues
- Nothing runs against real data, PostgreSQL, Google or Vercel (NOT RUN). The backend's contract facts in `docs/API_CONTRACT.md` are `RT`: first real runs may diverge. Fix the backend contract first, then this file (WD8, BE-0).
- Unknown mutation outcome (ADR-013): after a timeout, lost answer, unreadable answer, `500` or unknown failure, the screen refreshes and shows a notice; it never resends and makes no confirming read (W7-4). The notice can appear when the change was applied. If the refresh read also fails, its error screen replaces the notice (ADR-013). Union effects cannot be undone.
- Unions: the panel refuses a union when the absorbed demanda has a protocol, or a higher status than the survivor (`unir/regra.ts`, ADR-011). This is a product rule of the BFF, not a security boundary: the backend still accepts such unions. Owner decision 2 (BE-4) is pending. A-12 (a merged demanda keeps its protocol taken) and A-13 (chained unions hide the first protocol) are pending with the owner.
- Address data: the backend sends no address. In `api` mode the address labels show "Endereço indisponível", and the address search is off (`suportaBairro` is `false`).
- Review navigation: the review screen reads the 100 oldest items (WD4 S-1). An item beyond that window opens by URL without a position. At `/revisao`, a refresh after a "stay" outcome can show an older item that entered the queue meanwhile.
- Photos: the proxy protects the app side only; per-photo authorization is the backend's (B4). In `api` mode the panel does not check liveness per photo (ADR-012): a revoked or idle backend session is caught only by the backend's bearer check on `GET /gestor/imagens/{id}`. The thumbnail pace is per tab (400 ms after a burst of 8, at most 158 per 60 s); two tabs of one session can pass 300/min, and enlarged photos are not paced. Photos larger than 16 MiB answer `500` (known limitation). Two `eslint-disable-next-line @next/next/no-img-element` in `FotoGrade.tsx` await the owner's confirmation (ADR-007).
- Session: logout revocation is best effort (stateless seal), no key rotation, no BFF login rate limit (decision 7; the staff login limits are the backend's, BK1 to BK6), `X-Forwarded-Host` must reach Next behind a proxy, `next dev` must never be exposed (`src/server/session/README.md`). Not verified in a real browser.
- Demo state is in the memory of one process and is lost on restart (ADR-006).
- Lint has two warnings, no errors: `src/features/demanda/unir/navegar.ts` uses `window.location.assign()` to go to `/entrar?expirou=1` (chosen so no `redirect()` is thrown inside the dialog's `try`; report decision 20), and `src/features/entrar/FormularioEntrar.tsx` has an unused `_anterior`.
- Known UX limits: queue page changes are not announced by a live region (decision 14).
- Owner decisions and confirmations still open:
  - decision 1 (A-16, ADR-012) was taken under the owner's standing instruction of 2026-11-27, not confirmed in person; ADR-013 and W7-9 likewise;
  - decision 2 and BE-4 (ADR-011);
  - Q18: create the panel's OAuth Web client and its secret, and decide who keeps the secret;
  - Q19: restrict the login to a Workspace domain (`hd`) or require 2FA;
  - BK10: backend variables and deploy (a human step).
  Deploy and push are out of scope by the owner's decision.
- Accepted staff-login risks (decision report, 2026-11-24): IPv6 limits count per `/64`; the Vercel egress IP is shared when the IP header is missing; `email_verified` has no domain restriction (Q19 open).
- Deferred Low items from the WD specs (none blocks the flows above):
  - WD1: a tracking code without its prefix, split inside a sentence, is not detected; the first request with a code reaches the server log.
  - WD3: validation rules are duplicated between `validacao.ts` and `painel-demo.ts` (they agree today); a protocol of more than 300 spaces enables Save and is then refused on the field.
  - WD4: a detail refused by the panel's bounds blocks `/revisao`; `REPROCESSAR` accepts any 2xx.
  - WD5: one component test name says "and the card stays", which the harness cannot prove; the README cites the panel contract for the new demanda's `versao` 0 (the source is the backend contract).
  - WD6: the union dialog says "por perto" (nearby), but the candidates read has no distance limit; the demo does not enforce `ADMINISTRADOR`.
  - WD-A16: a locally refused photo id answers 404 and keeps the cookie even if the backend session is dead; the session guard test does not scan `dal.ts`.
  - WD7: situação, união and servidores return the unknown-outcome message without the typed `incerto` flag (their screens do not match on text); the address placeholders above.
- Git: `repara-web` has its own git repository (created by `create-next-app`), separate from `../repara`. The latest commit on `master` is `7cd3307` (WD3). WD4 to WD7 and WD-A16 are uncommitted in the working tree, by the owner's instruction. No git remote is configured, so nothing here is stored outside this machine.

## Unknowns and questions
See Q1 to Q12 in the spec: roles (Q1), allowed status transitions and protocol format (Q2), merge rules (Q3), review with zero candidates (Q4), address source (Q5), citizen identity visibility (Q6), independent reports (Q7), "people follow" definition (Q8), staff account creation (Q9, answered by the owner with the Google allowlist; see the decision report) and session lifetimes (the backend's: 30 minutes idle, 8 hours absolute), tracking-code visibility (Q10), single or multi-agency (Q11), hosting, domain and TLS (Q12).

Open with the owner, from `docs/API_CONTRACT.md` ("Open questions") and the WD specs: A-12 (a merged demanda keeps its protocol taken), union reversal record (none), citizen status and protocol regression after a union, chained unions hiding the first protocol, how often stored photos exceed 16 MiB (UNKNOWN), and the public URLs, TLS and proxy of each environment (UNKNOWN).

<!-- keep: everything below this line survives /harness-init refresh -->
## Team notes
