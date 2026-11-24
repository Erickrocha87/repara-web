# Architecture decisions

Short records of durable decisions, newest first. One entry per decision.
Task history does not belong here (it lives in `docs/RELATORIO_DECISOES.md`).
The panel spec (`../repara/docs/specs/2026-11-22-painel-gestor-web.md`) names W1 to W4; they are ADR-001 to ADR-004 below.

## ADR-010: Staff sign-in with Google, authorization code + PKCE run by the BFF
- Date: 2026-11-23
- Status: accepted (PW2 to PW4 implemented; spec `../repara/docs/specs/2026-11-23-backend-login-servidor-limite-e-revogacao.md`; not run against the real backend or Google, NOT RUN)
- Context: the backend authorizes staff by an allowlist of Google accounts (nonce bound to a secret `vinculo`, ID token verified server-side). There is no password.
- Decision: the "Entrar com Google" button is a Server Action that gets the nonce, creates `state` and a PKCE verifier, seals them with the `vinculo` in a short-lived `__Host-` login cookie and redirects to Google. A Route Handler (`/entrar/google/retorno`) checks `state` in constant time, exchanges the `code` with `fetch` (5 s, no redirect, client secret only in a server variable and only in the request body), sends the ID token to the backend and seals the session as before. The login cookie is cleared on every answer. No third-party script, no dependency (`fetch` and `node:crypto`). The redirect URI comes from `PAINEL_URL_PUBLICA`, never from the request. The screen only gets a closed set of causes; Google's and the backend's text never reach it. Sign-out retries a failed revocation once through `after()`.
- Alternatives: Google Identity Services button (third-party script, CSP change); a library for OAuth (new dependency); a GET Route Handler to start the flow (no Origin check).
- Consequences: needs an OAuth Web client and its secret on the host (Q18); the sealed session stays stateless, so revocation still depends on the backend checking the session on every request (it does). Supersedes the password parts of ADR-002 and ADR-003 (`CredenciaisGestor` is gone).

## ADR-009: No `use cache` on manager data; mutations revalidate by path
- Date: 2026-11-22
- Status: accepted (implemented in T7 to T14)
- Context: `next.config.ts` enables `cacheComponents`. Everything the panel shows is per manager and changes under concurrent edits.
- Decision: panel pages read the session behind `<Suspense>` (`loading.tsx`) and use no `"use cache"` for manager data. Mutations call `revalidatePath` on the detail, the queue (`/demandas`) and the root layout (menu counters). The menu counters refresh only on a full layout render (load, refresh or a revalidation after a mutation), not on every client navigation. A Server Component cannot write cookies, so a backend `401` seen while rendering links to `GET /sessao/expirada`, which clears the cookie and redirects.
- Alternatives: `use cache` with `updateTag` (stale data across managers, no benefit for single-user views); live counters per page (an extra backend call per navigation).
- Consequences: every request reaches the backend (rate limits there matter); counters can lag until the next layout render; if a cached read is added later it must be tagged and the mutations must call `updateTag`.

## ADR-008: Mutations are Server Actions that re-check on the server; the backend is the authority
- Date: 2026-11-22
- Status: accepted (implemented in T11 to T14)
- Context: change status, merge, split, change category and review decisions are writes by a staff member. The ports (B5 to B8, B11) carry little concurrency information (`versao` on B5 and B6 only).
- Decision: each mutation is a Server Action in `src/features/<feature>/**/actions.ts` with a fixed order: (1) the session through the DAL (`executarComSessao`), (2) input validation with own code, (3) a fresh read of the target (`versao` compared first, then closed demanda, then the rule-specific checks such as "candidate offered for this occurrence", "category differs", "occurrence belongs to this demanda"), (4) the port call built only from validated fields, never from the raw form. Results are a typed state (`sucesso`, `erro` with cause `campo`, `conflito` or `geral`) with app-owned pt-BR text. A `409` or "not found" is the same answer ("someone else already acted") and the screen refreshes.
- Consequences: the read-then-write in the app is UX only (not atomic). The real backend must compare `versao` atomically, validate transitions and ownership, and refuse closed demandas: these are requirements 10 to 15 of the HTTP adapter in `src/server/painel/README.md`. Duplicate submits are blocked in the client component (same-tick guard plus a persistent "decided" guard where the item leaves the queue).

## ADR-007: Citizen photos only through an authenticated same-origin proxy; no `next/image`
- Date: 2026-11-22
- Status: accepted (implemented in T9, security reviewed; the real adapter requirements are pending in T15)
- Context: photos are citizens' personal data. The backend has no photo route yet (B4, proposal: `GET /gestor/imagens/{id}` with the manager's bearer, sanitized bytes). Pre-signed storage URLs leak through history and `Referer`.
- Decision: `GET /api/fotos/{id}` (`src/app/api/fotos/[id]/route.ts`, `servirFoto` in `src/server/painel/fotos.ts`) calls the DAL first, validates the id (`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`), asks the repository with a 10 s limit and checks the answer again (type allow-list `image/jpeg` and `image/png` confirmed by the signature, 16 MiB cap). Replies are `private, no-store`, `nosniff`, `inline`, CSP `sandbox`, `Vary: Cookie`, with no body on failure (401, 403, 404, 429, 502). The UI uses a plain `<img>` pointing at the proxy (two documented `eslint-disable-next-line @next/next/no-img-element`): `next/image` is not used because its optimizer would store citizen photos on the server disk. **The owner must confirm the two lint suppressions** (report decision 17).
- Consequences: the HTTP adapter (T15) must authorize per photo with the caller's own token, build a fixed path with `encodeURIComponent(id)`, use `redirect: "error"`, forward nothing from the browser, enforce its own timeout and a streaming byte cap, and never pass the upstream headers or body through (requirements 1 to 8 in `src/server/painel/README.md`).

## ADR-006: Demo mode is an isolated implementation, refused in production
- Date: 2026-11-22
- Status: accepted (implemented in T4; complements ADR-003)
- Context: the backend has no staff routes, so the panel can only run against fixtures for now, and fake data must never look real.
- Decision: `PAINEL_MODO=demo` selects `src/server/demo/` (fictional gestor, fixtures, in-memory state per process). Only `src/server/painel/repositorio.ts` may import it (ESLint `no-restricted-imports` and `no-restricted-syntax` plus the test `isolamento-demo.test.ts`), through a dynamic `import()` behind `process.env.NODE_ENV !== "production"` read inline, so the production build does not bundle it. Demo with `NODE_ENV=production` is a configuration error. A banner marks the demo on every panel screen and the login shows the fictional credential only in demo mode (`Painel.credenciaisDemo`).
- Consequences: demo state is single-process and not persistent (a restart or a second instance starts again; sessions are lost). Nothing demo can reach production, which also means nothing runs in production until the HTTP adapters (T15) exist.

## ADR-005: Every page, Server Action and Route Handler calls the session DAL itself
- Date: 2026-11-22
- Status: accepted (implemented in T5, security reviewed)
- Context: layouts are not re-rendered on client navigations and `proxy.ts` is only an optimistic redirect (a forged `Next-Action` header even passes it).
- Decision: access is decided in the data access layer, `src/server/session/dal.ts`. Pages call `getGestorAtual()` (through `sessaoOuTela()`, which renders the pt-BR screens for "no permission" and "cannot check the session"); actions and route handlers call `executarComSessao(fn)`. The layout and `proxy.ts` are never a security boundary. The DAL checks the cookie, asks the backend (`AutenticacaoGestor.gestorAtual`) and requires the role `SERVIDOR_PUBLICO` (assumption A2). A test (`dal-em-todas-as-paginas.test.ts`) fails when a page under `(painel)` neither calls the DAL nor imports a local component that does. The one handler without the DAL, `/sessao/expirada`, reads and returns no data, only removes the caller's own cookie, and does nothing for cross-site or same-site requests.
- Consequences: a new page, action or handler must call the DAL (the test catches pages, not actions); exceptions are listed explicitly with a reason (empty today).

## ADR-004: Validation at the boundary with hand-written parsers; no `zod`
- Date: 2026-11-22
- Status: accepted (W4; `zod`, D2, was not approved and is not installed)
- Decision: inputs from the browser (forms, search params, route params) and data from the backend are validated with own parsers and type guards, never with `as` on external data (same approach as the Flutter app's DTOs). Each feature has its `validacao.ts`/`parametros.ts` with tests. Errors shown to the user are app-owned pt-BR text chosen by the failure type; the server's `message`, URL, body or token are never shown (`src/server/api/falhas.ts`, `mensagemDaFalha`).
- Consequences: more code than a schema library, but no new dependency. If `zod` is approved later it replaces the parsers behind the same function signatures.

## ADR-003: Data source behind ports (`PainelRepositorio`, `AutenticacaoGestor`)
- Date: 2026-11-22
- Status: accepted (W3; ports and demo implemented in T4; HTTP adapters are T15, pending the backend)
- Decision: the panel depends on interfaces in `src/server/painel/portas.ts` and domain types in `dominio.ts`; `obterPainel()` (`repositorio.ts`) selects the implementation by `PAINEL_MODO`: `demo` (ADR-006) or `api`. In `api` mode today it rejects with `AdaptadorIndisponivelError`: there is no HTTP adapter. The domain types follow the proposals B1 to B14 and will be adjusted to the real contract; the screens do not change, the adapters do. Failures are a closed union `PainelFailure` (`src/server/api/falhas.ts`) mapped from the real error envelope and `internalCode` catalogue of the backend.
- Consequences: `obterPainel()` reads `process.env`, so under `cacheComponents` it must be called after dynamic data was awaited (`connection()` or `cookies()`), never at module level or inside `"use cache"`.

## ADR-002: Session in a sealed httpOnly cookie
- Date: 2026-11-22
- Status: accepted (W2; implemented in T5, security reviewed)
- Decision: the cookie `__Host-repara_painel` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, no `Domain`, `Max-Age` up to the backend expiry) holds `{token, expiry, nome, papel}` sealed with AES-256-GCM through `node:crypto`; the key is HKDF-SHA256 of `PAINEL_SESSION_SECRET` (base64, at least 32 bytes). Tampering, another key, garbage or oversize is "invalid", a valid value past its expiry is "expired"; both mean no session. The backend token never reaches a Client Component. Clearing a `__Host-` cookie always uses the same attributes (`opcoesParaLimpar()`).
- Alternatives: `iron-session` (new dependency), a server-side session store (needs Redis or a database), `localStorage` (forbidden by the stack pack).
- Consequences: the seal is stateless, so logout revocation is best effort (the backend must use a short token TTL and revoke on logout); there is no `kid`, so changing `PAINEL_SESSION_SECRET` ends every session at once; the BFF does not rate limit the login (the client IP is unknown behind a proxy and an in-memory counter would mislead): the lockout is a backend requirement (B1). The backend session token must be opaque and not rotating (parallel RSC requests would race on a rotating refresh), with idle and absolute expiry (B1). Deploy notes are in `src/server/session/README.md`.

## ADR-001: Panel is a separate Next.js project with server-side backend access
- Date: 2026-11-22
- Status: accepted (W1; the owner approved the spec on 2026-11-22)
- Decision: the manager panel lives in its own repository `repara-web` (Next 16, TypeScript, Tailwind, npm). The browser never calls the backend: Server Components, Server Actions and Route Handlers call it on the server with `REPARA_API_BASE_URL` (server-only, never `NEXT_PUBLIC_`). No `NEXT_PUBLIC_` variable with a panel name is accepted (configuration error).
- Alternative rejected: the browser calling the backend with a backend cookie (needs CORS, CSRF and a cross-site cookie in Spring).
- Consequences: backend credentials and URL never reach the bundle; no CORS or CSRF work on the backend; the panel needs its own contract file (`docs/API_CONTRACT.md`) and quality gates.
