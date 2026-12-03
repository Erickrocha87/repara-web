# Architecture decisions

Short records of durable decisions, newest first. One entry per decision.
Task history does not belong here (it lives in `docs/RELATORIO_DECISOES.md`).
The panel spec (`../repara/docs/specs/2026-11-22-painel-gestor-web.md`) names W1 to W4; they are ADR-001 to ADR-004 below.

## ADR-014: Map screen and mini-map with Leaflet and MapTiler raster tiles
- Date: 2026-11-30
- Status: accepted by the owner (2026-11-30: "ajuste no backend a rota", "usamos o maptiler como mapa, continuar para padrão"). Supersedes spec A10 (mini-map out of the MVP) and A14 (menu item "Mapa" hidden). Not run against the real backend or MapTiler (`RT`, NOT RUN); demo mode and unit tests only.
- Context: the design (`Servidor.dc.html`, boards "Mapa" and "Demanda") has a map of the open demandas and a mini-map with the grouping radius. The citizen route `GET /demandas` needs a device session, so the panel cannot use it; the staff routes had no coordinates. The mobile app draws MapTiler `streets-v2` raster tiles with `flutter_map` (ADR-006 of `../repara`).
- Decision:
  - Backend: new staff route `GET /gestor/demandas/mapa` (open, not merged demandas, positions snapped to the same privacy grid as the public map, queue rank `posicaoFila`) and optional snapped `latitude`/`longitude` on `GET /gestor/demandas/{id}`.
  - Panel: dependency `leaflet` 1.9.4 (+ `@types/leaflet` 1.9.20, dev), the web counterpart of `flutter_map`, loaded only in the browser (`import("leaflet")` inside an effect). Markers and clusters are drawn by the panel (`features/mapa/agrupamento.ts`), no clustering plugin.
  - Tiles: MapTiler `streets-v2`, 256 px, `@2x` on retina, with the server variable `PAINEL_MAPTILER_KEY` passed to the map as a prop. The browser requests the tiles, so the key is public by nature: restrict it to the panel origin. Tile and geocoding requests send only the origin as referrer (`referrerPolicy: "origin"`; the page itself is `no-referrer`). Without the key: OpenStreetMap demo tiles (development only, as in the app).
  - Address search on the map: MapTiler geocoding from the browser, only with the key; sends the typed text, `language=pt`, `country=br`.
  - The map photo thumbnails come from a Server Action (`fotosDaDemanda`) that returns image ids only; the bytes go through the existing photo proxy.
- Alternatives: MapLibre GL (vector, heavier); an SVG drawing without real streets (rejected by the owner's choice of MapTiler); the citizen `GET /demandas` (needs a device session).
- Consequences: a third party (MapTiler) receives tile requests revealing the area a staff member looks at, and the typed address searches; the privacy notice must say so. The empty-map centre is Porto Alegre (the design's city), an assumption.

## ADR-013: Unknown mutation outcome: refresh and say so, never resend
- Date: 2026-11-27
- Status: accepted (WD7, spec `docs/specs/2026-11-27-wd7-modo-api.md`, AC-6 to AC-8; assumptions W7-3, W7-4, W7-7, W7-8 and W7-9). Adopted under the owner's standing instruction of 2026-11-27 ("take the recommended option, record it, report at the end"); not confirmed by the owner in person. Not run against the real backend (`RT`, NOT RUN).
- Context: a mutation whose request was sent can end without a usable answer (timeout, lost connection, unreadable answer, `500`, unknown failure). Until WD7 the screens showed the common "Tente novamente" text and kept the data they had. The backend has no idempotency key, and the contract says to read the state before sending again (`docs/API_CONTRACT.md`, client obligation 6). A repeat is refused by the backend (stale `versao`, repeated split `409`, repeated category `409` or `404`, union `404`, review `404` or `409`, authorization `409`; deactivation is idempotent), but a union cannot be undone.
- Decision:
  - An unknown outcome is one of `tempoEsgotado`, `semConexao`, `respostaInvalida`, `servidor` or `desconhecida` (`resultadoIncerto`, `src/server/api/falhas.ts`), and only for the answer of the mutation itself: the actions set an `enviado` flag right before the port call, and the union applies it only to the merge's answer (a failed pre-check read is never an unknown outcome).
  - `servicoIndisponivel` (lock not obtained, nothing written) and `limiteExcedido` are known outcomes and keep their handling. So does any failure of a read made before the request was sent.
  - The seven actions (`alterarSituacao`, `separarOcorrencia`, `corrigirCategoriaOcorrencia`, `unirDemandas`, `decidirRevisao`, `autorizarServidor`, `desativarServidor`) revalidate the screens they revalidate on success, for the ids the answer gave, and return `MENSAGEM_RESULTADO_INCERTO` with the feature's refresh cause (situação, ocorrência, servidores: `geral`; união: `geral` with `atualizar`, which refreshes both demandas; revisão: `recarregar`). They never resend and make no confirming read (W7-4).
  - Where the notice is shown:
    - Split and category: `AvisosOcorrencias` shows it as an alert. It has no path rule of its own, because the refresh may remove the card that sent the change.
    - Review: `AvisosRevisao` shows it as an alert, prefixed "Sobre a decisão anterior: " (the prefix is new copy), since on `/revisao` it may sit above the next item. The unknown-outcome notice is announced without the next item, so it stays on the item the user was deciding and is dropped on any other path (W7-8).
  - Logging: `next.config.ts` sets `logging: false`, which turns off all development-server console logging: incoming requests, Server Function calls, fetch lines and browser console forwarding. Only that setting also stops a fetch with a cache warning from printing its full backend URL. In `api` mode the terminal would otherwise print Server Function arguments (protocol, reason, e-mail) and request URLs (search `q`). This is assumption W7-9, adopted under the owner's standing instruction and pending confirmation. No log sink is wired (W7-1).
- Alternatives:
  - A confirming read after the outcome (rejected, W7-4): a read right after a timeout cannot prove the change was not applied, because the request may still be running. The refreshed screen shows the state the backend has now.
  - An automatic retry (rejected): the contract forbids it, and a union cannot be undone.
  - Keeping the common "Tente novamente" text (rejected): it invites a resend of a change that may already be applied.
- Consequences:
  - The message can appear when the change was applied; the refreshed screen then shows the truth.
  - Limitation: if the re-read that follows the revalidation also fails, the error screen replaces the message. That happens on the demanda detail (`ErroDaDemanda`), on the shell's session screens (`TelaSessaoIndisponivel` through `sessaoOuTela`) and on the staff list (`PaginaServidores`). The user sees the error screen instead of the notice.
  - The dev logging change affects only the development terminal. It does not change what the browser or the backend receive.
- How to revert:
  - Remove the `resultadoIncerto` branches of the seven actions (and their `enviado` flags), `MENSAGEM_RESULTADO_INCERTO` and `resultadoIncerto` in `src/server/api/falhas.ts`, and the first line of `recusaDaUniao` (`features/demanda/unir/actions.ts`). Restore the common failure text for those failures.
  - Remove the review notice prefix (`PREFIXO_DECISAO_ANTERIOR` in `PainelDeRevisao.tsx`) and the `alerta` branch of the occurrence notices if they are no longer used.
  - Remove the `logging` block of `next.config.ts` to restore Next's default development logging.
  - Update `src/server/painel/README.md` ("Unknown mutation outcome").

## ADR-012: In api mode the photo route checks the sealed cookie locally; the backend's photo route decides liveness

- Date: 2026-11-27
- Status: accepted (WD-A16, spec `docs/specs/2026-11-27-wd-a16-foto-sem-me.md`). It amends the session check that ADR-005 and ADR-007 describe, for `GET /api/fotos/{id}` only. `api` mode is plugged into `criarPainel` since WD7 (ADR-013); nothing has run against the real backend (`RT`, NOT RUN, checked manually in WD8).
- Decision 1 of the spec, recorded exactly as the spec states it:

  > **Owner decision 1 (A-16) was taken as approved on 2026-11-27, under the owner's standing instruction of that date ("take the recommended option, record it, report at the end"). The recommendation was "approve with ADR".** It has not been confirmed by the owner in person.

- Context: every `GET /api/fotos/{id}` ran `executarComSessao`, so each photo cost one `GET /gestor/me` (120/min per session) on top of the photo itself (`GET /gestor/imagens/{id}`, 300/min per session). The thumbnail pace was sized for `/me`.
- Decision:
  - `executarComSessaoSelada` (`src/server/session/dal.ts`) is a second session check. It shares the cookie and seal code with `executarComSessao` (`abrirCookieDeSessao`). In `api` mode it opens the sealed cookie locally, refuses a sealed role outside the panel roles (`acessoNegado`, no backend call), and gives `fn` only the repository bound to the token. It does not call `gestorAtual`. The backend's bearer check on the photo route decides whether the session is still alive; a `401` from it clears the cookie.
  - Demo mode (any mode other than `api`) runs the full check, `gestorAtual` included, so its behaviour does not change.
  - Only `servirFoto` (`src/server/painel/fotos.ts`) may use the function. The guard test `src/server/session/sessao-selada-so-nas-fotos.test.ts` fails when any other non-test file under `src/` mentions it.
  - Pages, Server Actions and mutations keep `GET /gestor/me`.
  - The thumbnail pace is 400 ms after a burst of 8 (`RITMO_MINIATURAS`, `src/features/demanda/carregamento-foto.ts`): at most 158 thumbnails per tab in any 60 s, about half of the 300/min photo limit.
- Threat model in api mode (what still stops a bad session once `/me` is skipped):

  | Caller | Stopped by | Answer | Cookie |
  |---|---|---|---|
  | No cookie | session check, before the id is read | 401, no backend call | kept |
  | Forged, tampered, other key, garbage, oversize, or past its expiry | local seal check | 401, no backend call | cleared |
  | Sealed role outside the panel roles | local role check | 403, no backend call | kept |
  | Authentic, unexpired seal whose backend session is dead (logout, idle 30 min, eviction, role change, deactivation) | backend bearer check on `GET /gestor/imagens/{id}` | 401, no bytes | cleared |
  | Authentic seal, id the adapter refuses locally (for example `abc`: `ID_FOTO` accepts it, the backend id rule does not) | the adapter, before any request | 404, no backend call, even if the backend session is dead | kept |
  | Live session, photo it may not see | backend visibility rule (B4) | 404 or 403 | kept |
  | Backend down while checking the bearer | backend `503` (with `Retry-After` only if the backend sends it) | 503 | kept |

- What is lost:
  - The panel's second, independent liveness check per photo. If the backend's photo route ever stopped validating the bearer, the panel would not notice. Mitigation: the manual check of WD8 (`RT`).
  - A dead backend session on a locally refused id keeps its cookie until a request reaches the backend (the row above). A new check of a dead session is possible only through a request with a backend id.
  - An authentic-seal caller now gets an answer that depends on the id format before any backend call (404 for `abc`, 401 for a numeric id once the session is dead). That reveals the format rule of the adapter, not whether a photo exists.
  - The panel no longer gets a fresh name or role on photo requests. The route does not use them.
- Demo mode: there is no backend, so the only authority would be the demo's in-memory `com()`, which checks no role. The demo keeps the full check.
- How to revert:
  - In `src/server/painel/fotos.ts`, call `executarComSessao` again (it gives `fn` the same `sessao.repositorio`).
  - Delete `executarComSessaoSelada` and its helper use in `dal.ts`, its tests in `dal.test.ts`, its api-mode cases in `fotos-sem-sessao.test.ts`, and the guard test.
  - Restore `RITMO_MINIATURAS.intervaloMs` to 800 and its comments in `carregamento-foto.ts` (and its tests).
  - Restore the paragraphs of `src/server/session/README.md` and `src/server/painel/README.md` that describe the photo route.
- Alternatives:
  - Keep `GET /gestor/me` on the photo route (rejected: it caps the photos at 120/min per session and forces the slow thumbnail pace).
  - Skip `/me` in demo mode too, relying on `com()` (rejected: the demo must stay as it is, and `com()` checks no role).

## ADR-011: Panel-side guard on "Unir demandas" while owner decision 2 is open
- Date: 2026-11-27
- Status: accepted for now (WD6, spec `docs/specs/2026-11-27-wd6-unir.md`, assumption W-1). Adopted on 2026-11-27 under the owner's standing instruction to take the recommended option; pending the owner's confirmation (open question 1 of that spec).
- Context: a union moves every occurrence of the absorbed demanda to the survivor and cannot be undone. The backend does not compare protocols or statuses. Afterwards, whoever follows the absorbed demanda sees the survivor's status and protocol (`docs/API_CONTRACT.md`, "Union effects"). The survivor does not inherit the protocol, so an absorbed demanda with a protocol can lose it, and a more advanced absorbed demanda can move the citizen's status backwards. The owner's decision 2 (refuse in the backend, or let the survivor inherit the protocol, which revisits A-12) is pending, and the backend rule (BE-4) is in another repository.
- Decision: before the union is sent, the panel refuses a pair where the absorbed demanda has a protocol, or its status ranks above the survivor's (`ABERTA` below `EM_ANDAMENTO`; closed demandas are refused elsewhere). The refusal gives the reason and, when the reverse union is allowed, a link to open that demanda. The rule is `src/features/demanda/unir/regra.ts` (`bloqueioDeUniao`, `podeInverter`, `mensagemDeBloqueio`). The dialog applies it for display; the action applies it again to fresh reads, before the port call. It is a product rule of the panel's server (BFF), NOT a security boundary: the backend still accepts such unions and another client can make them. The versions close the race between the read and the merge: any status or protocol change raises `versao`, so the backend answers `409`.
- Alternatives: (a) warning with an extra confirmation only (rejected: the owner's recommended option is to refuse); (b) hide blocked candidates (rejected: the admin would not learn why the duplicate is missing, nor that the reverse union works); (c) refuse, with the reason and a link to the reverse direction (chosen).
- Consequences: for these pairs the panel is stricter than the backend, so a union the backend would accept cannot be made from the panel. Where the reverse union is allowed it stays available. A pair blocked in both directions (always when both demandas have a protocol; also, for example, an open demanda with a protocol and an in-progress one without) cannot be merged in the panel until owner decision 2 is taken. The guard does not cover chained unions (A-13). To revert when BE-4 decides: map the backend's new refusal in `src/server/api/erros.ts` and in `recusaDaUniao` (`features/demanda/unir/actions.ts`); delete `regra.ts` and `regra.test.ts`; remove its two call sites (`UnirDemandas.tsx`, `actions.ts`), the blocked-choice UI (the message group with its link, and the card suffix) with the tests of the blocked choice, and the `status` and `numeroProtocolo` props of `UnirDemandas` (passed by `DetalheDemanda.tsx`). The backend's own error then replaces or confirms the refusal.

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
- Status: accepted (implemented in T9, security reviewed; the real adapter requirements are pending in T15). Session check on the photo route amended by ADR-012.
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
- Status: accepted (implemented in T5, security reviewed). Amended by ADR-012 for `GET /api/fotos/{id}` only.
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
