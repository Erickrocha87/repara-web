---
status: INITIALIZED
mode: brownfield
generated: 2026-11-22
packs: [stack-nextjs]
---
# Project context

## Summary
Repara manager panel ("painel do servidor"): a desktop web app where municipal staff work a single queue of demandas, see occurrences with photos, change status with the official protocol, and fix groupings (merge, split, change category, review `EM_REVISAO`). This repository holds only the panel. The citizen mobile app is in `../repara` (Flutter); the backend is a separate Spring app (`C:\repara\backend\repara-backend`). The backend has the staff login (Google with an allowlist, BK1 to BK9) and the server admin routes, but no panel data routes yet (the gaps are in `docs/BACKEND_ROTAS_NECESSARIAS.md`), so the data screens run only in demo mode against isolated fixtures and nothing here has run against real data (NOT RUN). In production the demo is refused, so there is no production-capable data mode until the HTTP adapters (T15) exist.

Spec (approved by the owner on 2026-11-22; P0 and D1 approved too): `../repara/docs/specs/2026-11-22-painel-gestor-web.md`. Staff login spec (approved on 2026-11-23, H1 and H2): `../repara/docs/specs/2026-11-23-backend-login-servidor-limite-e-revogacao.md`. UI copy is pt-BR; code and docs are English.

## Task status (spec tasks)
| Task | State |
|---|---|
| T0 foundation, T1 test runner, T2 server config and API client, T3 design system | done |
| T4 domain, ports, demo repository, T5 sealed session and DAL, T6 login screen, T7 shell | done |
| T8 queue, T9 photo proxy, T10 demanda detail | done |
| T11 change status, T12 merge, T13 split and change category, T14 review | done (T14 review fixes applied) |
| T17 docs (README, this file, ADRs, contract) | done |
| PW1 client IP and panel key headers; PW2 to PW4 Google login (code + PKCE), HTTP auth adapter and revocation retry; PW5 servers page (`/admin/servidores`) and backend routes map | done (not run against the real backend or Google, NOT RUN) |
| T15 HTTP adapters (data) | pending, BLOCKED: the backend has no data routes. The proposed routes, risks and owner decisions are in `docs/BACKEND_ROTAS_NECESSARIAS.md` (proposals, not contract) |
| T16 Playwright E2E | cancelled by the owner on 2026-11-23 (no E2E; dependency D3 not added) |

## Areas
| Area | Path | Stack (version) | Build / package tool | Pack |
|---|---|---|---|---|
| web | `.` | Next 16.4.6, React 19.3.0, TypeScript ^5, Tailwind 4.3.3 (`package.json`) | npm (`package-lock.json`) | stack-nextjs |

## Architecture
- App Router, alias `@/*` (`tsconfig.json`). Turbopack with `@tailwindcss/turbopack` (`next.config.ts`); `cacheComponents: true` and `partialPrefetching: true` are on, so rendering and caching follow the Cache Components rules (ADR-009). Security headers `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff` on every path. Next ships version-matched docs in `node_modules/next/dist/docs/`; read them before writing Next code (`AGENTS.md`).
- Routes (`src/app/`): `/` (redirects to the queue), `/entrar` (public login), `entrar/google/retorno` (Google return, Route Handler), `(painel)/demandas` (queue), `(painel)/demandas/[id]` (detail), `(painel)/revisao` and `(painel)/revisao/[ocorrenciaId]` (review), `(painel)/admin/servidores` (servers, administrators only), `api/fotos/[id]` (photo proxy, GET), `sessao/expirada` (clears the caller's cookie on a backend 401). Routes are thin: they mount a feature component.
- `src/features/<screen>/` (components, Server Actions, validation, tests): `entrar` (login form and action), `shell` (sidebar, menu with counters, gestor badge, sign-out, demo banner, session and configuration failure screens, `sessaoOuTela`), `demandas` (queue: tabs, filters, search by text or tracking code, pagination), `demanda` (detail; sub-folders `situacao`, `unir`, `ocorrencia` for the mutations), `revisao` (review queue, candidates, decision, notices), `servidores` (servers list and authorization, PW5).
- `src/server/` (all `server-only`): `config.ts` (environment validation, names only in errors), `api/` (backend client, error envelope parsing, `PainelFailure` and pt-BR messages), `session/` (AES-256-GCM seal, cookie, DAL; see its `README.md`), `painel/` (ports `portas.ts`, domain `dominio.ts`, selection point `repositorio.ts`, photo proxy `fotos.ts`, configuration error text; see its `README.md` including the T15 adapter requirements), `demo/` (fixtures and the in-memory demo repository, imported only by `repositorio.ts`), `oauth/` (Google authorization code with PKCE, ADR-010).
- `src/ui/` (design system: Button, Dialog, Field, Table, Tabs, Toast, StatusPill, CategoriaBadge, States, ...), `src/lib/format/` (dates, days open, tracking code `RPR-XXXX-XXXX`), `src/proxy.ts` (optimistic redirect only; never the security boundary).
- Decisions: `docs/DECISIONS.md` (ADR-001 to ADR-010). Autonomous-session decisions with reasons and how to revert: `docs/RELATORIO_DECISOES.md`.

## Conventions to preserve
- pt-BR UI strings; code, identifiers and docs in English (domain words keep Portuguese names).
- No secrets in `NEXT_PUBLIC_*`; the browser never calls the backend (ADR-001).
- Demo data must never be shown as real: demo is refused in production, isolated behind one import point, and always bannered (ADR-006).
- Every page, Server Action and Route Handler calls the session DAL itself; layout and `proxy.ts` are not boundaries (ADR-005).
- Mutations: DAL, own validation, fresh read, then the port; the backend is the authority on concurrency (ADR-008).
- Messages for failures are app-owned pt-BR text chosen by failure type, never the server's text, URL, body or token (ADR-004).
- Focused notice groups are named by their message (`aria-labelledby`), not by a bare label, and are not also live regions (one announcement).
- Tests mirror the code next to it (`*.test.ts(x)`); assert by role, label or text content (`jest-dom` is not installed).

## Commands
| Area | Purpose | Command | Defined in |
|---|---|---|---|
| web | install | `npm ci` | `package-lock.json` |
| web | run (demo) | `npm run dev` with `PAINEL_MODO=demo` (see `README.md`) | `package.json` |
| web | lint | `npm run lint` | `.harness/quality.conf` |
| web | typecheck | `npx next typegen && npx tsc --noEmit` (also `npm run typecheck`) | `.harness/quality.conf` |
| web | test | `npm test` | `.harness/quality.conf` |
| web | build | `npm run build` | `.harness/quality.conf` |
| repo | gates | `bash .claude/harness/quality.sh` | `.claude/harness/` |

There is no `format` gate (no formatter configured).

## Testing
Vitest 4 + Testing Library with jsdom (`vitest.config.ts`, `vitest.setup.ts`; tests are `src/**/*.test.{ts,tsx}`, run with `npm test`). Dependencies approved as D1 by the owner on 2026-11-22. `vitest` is pinned to major 4 because vitest 5 requires `@types/node` 22 or newer and the project has 20; `jest-dom` is not installed. `vitest.setup.ts` polyfills `CSS.escape` (jsdom lacks it). Tests use an injected `fetch` and mocked server modules, no MSW (A16), and make no network request. Last full run reported for this update (2026-11-24): 81 test files, 1726 tests. These counts come from the owner's run and were not repeated by the session that wrote this text. Earlier, on 2026-11-23: 67 files, 1244 tests; lint, typecheck and build passed then (see Risks for the lint warning). Not covered: a real browser (no E2E; T16 is cancelled), a screen reader, the `__Host-` cookie in Safari or on a non-localhost http host, the real backend.

## Environments and configuration
Server-only variables, names in `.env.example` (never values); a variable with the `NEXT_PUBLIC_` prefix and a panel name is a configuration error.
- `PAINEL_MODO`: `api` (default) or `demo`. `demo` is refused when `NODE_ENV=production`.
- `REPARA_API_BASE_URL`: backend base URL, required in `api` mode; `https`, or `http` only for `localhost`/`127.0.0.1` outside production; no userinfo, query or fragment.
- `PAINEL_SESSION_SECRET`: base64, at least 32 bytes after decoding, seals the session cookie. Changing it ends every session.
- `PAINEL_NOME_ORGAO`: optional agency name shown in the panel (default "Painel da prefeitura").
- `PAINEL_IP_CLIENTE` (`desligado` default or `vercel`) and `PAINEL_CHAVE_IP` (at least 32 characters, required with `vercel`): with `vercel`, the client IP is read from `x-forwarded-for` and sent to the backend as `X-Repara-Cliente-Ip`, with the secret in `X-Repara-Painel-Chave`, only on `/gestor/**` (spec AC-12). `PAINEL_CHAVE_IP` must equal one of the backend's `REPARA_PAINEL_CHAVES`. Without it no IP is sent.
- `PAINEL_GOOGLE_CLIENT_ID`, `PAINEL_GOOGLE_CLIENT_SECRET`, `PAINEL_URL_PUBLICA`: staff login with Google (ADR-010). All three or none. The client id must equal the backend's `GESTOR_GOOGLE_CLIENT_ID`; the secret is server-only; the redirect URI is `PAINEL_URL_PUBLICA` + `/entrar/google/retorno`.
- Set on the backend (names only; the panel does not read them): `GESTOR_GOOGLE_CLIENT_ID`, `REPARA_PAINEL_CHAVES` (0 to 2 keys, 32 characters or more each), `REPARA_GESTOR_ADMINS_INICIAIS` (first administrators, e-mails kept out of git), `REPARA_GESTOR_AUDITORIA_CHAVE_IP` (audit IP key; empty = IP not recorded). With the staff login on and no panel key, the backend refuses to start outside the `local`, `dev` or `test` profiles.
An invalid configuration renders a pt-BR error screen that names the variables, never their values (AC-1). `api` mode has no adapter yet and answers `AdaptadorIndisponivelError`.

## Risks and known issues
- Nothing runs against real data, PostgreSQL, Google or Vercel (NOT RUN). The panel's `docs/API_CONTRACT.md` is out of date on the staff login: it still says the backend has none. The backend's contract (BC) is the source. The data routes are proposals (`docs/BACKEND_ROTAS_NECESSARIAS.md`); T15 waits for them and for the contract to be published in the backend's `API_CONTRACT.md`.
- WD3 (2026-11-26): the status change follows the published contract (reopening with a reason, read-only protocol, `situacao-http.ts`), tested with fake `fetch` only; the adapter is not plugged in until WD7. This supersedes the T15 and "proposals" statements above for the routes WD0 to WD3 cover (`docs/API_CONTRACT.md`; full refresh is WD9). Open for WD7: no re-read after a mutation with unknown outcome. Gates including build passed; lint also warns on an unused `_anterior` in `src/features/entrar/FormularioEntrar.tsx`.
- The mutations' concurrency and ownership checks in the app are UX only; they depend on the backend rules recorded as requirements 10 to 15 for the T15 adapter (`src/server/painel/README.md`).
- Session: logout revocation is best effort (stateless seal), no key rotation, no BFF login rate limit (decision 7; the staff login limits are the backend's, BK1 to BK6), `X-Forwarded-Host` must reach Next behind a proxy, `next dev` must never be exposed (`src/server/session/README.md`). Not verified in a real browser.
- Photos: the proxy protects the app side only; per-photo authorization is the backend's (B4). Two `eslint-disable-next-line @next/next/no-img-element` in `FotoGrade.tsx` await the owner's confirmation (ADR-007).
- Demo state is in the memory of one process and is lost on restart (ADR-006).
- Lint reports one warning, existing before T17: `src/features/demanda/unir/navegar.ts` uses `window.location.assign()` to go to `/entrar?expirou=1` (chosen so no `redirect()` is thrown inside the dialog's `try`; report decision 20).
- Known UX limits recorded in the decision report: queue page changes are not announced by a live region (decision 14), merge and split text about what happens to the absorbed demanda's protocol and status is UNKNOWN (Q3), correcting the only occurrence of a demanda empties it (decision 21), the occurrence ownership check scans the demanda's occurrences up to 2000 (decision 22).
- `repara-web` has its own git repository (created by `create-next-app`), separate from `../repara`.
- Accepted staff-login risks (decision report, 2026-11-24): IPv6 limits count per `/64`; the Vercel egress IP is shared when the IP header is missing; `email_verified` has no domain restriction (Q19 open: Workspace `hd` or 2FA).
- Open with the owner: Q18 (create the panel's OAuth Web client and its secret, and who keeps the secret), Q19, and BK10 (backend variables and deploy, a human step). Deploy and push are out of scope by the owner's decision.
- Local commits, not pushed: backend `2dee5ab`, `ebf7c9e`; panel `3dc9726`, `2de5975`, `09e727a`.

## Unknowns and questions
See Q1 to Q12 in the spec: roles (Q1), allowed status transitions and protocol format (Q2), merge rules (Q3), review with zero candidates (Q4), address source (Q5), citizen identity visibility (Q6), independent reports (Q7), "people follow" definition (Q8), staff account creation (Q9, answered by the owner with the Google allowlist; see the decision report) and session lifetimes (the backend's: 30 minutes idle, 8 hours absolute), tracking-code visibility (Q10), single or multi-agency (Q11), hosting, domain and TLS (Q12). The real internalCode for refusing an association to a closed demanda (B11) is UNKNOWN.

<!-- keep: everything below this line survives /harness-init refresh -->
## Team notes
