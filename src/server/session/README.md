# src/server/session

Sealed session cookie and data access layer (spec ADR-W2, AC-7 to AC-10, task T5).

## Pieces

- `selo.ts`: AES-256-GCM seal of `{token, expiry, nome, papel}` with `node:crypto`. Key = HKDF-SHA256 of `PAINEL_SESSION_SECRET`. Tampering, another key, garbage or oversize is `invalida`; an authentic value past its expiry is `expirada`. Both mean "no session".
- `cookie.ts`: name `__Host-repara_painel` and attributes (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, no `Domain`, `Max-Age` up to the backend expiry).
- `dal.ts`: the data access layer. Pages and layouts call `getGestorAtual()`; Server Actions and Route Handlers call `executarComSessao(fn)` (or `sessaoParaAcao()`). Each of these calls checks the cookie, asks the backend (`AutenticacaoGestor.gestorAtual`) and requires the role `SERVIDOR_PUBLICO` or `ADMINISTRADOR` (assumption A2). The one exception is the photo route, which calls `executarComSessaoSelada(fn)` (ADR-012): in `api` mode it checks the cookie and the role locally and leaves liveness to the backend's photo route; demo mode runs the full check. A missing or dead cookie never reaches the backend. The backend token never leaves this module: callers get `{ gestor, modo, repositorio }`, or only `{ repositorio }` from `executarComSessaoSelada`.
- `../../proxy.ts`: optimistic redirect only. Access is never decided there. `/entrar?expirou=1` clears the cookie only when it does not open (invalid or expired), so a link cannot log out a valid session.

## Google sign-in (PW3) and sign-out (PW4)

- Flow (spec AC-18): the button is a Server Action (`features/entrar/actions.ts`, `entrarComGoogle`). It asks the backend for a nonce and `vinculo`, creates `state` and a PKCE verifier (`server/oauth/google.ts`, `node:crypto`), seals `{state, verificador, vinculo}` in the login cookie `__Host-repara_login` (`selo-login.ts`: own HKDF info and AAD, `HttpOnly`, `Secure`, `SameSite=Lax`, `Max-Age` at most 10 min and at most the nonce expiry) and redirects to Google. Google returns to `GET /entrar/google/retorno` (`app/entrar/google/retorno/route.ts`, logic in `features/entrar/retorno-google.ts`), which ALWAYS clears the login cookie, checks `state` in constant time, exchanges the `code` at Google (5 s, `redirect: "error"`, client secret only in the request body), sends the ID token and `vinculo` to the backend, and seals the session through `preparar-sessao.ts` (role check, `Max-Age` up to the backend expiry, revokes the previous session).
- A callback without the login cookie (login CSRF, replay of the URL, another browser) or with another `state` is "tente novamente" and touches neither Google nor the backend.
- The screen only receives a closed set of causes in `/entrar?erro=` (`naoAutorizado`, `tenteNovamente`, `limite` with `espera`, `indisponivel`); Google's `error` and any server text never reach it.
- Variables: `PAINEL_GOOGLE_CLIENT_ID`, `PAINEL_GOOGLE_CLIENT_SECRET`, `PAINEL_URL_PUBLICA` (all or none; none means sign-in unavailable in `api` mode). The redirect URI registered at Google must be `PAINEL_URL_PUBLICA` + `/entrar/google/retorno`; it is built from config, never from the request.
- Sign-out (`sair`): revokes with `revogar.ts` (5 s limit); when that fails, ONE more attempt runs through `after()` and is not repeated. The cookie is always cleared.
- Login limits: the BFF forwards the client IP (`ipDoCliente`) on `iniciar` and `entrar`; the backend rate limits and locks out (B1).

## Rules

- Do not read the cookie anywhere else, and do not return the token to a Client Component.
- A Server Component cannot write cookies. So a page only redirects (`/entrar` or `/entrar?expirou=1`); the stale cookie is cleared by `proxy.ts` (on `/entrar?expirou=1` and on any protected path where it does not open) and by the action flavor of the DAL.
- A page whose backend call answers 401 after the DAL passed (the cookie opens locally, the backend refuses it) cannot clear the cookie. It links (plain `<a>`, no prefetch) to `GET /sessao/expirada` (`src/app/sessao/expirada/route.ts`), which clears it and redirects to `/entrar?expirou=1`. That handler does not call the DAL on purpose (no data, one effect: removing the caller's own cookie).
- Clearing a `__Host-` cookie needs the same attributes (`Secure`, `Path=/`); a plain `cookies().delete()` is ignored by browsers. Always use `opcoesParaLimpar()`.
- **Every page, Server Action and Route Handler of the panel calls the DAL itself. Do not trust the layout**: a layout is not re-rendered on client navigations, and `proxy.ts` is only optimistic (a forged `Next-Action` header even passes it). Pages call `getGestorAtual()` (directly or through `sessaoOuTela()`); actions and handlers call `executarComSessao(fn)`, except the photo route (next rule). `src/app/(painel)/dal-em-todas-as-paginas.test.ts` fails when a `page.tsx` under `(painel)` neither calls the DAL nor imports a local component that does; exceptions go in its explicit `EXCECOES` map with a written reason (empty today).
- A wrong role throws `AcessoNegadoError` (no redirect: `/entrar` will send logged-in users to `/demandas`, which would loop; no logout either) and a backend that cannot answer throws `SessaoIndisponivelError`. There is NO `error.tsx` for them: RSC masks `message` and `name` of errors that reach a boundary in production. `features/shell/sessao-ou-tela.tsx` (`sessaoOuTela()`, used by `GuardaDoPainel` and by pages) catches both and renders the pt-BR screens "Você não tem permissão para esta ação." and "Não foi possível conferir sua sessão agora." (with "Tentar novamente", which reloads). It calls `unstable_rethrow` first so `redirect()`/`notFound()` are never swallowed. Pages should call `sessaoOuTela()` rather than `getGestorAtual()` bare, or the page shows a generic error.
- **The DAL runs at request time only.** Every entry point awaits `connection()` (`next/server`) right after `cookies()` and before the config, `obterPainel()` and the seal check (`abrir` reads the clock). With Cache Components and `partialPrefetching`, a runtime prerender of the App Shell resolves `cookies()`, so without it the seal check would read `new Date()` during a prerender; with it the prerender stops at the caller's Suspense fallback and no session data or backend call enters a prefetch. Consequence: never call the DAL inside `"use cache"`, `"use cache: private"` or `after()` (`connection()` throws there), and tests that run the real DAL must mock `connection` (`vi.mock("next/server", ...)`, see `dal.test.ts`).
- Layouts must treat `lerSessaoPainel()` failures with `motivo: "configuracao"` by rendering `PaginaErroDeConfiguracao` (see `features/shell/GuardaDoPainel.tsx`); `(painel)/layout.tsx` already does.
- Mutations are Server Actions only (Next compares `Origin` with `Host`); `serverActions.allowedOrigins` stays unset (AC-10) unless the deploy needs it (see "Deploy notes").
- **`executarComSessaoSelada` is for the photo route only (ADR-012).** In `api` mode it skips `gestorAtual` (`GET /gestor/me`), which is safe only because `fn` makes a backend call with the same bearer (`GET /gestor/imagens/{id}`). Never use it for a page, a Server Action, a mutation or any other read. The guard test `src/server/session/sessao-selada-so-nas-fotos.test.ts` fails when another non-test file under `src/` mentions it. A backend photo route that stopped validating the bearer would go unnoticed here; the manual check of WD8 covers it (`RT`).

## Deploy notes and residual risks

- **Logout revocation is best effort.** `sair()` asks the backend to revoke the token (5 s limit) and always clears the cookie, but the sealed cookie is stateless: a copy of it stays usable until the backend token expires or is revoked. Residual risk: require a short backend token TTL (backend requirement, not enforced here).
- **Reverse proxy and Server Actions.** Next compares the `Origin` header with `Host` / `X-Forwarded-Host`. The proxy must forward `X-Forwarded-Host` (and the real `Host`) correctly. Set `serverActions.allowedOrigins` only if the public host still differs from what Next sees; do not set it otherwise.
- **`NODE_ENV` must be `production` in the deploy.** Demo mode with its public credential only exists outside production; in production the demo code is not even bundled. `next dev` must never be exposed.
- **Login rate limit: the BFF does NOT limit.** The client IP is UNKNOWN behind a proxy and an in-memory counter would give a false sense of protection (and break with several instances). The lockout of repeated failures is a backend requirement (B1); the BFF only shows the `429` message with `Retry-After`.
- **Redirect inside Suspense (`cacheComponents`).** When a page redirects from inside a Suspense boundary after the response started streaming, the redirect reaches the browser as a client-side redirect with HTTP 200, not a 3xx. `proxy.ts` handles the common case (no or bad cookie) before rendering, so this only happens for a session the proxy accepted and the backend refused. T7 must provide an accessible `loading.tsx` (status role, pt-BR text) for the panel routes.
- **No `kid` and no key rotation.** The seal has no key id: changing `PAINEL_SESSION_SECRET` invalidates every session at once (everyone goes back to `/entrar?expirou=1`). Plan deploys that rotate it accordingly.

## `__Host-` prefix in development

The prefix requires `Secure`, and `Secure` is never relaxed here. In practice:

- Chromium and Firefox accept a `Secure` cookie from `http://localhost` (treated as a secure context): `npm run dev` and `next start` on `http://localhost:3000` work.
- Safari and any plain-http host that is not `localhost` (a LAN IP, a container hostname) drop the cookie and login appears to do nothing. Use `https` (for example a local TLS proxy) or `localhost`.
- No fallback to a name without the prefix exists on purpose (the spec requires `__Host-`).
- Not verified in a real browser yet (manual check in the spec test plan, NOT RUN).

## Demo mode

In demo mode sessions live in the memory of the demo panel (lost on restart); a surviving cookie then fails the backend check and goes to `/entrar?expirou=1`.
