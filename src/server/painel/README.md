# src/server/painel

Server-side panel ports (`portas.ts`), domain (`dominio.ts`) and the selection point (`repositorio.ts`).

## Rules

- Only `repositorio.ts` may import `@/server/demo`, statically, with `import()`, with `require()` or with `export ... from` (ESLint `no-restricted-imports` + `no-restricted-syntax`; test: `isolamento-demo.test.ts`). Everything else gets the panel from `obterPainel()`.
- The demo `import()` sits behind `process.env.NODE_ENV !== "production"` read directly in the function, so the production build drops the demo chunk. Do not move that check into a variable or a parameter.
- The cached panel lives on `globalThis` (survives dev HMR). It is single-process and not persistent: a restart or a second instance starts again from the fixtures and every demo session is lost.

## Contract: `obterPainel()` needs dynamic data first (`cacheComponents`)

`next.config.ts` enables `cacheComponents`. `obterPainel()` reads `process.env`, so it may only be called after something dynamic was awaited in the same render or action:

```ts
await connection(); // or: await cookies()
const painel = await obterPainel();
```

Every page, layout, route handler and server action that needs the panel already reads the session cookie first, so this holds. Do not call it at module level or inside a `"use cache"` function.

## Session and deploy (T5)

Every panel page, Server Action and Route Handler must call the session DAL itself (`getGestorAtual()` / `sessaoOuTela()` for pages, `executarComSessao()` for actions and handlers); never rely on the layout or on `proxy.ts`. A test enforces it for pages. Deploy requirements (`NODE_ENV=production`, `X-Forwarded-Host` through the reverse proxy, no BFF login rate limit, best-effort logout revocation, no key rotation, no `next dev` exposed) are in `../session/README.md`, "Deploy notes and residual risks".

## Photo proxy (T9)

`src/app/api/fotos/[id]/route.ts` (GET only) delegates to `servirFoto` in `fotos.ts`. The DAL (`executarComSessao`) runs first, then the id must match `ID_FOTO`, then `repositorio.foto(id)` is called with a 40 s backstop; the answer is checked again (type allow-list, signature, size cap, all in `regras-foto.ts`) because the repository is not trusted. Replies carry no body on failure (401, 403, 404, 429, 502, 503; `Retry-After` on 429 and 503 when known). The HTTP adapter (below) builds the backend path only by appending the validated id to its own fixed route and enforces its own timeout (the port has no `AbortSignal`). The one Route Handler that does not call the DAL is `src/app/sessao/expirada/route.ts` (clears the caller's own cookie, no data); see its comment.

## Requirements for the HTTP adapter (T15)

From the T9 security review (M1/M2). They bind the real `foto(imagemId)` and are not met by the demo; each needs a test in T15.

1. **Authorization is the backend's, per photo, with the manager's own token.** The adapter sends the session token of the caller. No service credential, and no pre-signed or storage URL fetched without that token (B4). A manager of one scope must not read a photo outside it just because the proxy is trusted.
2. **Fixed path, fixed origin.** Build the URL as `<fixed origin from config> + <fixed route prefix> + encodeURIComponent(id)`. Never accept a URL, host or path from the repository result, from the id or from a redirect. `ID_FOTO` already limits the id; the encoding is a second layer.
3. **`redirect: "error"`.** A redirect from the backend is a failure, never followed (it could send the bearer token to another host).
4. **Forward nothing from the browser request.** No `Range`, `Host`, `Cookie`, `Authorization` or any other incoming header; the adapter builds its own headers (bearer, `Accept: image/jpeg, image/png`).
5. **Time and size limits before buffering.** `AbortSignal.timeout(...)` on the fetch (the port has no signal, so the `Promise.race` in `fotos.ts` does not cancel the request), and a streaming byte cap (`MAX_BYTES_FOTO`) that aborts while reading the body, not after `arrayBuffer()`. Reject a declared `Content-Length` above the cap early, but do not trust it.
6. **The upstream is not trusted.** Never pass its `Content-Type`, headers or body through: return only `{ bytes, contentType }` with `contentType` from the allow-list and bytes that match it (`servirFoto` checks again).
7. **Upstream errors become `PainelFailure`** (401 `naoAutenticado`, 403 `acessoNegado`, 404 `naoEncontrado`, 429 `limiteExcedido`, others `servidor`/`servicoIndisponivel`/`semConexao`/`tempoEsgotado`), never the upstream message, URL or body.
8. **Test: a foreign or unknown id.** With a fake `fetch`, an id the backend answers 404 or 403 for must reach the caller as 404 or 403 and never as bytes; the test also asserts method, URL, headers (bearer present, nothing forwarded) and `redirect: "error"`.

9. **Occurrences page size (T10 review).** The detail page asks `ocorrencias(id, { pagina: 1, tamanho: 10 * N })` with `N` up to 10 (`?mais=N`), so `tamanho` reaches 100. Confirm the backend's page-size limit for the occurrences listing (B3); if it is smaller than 100, the adapter must fetch pages `1..k` sequentially (each of the allowed size) and join them in order, still returning one `PaginaOcorrencias` with the real `total`. Test it with a fake backend that caps the size.

10. **Mutations: the backend is the authority on concurrency and transitions (T11 review, M1/B5).** The app pre-checks `versao` and `transicoesPermitidas` before every mutation (`alterarSituacao`, `unirDemandas`), but that read-then-write is UX only: it is not atomic and the check can be stale by the time the write happens. The real backend must (a) compare `versao` atomically with the write (compare-and-set, or an `UPDATE ... WHERE versao = ?` whose row count decides), answering `409 CONFLITO` for a stale one, and (b) validate the status transition itself on write (B5), never trusting the client. The adapter maps that `409` to `conflito`. Test it with a fake backend that answers `409` after an app pre-check that passed.

**Status (WD3): met by the backend contract and by the HTTP adapter.** The contract (`docs/API_CONTRACT.md`, "Mutations" and "Status rules") says a stale `versao` answers `409 CONFLITO` and a transition not allowed answers `422 TRANSICAO_INVALIDA`; the atomic compare and the transition check are the backend's (`RT`, not run against the real backend). `situacao-http.ts` (`criarSituacaoHttp`, `alterarSituacao`) sends `versao` as a JSON integer, forwards nothing else it was not given, maps `409 CONFLITO` to `conflito` and `422 TRANSICAO_INVALIDA` to `requisicaoInvalida` with `causa: "transicaoInvalida"`, and is tested with a fake `fetch` in `situacao-http.test.ts`. It is NOT plugged into `criarPainel` (WD7).
11. **Protocol length unit (T11 review, L1).** The app limits `numeroProtocolo` to 50 Unicode code points (`Array.from(...).length`). The backend column and validator must count the same unit (code points, not UTF-16 units or bytes), or a value the app accepts can be refused (or truncated) on write. Align it when B5 is published.

**Status (WD3): met by the backend contract and by the app's own check.** The contract (`docs/API_CONTRACT.md`, "Status rules") gives the protocol as 1 to 50 code points after canonical form (NFKC, spaces collapsed, trimmed, invisible fillers refused). The app counts the same unit: `protocoloValido` in `src/features/demanda/situacao/validacao.ts` checks `formaCanonicaProtocolo` with `Array.from(...).length`. The HTTP adapter (`situacao-http.ts`) does not re-check the length; it sends the value the action already validated. The backend's own count is `RT`, not run.

12. **Merge (B6) is atomic and authoritative (T12 review).** `unir` must run in ONE transaction that: locks BOTH demanda rows (in a fixed order, to avoid deadlocks); compares the surviving demanda's `versao` (`409 CONFLITO` if stale); checks that both are open and have the same category; rejects an `origemId` that was already merged (absorbed) and a `demandaId` that is itself an absorbed demanda; and only then moves the occurrences and marks the origin absorbed. If B6 publishes a `versaoOrigem`, add it to `UnirDemandas` and `CandidataUniao` and compare it too. The app pre-checks (`versao`, both demandas open and same category, origin among the offered candidates) are UX, not a guard. What happens to the absorbed demanda's protocol and status is UNKNOWN (Q3).
13. **Candidate search text (`q`) is a bound parameter (T12 review).** `candidatasUniao(demandaId, q)` receives free text typed by a manager (at most 100 code points, control and format characters refused by the action). The HTTP adapter must send it as a URL-encoded query parameter (`URLSearchParams` or `encodeURIComponent`) and the backend must bind it as a query parameter (never concatenate it into SQL, JPQL or a LIKE pattern without escaping `%`, `_` and `\`). Test it with `q` values such as `' OR 1=1 --`, `%`, `a&b=c`, `../x`, and assert the exact URL.
14. **Split and category change (B7/B8) are authoritative (T13).** `separar(ocorrenciaId)` and `corrigirCategoria(ocorrenciaId, categoriaId)` carry no `versao` and no demanda id in the port. The app checks, before the call, that the occurrence belongs to the demanda the user is looking at, that the demanda's `versao` is unchanged and that it is open (and, for a split, that it keeps at least one occurrence), but that read-then-write is UX only. The backend must, in one transaction, lock the occurrence and its demanda, refuse a closed demanda (`409`), refuse splitting the only occurrence of a demanda, refuse an unknown or identical category, and advance the `versao` of every demanda it touches (the old one, and the new or receiving one). If B7/B8 publish an `If-Match`/`versao`, add it to the port and compare it.

15. **Review decision (B11) is atomic and refuses a closed demanda with its own code (T14 review).** `decidirRevisao` must, in ONE transaction, check that the occurrence is still waiting (`EM_REVISAO`) and write the decision; a second decision on the same occurrence is `409 CONFLITO` ("already decided"). `ASSOCIAR` to a demanda that is closed (`RESOLVIDA`/`REJEITADA`/`encerradoEm`) must be refused with a DISTINCT `internalCode` (not the one of "already decided", and not a generic `CONFLITO`), writing nothing, and the occurrence stays in the review queue. The code is UNKNOWN until B11 is published; the adapter maps it to `requisicaoInvalida` with `campos: ["demandaId"]` (so the screen shows a field error and keeps the item), and the "already decided" `409` to `conflito` (the screen shows the notice and moves on). The app pre-checks that the candidate was offered for THAT occurrence and is open (UX only; `features/revisao/actions.ts`). The demo repository mirrors the rule (`painel-demo.ts`, `decidirRevisao`, with a test). Test it with a fake backend that answers both cases and assert the two mappings.

`/sessao/expirada` (same review): it does not clear the cookie when the browser marks the request `Sec-Fetch-Site: cross-site` or `same-site`; it answers 303 to `/demandas`.

## HTTP read adapter (WD1)

`leitura-http.ts` (`criarLeituraHttp(cliente, token)`) implements the reads of `PainelRepositorio`: `suportaBairro` (`false`), `contadores`, `categorias`, `fila`, `demandaPorCodigo`, `demanda`, `ocorrencias`. It is NOT plugged into `criarPainel` (WD7); photo, review and mutations are other tasks (WD2 to WD6). The facts are in `docs/API_CONTRACT.md`, which overrides requirements 10 to 15 above where they differ; everything is `RT`.

- Responses are validated by hand: a missing or malformed field invalidates the whole answer; unknown fields (`atualizadoEm`, `unioes`, ...) are not passed on (history entries are read with their `statusAnterior` and `motivo` by `lerEvento`, and the domain has both); an unknown `origem` or transition value is left out. `versao` and image ids become strings (a mutation must send `versao` back as a JSON integer).
- An unknown demanda status (queue item, detail or history entry) invalidates the whole response. This is deliberate: the status decides the tab, the "closed" rule and the offered actions, so the panel shows an error rather than guess or silently hide a demanda.
- Refused without a request: invalid ids, `tamanho` outside 1..100, a queue offset above 10 000, a blank or over-64 code. `q` is cleaned with the backend rules (`src/lib/format/busca.ts`) and `bairro` is never sent.
- Requirement 9: the backend allows `tamanho` 100, so the occurrences are one request. That route alone has a 2 MiB body cap.
- A closed demanda lists reopening transitions: decide "closed" by status or `encerradoEm`, never by an empty list.

## HTTP photo adapter (WD2)

`foto-http.ts` (`criarFotoHttp({ baseUrl, fetch }, token)`) implements `foto` and meets requirements 1 to 8 (tests in `foto-http.test.ts`). It is NOT plugged into `criarPainel` (WD7); `RT`.

- Own `fetch` (the shared client reads only JSON up to 1 MiB). Only the backend id `[1-9][0-9]{0,18}` produces a request; the proxy's `ID_FOTO` stays wider for the demo ids.
- One 35 s timeout covers headers and body (backend: 2 s slot wait plus 30 s storage default). The 16 MiB cap is applied while streaming, and the photo is fully buffered before the panel answers.
- `503` keeps `Retry-After` as `servicoIndisponivel.segundos`; the route passes it on. No retry on the server.
- Grid (`features/demanda/carregamento-foto.ts`): at most 4 thumbnails load at once per tab, only near the viewport (`IntersectionObserver`, no native `loading="lazy"`); one still queued leaves the queue when it leaves the viewport, while one already loading keeps its slot and its `<img>` until `load`, `error` or the 60 s watchdog (removing an `<img>` does not reliably abort the request). On unmount or `<Activity>` hide the slot and `<img>` are dropped at once (a hidden tree has no watchdog, so a kept slot could stall the queue); those requests may still finish, outside the limit. A failure is retried after about 5, 15 and 45 s (an `<img>` cannot read the status or `Retry-After`, so 404 is retried too), then "Foto indisponível" with a manual retry (also in the enlarged picture). A request with no `load` or `error` after 60 s counts as a failure.
- Every photo request also runs the DAL, hence one `GET /gestor/me` (120/min per session), a lower limit than the 300/min of the photos. Retries do not absorb that limit (each one is another `GET /gestor/me`). Interim mitigation (decision A-16 of the backend routes spec): after a burst of 8, a tab starts one thumbnail every 800 ms (at most 83 in any 60 s, retries and manual retries of thumbnails included), and 5 failures in a row pause the queue for 15 s.
- Residual risk until the owner approves the A-16 change to the photo route (a session-flow change): the pace is per tab, so two or more tabs of one session can pass 120/min; enlarged pictures (and their retries) are not paced; pages and actions spend the same quota. Past the limit, photos and the session check of other requests fail until the window passes.

## Configuration errors (AC-1)

`obterPainel()` rejects with `ConfigInvalidaError` (invalid environment, demo in production) or `AdaptadorIndisponivelError` (`api` mode before T15). The error page (T5/T7) calls `descreverErroDeConfiguracao(erro)` from `erro-configuracao.ts`, which returns a pt-BR title, message and variable names (never values), or `undefined` for any other error (rethrow it).

## Sign-in port (PW2 to PW4, spec `2026-11-23-backend-login-servidor-limite-e-revogacao`)

`AutenticacaoGestor` is `iniciar(ip?)`, `entrar({idToken, vinculo}, ip?)`, `gestorAtual(token)`, `encerrar(token)`. The HTTP adapter is `autenticacao-http.ts` (`criarAutenticacaoHttp(cliente)`): `POST /gestor/sessao/nonce`, `POST /gestor/sessao`, `GET /gestor/me`, `POST /gestor/sessao/encerrar`; `encerrar` treats `401` as success. `internalCode` mapping (`TOKEN_GOOGLE_INVALIDO`, `GESTOR_NAO_AUTORIZADO`, `LOGIN_GOOGLE_INDISPONIVEL`) is in `../api/erros.ts`. The adapter is NOT yet plugged into `criarPainel`: `api` mode still answers `AdaptadorIndisponivelError` until the repository adapter (T15) exists, because a `Painel` needs both. When T15 lands, build the client with `criarClienteBackend({ baseUrl, fetch, chavePainel: config.chaveIp })` and pass it to `criarAutenticacaoHttp`.

## Staff administration port (PW5, spec AC-21)

`AdministracaoServidores` is `listar()`, `autorizar({email, papel})`, `desativar(id)`; `Painel.administracaoPara(token)` binds it to a session, and the DAL hands it out as `sessao.administracao()` (a function, so it is only built where the role was checked). Page `/admin/servidores` and its Server Actions (`features/servidores`) are for `ADMINISTRADOR` only: the page calls `sessaoOuTela()` and then `ehAdministrador`, the actions run through `executarComoAdministrador` (role from the backend's `gestorAtual` on each call, never from the sealed cookie). The menu entry "Servidores" is navigation only. The HTTP adapter is `administracao-http.ts` (`criarAdministracaoHttp(cliente, token)`): `GET /gestor/admin/servidores`, `POST /gestor/admin/servidores` (`201` new, `200` reactivated, read through `ler(json, status)` of the client), `POST /gestor/admin/servidores/{id}/desativar` (`204`); it is not plugged into `criarPainel` yet, like the sign-in adapter. The demo is `demo/servidores-demo.ts`; the demo manager is an `ADMINISTRADOR` by default (`OpcoesDemo.papel`).

Requirements and limits to keep:

1. The backend is the authority: `409 CONFLITO` for an already active e-mail, for the caller's own row and for the last active administrator; `403` for a non-administrator. The app checks the role and the e-mail rule first (UX), and before a deactivation re-reads the list (unknown id, last administrator, own row).
2. The caller's own row is the one the backend marks `eu: true` on the list item (derived from the token, never from a parameter); `Servidor.eu` carries it and the table and the deactivation action block that row with certainty. The parser reads `eu` as a boolean and treats an absent field as `false` (older backend); a present non-boolean value is an invalid response. There is no name heuristic any more: with no `eu` row nothing is blocked as "own account" and the backend's `409` stays the safety net.
3. The three routes share 60 requests per minute per staff session (fixed in the backend). A deactivation costs two (list, then deactivate).
4. E-mails of staff are personal data: never logged (`rotaLog` is a template, messages never echo them).

The demo implements the same sign-in port without Google: `iniciar` issues a one-use `vinculo`, `entrar` accepts only `ID_TOKEN_DEMO` with a live one. There is no credentials hint and no password anywhere. Roles allowed in the panel: `SERVIDOR_PUBLICO` and `ADMINISTRADOR` (`papelPermitidoNoPainel`).
