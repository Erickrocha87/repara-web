# API contract — verified facts only

Every entry needs a source. Unknown values stay `UNKNOWN`. Never fill a value from naming conventions or guesses.

## How to read this file
- Synced on 2026-11-26 (task WD0 of `../repara/docs/specs/2026-11-24-backend-rotas-de-dados-do-painel.md`, "the spec"; its section "Modo autônomo", A-1 to A-13, overrides the ACs).
- **BC** = `C:\repara\backend\repara-backend\docs\API_CONTRACT.md`, cited by section name; read at backend commit `0db20e2` (clean tree). BC paragraphs that call a route "uncommitted" or "without handler" are superseded by its newest one: every panel route has a handler and is committed. Response DTOs, the security matchers and the protocol-conflict builder were also spot-checked in backend code.
- Only what the panel consumes is copied. Server internals (locks, writes, audit) and the order of refusals are in BC.
- **`RT`: every backend fact below is unverified at runtime.** No migration (V10 to V14) was applied to a persistent database, nothing ran against PostgreSQL or a real object storage, and no panel code ran against this backend.
- Lines marked **Panel:** are client obligations or panel facts (source file given), not server behaviour.
- Rate limits and sizes are server-side values, listed so the panel behaves well; they may change without notice.

## Role of this repository
- [x] Consumer: the panel's server (Next.js BFF) calls the backend; never the browser (ADR-001). BC "Staff (gestor) login", "Staff panel data routes".
- Provider contract of record: BC. No OpenAPI spec.

## Environments
- Base URL: `REPARA_API_BASE_URL`. Public URLs of local, staging and production, TLS and proxy: `UNKNOWN`. The backend listens on port 8090, no context path, no version prefix (BC "Environments").
- Backend variables the panel depends on (BC "Environments", "Staff (gestor) login"): `GESTOR_GOOGLE_CLIENT_ID` (empty = both staff login routes answer `503 LOGIN_GOOGLE_INDISPONIVEL`), `REPARA_PAINEL_CHAVES` (0 to 2 keys of 32+ characters; with the staff login on and no key, startup fails outside `local`/`dev`/`test`), `REPARA_GESTOR_ADMINS_INICIAIS`, `REPARA_GESTOR_AUDITORIA_CHAVE_IP`. Provisioning is pending (spec BK10/Q18).

## Authentication (BC "Staff (gestor) login", "Database outage during authentication")
- Staff Google login with an allowlist; roles `SERVIDOR_PUBLICO` and `ADMINISTRADOR` (an administrator holds both). No password. A staff token on a citizen route, or a device token on a staff route, is `403`; no token is `401`.
- Token: opaque `accessToken`, `Authorization: Bearer`. **No refresh.** Absolute expiry 8 h (`accessTokenExpiraEm`), idle expiry 30 min, at most 5 live sessions per staff member (a new one revokes the oldest). A role change or deactivation invalidates the token. Every failure is the same `401 NAO_AUTENTICADO`.
- Database down during bearer validation: `503 SERVICO_INDISPONIVEL` without `Retry-After`. Not an auth failure: never log out or re-login on it.
- Every authenticated request renews the idle time. **Panel:** never poll (counters included).

| Route | Auth | Request | Success | Errors | Limit |
|---|---|---|---|---|---|
| `POST /gestor/sessao/nonce` | public | no body, `Content-Length: 0` | `200 {nonce, vinculo, expiraEm}`, `no-store`; `vinculo` is 43 base64url characters, a secret of the panel server | `413`, `429`, `503 LOGIN_GOOGLE_INDISPONIVEL` | 20/min per IP |
| `POST /gestor/sessao` | public | JSON `{idToken (max 4096), vinculo (exactly 43)}`, body max 8192 | `200 {accessToken, accessTokenExpiraEm, gestor: {nome, papel}}`, `no-store` | `400 VALIDACAO_FALHOU`/`CORPO_ILEGIVEL`, `401 TOKEN_GOOGLE_INVALIDO` (also a reused token or nonce), `403 GESTOR_NAO_AUTORIZADO` (every cause identical), `413`, `415`, `429`, `503 LOGIN_GOOGLE_INDISPONIVEL`, `503 SERVICO_INDISPONIVEL` | 10/min per IP; lockout after 20 failures in 1 h |
| `GET /gestor/me` | `SERVIDOR_PUBLICO` | — | `200 {nome, papel}` | `401`, `403`, `429`, `503` | 120/min per session |
| `POST /gestor/sessao/encerrar` | `SERVIDOR_PUBLICO` | no body | `204` | `401` (already revoked) | none |

**Panel client IP** (BC "Client IP of the panel"): only on `/gestor/**`, exactly one `X-Repara-Painel-Chave` (the secret) plus one IP literal in `X-Repara-Cliente-Ip` makes the limits use that IP. Valid key with a bad or absent IP uses a shared bucket; wrong or missing key ignores both headers (peer address). **Panel:** `src/server/api/client.ts` sends both or neither; adapter `autenticacao-http.ts` passes the IP on the two login routes.

### Staff administration (`ADMINISTRADOR`; BC "Administration")
One shared limit of 60/min per session. Answers with data are `no-store`.
- `GET /gestor/admin/servidores` → `200 {itens: [{id, nome, email, papel, ativo, vinculado, eu, criadoEm, ultimoLoginEm?}]}`, newest first, no pagination.
- `POST /gestor/admin/servidores` JSON `{email, papel}`: e-mail ASCII, max 160; `papel` exactly `SERVIDOR_PUBLICO` or `ADMINISTRADOR`. `201` new row, `200` reactivated deactivated row (its sessions revoked, Google link cleared). `409 CONFLITO` already active. Also `400`, `401`, `403`, `415`, `429`, `503`.
- `POST /gestor/admin/servidores/{id}/desativar`, no body → `204` (also if already deactivated). `409 CONFLITO` own row or last active administrator; `404`; non-numeric id `400 PARAMETRO_INVALIDO`.
- **Panel:** implemented in `src/server/painel/administracao-http.ts`. Staff e-mails are personal data: never log them.

## Conventions (BC "Conventions", "Staff panel data routes")
- JSON, camelCase. Instants ISO-8601 UTC `Z` (millisecond precision on demanda and occurrence instants; `unioes[].em` may be finer).
- Ids, `versao`, `rodada`, `categoriaId` are JSON **numbers**.
- Optional fields are **omitted** when null (never `null`), as listed per route.
- Every successful data response is `Cache-Control: no-store` (photo: `private, no-store`).
- Only `GET` and `POST` as listed; `HEAD`, `OPTIONS` and anything else are denied.
- No correlation header, no idempotency key on any mutation.
- No answer carries citizen name, e-mail, account or device id, coordinates, storage key or embedding. `descricao` and `motivo` are free text and may hold personal data: render as text only. Tracking codes appear only in the two review reads.
- Tolerate unknown enum values defensively (BC "Enums").

### Error envelope and codes (BC "Error envelope", "`internalCode` catalogue")
`{statusCode, message, internalCode, description, response?}`; empty fields omitted. Switch on `internalCode`, never on text. `response` is a list `[{campo, mensagem}]`, present on `VALIDACAO_FALHOU` and on **one** `CONFLITO`: a protocol already used by another demanda (`campo` = `numeroProtocolo`). Rejected values are never echoed.

| `internalCode` | Status | Panel data meaning |
|---|---|---|
| `VALIDACAO_FALHOU` | 400 | field rule; first violation only, in `response` |
| `CORPO_ILEGIVEL` | 400 | empty or malformed body, non-object, non-integer number field |
| `PARAMETRO_INVALIDO` | 400 | non-numeric or overflowing query parameter |
| `NAO_AUTENTICADO` | 401 | session invalid or expired |
| `ACESSO_NEGADO` | 403 | missing authority (union routes need `ADMINISTRADOR`) |
| `RECURSO_NAO_ENCONTRADO` | 404 | unknown, merged or not visible resource |
| `CONFLITO` | 409 | stale `versao`/`rodada`, moved occurrence, merged demanda on split/category, already decided, duplicate protocol (with `response`), integrity violation |
| `PROTOCOLO_DEFINIDO` | 409 | demanda already has a different protocol |
| `DEMANDA_ENCERRADA` | 409 | demanda `RESOLVIDA`/`REJEITADA` (review `ASSOCIAR`, split, category, union) |
| `OCORRENCIA_UNICA` | 409 | split of the only occurrence |
| `TRANSICAO_INVALIDA` | 422 | status change not allowed (same status included) |
| `CORPO_MUITO_GRANDE` | 413 | POST body over the cap or without `Content-Length` |
| `TIPO_MIDIA_NAO_SUPORTADO` | 415 | content type not `application/json` |
| `LIMITE_EXCEDIDO` | 429 | with `Retry-After` seconds, `no-store` |
| `ERRO_INTERNO` | 500 | unexpected failure; also a visible photo that cannot be served |
| `SERVICO_INDISPONIVEL` | 503 | no `Retry-After`: database down in bearer validation, or lock timeout in a mutation. `Retry-After: 5`: no free photo slot |

Common to every data route: `401`, `403`, `429`, `500`, `503`.

### Limits (BC "Rate limits"; per staff session; in memory of one instance)
| Routes | Limit |
|---|---|
| each JSON read (counters, categories, queue, detail, occurrences, review list, review detail, union candidates) | 60/min, own counter per route |
| `por-codigo` | 30/min |
| photo | 300/min, plus a global cap of 8 in flight |
| the five mutations together | 20/min, **one shared bucket** |
| union, additionally | 10/min |

POST bodies of data routes: `application/json`, declared `Content-Length`, max **4096** bytes (BC "Panel `POST` body filter"). Send non-ASCII text as raw UTF-8.

### Client obligations
1. **Never log (nor persist outside the request) the tracking code, the protocol number or the reopening reason**; also `q`, `descricao`, staff names, e-mails, tokens, photo bytes. Log route templates only (`rotaLog`). The code is a read capability: never put it in a URL or browser storage; `codigoRastreio` of the review reads must not be logged or stored (decision A-7). `q` travels in URLs: keep it out of access logs.
2. **Buffer the whole photo** in the panel server before answering: the backend holds one of 8 global slots until its response is written.
3. **Mutation preconditions:** send the `demandaId` the user was looking at plus that demanda's `versao` on split and category (A-9); `versao` and `versaoOrigem` on union; `versao` on status; `rodada` on review decision.
4. **A `400` on `demandaId`** for a demanda taken from the review detail means "reload the review" (A-10).
5. `versao`, `versaoOrigem`, `rodada`, `demandaId`, `categoriaId`, `origemId` are **JSON integers**: a string or fraction is `400 CORPO_ILEGIVEL`.
6. No automatic retry of a mutation. After a timeout or lost response, read the state first. On `429` wait `Retry-After`.
7. Fixed origin and route, `redirect: "error"`, no forwarded browser headers (`src/server/painel/README.md`, requirements 2 to 5).
8. Ask for explicit confirmation before a union: no route undoes it.

## Verified endpoints used by the panel (all `RT`)

Shapes:
- `Categoria` = `{id, codigo, nome}`.
- `DemandaResumo` = `{id, categoria, status, relatos, criadoEm, atualizadoEm, encerradoEm?, numeroProtocolo?}`. Status: `ABERTA`, `EM_ANDAMENTO`, `RESOLVIDA`, `REJEITADA`. No address, neighbourhood or coordinates.
- `DemandaDetalhe` = `DemandaResumo` + `{versao, raioAgrupamentoMetros, totalOcorrencias, transicoesPermitidas[], historico[], unioes[]}`.
  - `historico[]` (oldest first) = `{status, statusAnterior?, em, gestorNome?, motivo?}`. `gestorNome` absent for system changes; `motivo` only on reopenings.
  - `unioes[]` = `{demandaId, numeroProtocolo?, em, gestorNome}`: **direct** absorptions only (A-13); `[]` when none.
  - `transicoesPermitidas`: `ABERTA` → `EM_ANDAMENTO, RESOLVIDA, REJEITADA`; `EM_ANDAMENTO` → `RESOLVIDA, REJEITADA`; **closed** (`RESOLVIDA`, `REJEITADA`) → `ABERTA, EM_ANDAMENTO` (reopening). Never empty.
- `versao`: integer from 0; raised only by manual panel changes.
- **Merged demandas** (BC "Merged demandas") are excluded from counters, queue, lookup, candidates; their detail and occurrences are `404`; status change and union on them are `404`; split and category are `409 CONFLITO` (A-11); review `ASSOCIAR` is `400` on `demandaId`. Their protocol stays taken (A-12, pending the owner).

Path ids must match `[1-9][0-9]{0,18}`: else `400 VALIDACAO_FALHOU`, `campo` `id` (also on the review routes, whose path parameter is the occurrence id).

### Reads
| Route | Request | Success `200` | Specific errors and notes (BC section of the same name) |
|---|---|---|---|
| `GET /gestor/contadores` | — | `{demandasNaoEncerradas, revisoes}` | do not poll |
| `GET /gestor/categorias` | — | `[Categoria]`, by name then id | citizen `/categorias` rejects a staff token |
| `GET /gestor/demandas` | queue query below | `{itens: [DemandaResumo], total, totaisPorAba: {abertas, encerradas}}` | `400` |
| `POST /gestor/demandas/por-codigo` | `{codigo}`, not blank, max 64 | `{id}` | one identical `404` for unknown, malformed, no demanda yet, merged |
| `GET /gestor/demandas/{id}` | — | `DemandaDetalhe` | `404` unknown or merged |
| `GET /gestor/demandas/{id}/ocorrencias` | `pagina` ≥ 1 (default 1), `tamanho` 1..100 (default 10) | `{itens, total}`, newest first | `400`, `404` |
| `GET /gestor/revisoes` | `pagina` (default 1), `tamanho` 1..100 (default 50); offset max 10 000 | `{itens: [{ocorrenciaId, codigoRastreio, categoria, criadoEm, candidatas}], total}`, oldest first | `candidatas` is a **count** (may be 0) (A-7); no filters |
| `GET /gestor/revisoes/{ocorrenciaId}` | — | review detail below | `404` unknown or not `EM_REVISAO` |
| `GET /gestor/demandas/{id}/candidatas-uniao` (`ADMINISTRADOR`) | `q?` (queue rule) | `[{demanda: DemandaResumo + versao, distanciaMetros}]`, max 20, nearest first | same category, open, not merged; no distance limit; a closed `{id}` still lists; `400` (`id`, `q`), `404` |

**Queue query.** `aba` required (`abertas` | `encerradas`); `status?` must belong to the tab (empty invalid); `categoriaId?` ≥ 1; `pagina` default 1 and `(pagina-1)*tamanho` ≤ 10 000; `tamanho` 1..100 default 50. `q?`: blank = off; NFC and stripped, 1..100 **code points**; refused: control, format (zero-width, bidirectional), line separators, private-use, unassigned, unpaired surrogate, more than 3 combining marks in a row. `q` is "contains", case-insensitive, on the **protocol**; digits only (max 18) also match the demanda id. No address, neighbourhood or tracking code search. Not NFKC-normalized (unlike stored protocols). Order: open `relatos DESC, criadoEm ASC, id ASC`; closed `encerradoEm DESC, id DESC`. `totaisPorAba` applies `categoriaId` and `q`, not `status`.

**Occurrence item:** `{id, criadoEm, descricao, precisaoGps?, distanciaMetros, identificada, origem?, revisadaPor?, imagens: [{id}]}`. `origem`: `AUTOMATICA` | `REVISAO` | `MANUAL`. `revisadaPor` (staff name) only on a review link.

**Review detail:** `{ocorrencia: {id, codigoRastreio, categoria, criadoEm, descricao, precisaoGps?, identificada, imagens}, rodada, candidatas: [{demanda: DemandaResumo + versao, scoreLocalizacao, scoreImagem?, scoreDescricao?, scoreFinal, distanciaMetros, raioMetros, imagens (max 6, newest first)}]}`. Candidates: current round only, current category of the occurrence (A-10), not merged, closed ones included, `scoreFinal` descending, **no cap**. The occurrence has no `distanciaMetros`, `origem` or `revisadaPor`.

### `GET /gestor/imagens/{id}` (BC "`GET /gestor/imagens/{id}`")
- `200`: raw bytes; `Content-Type` `image/jpeg` or `image/png`, `Content-Length`, `Cache-Control: private, no-store`, `nosniff`, `Content-Disposition: inline`. Never a redirect or URL. No `ETag`, `Range` or `HEAD`.
- Visible only for an occurrence in `ASSOCIADA`/`NOVA_DEMANDA` of a non-merged demanda, or in `EM_REVISAO`. `404` otherwise (JSON envelope).
- `400` bad id; `500` for a visible photo that cannot be served (type, size over **16 MiB**, storage failure; storage timeout defaults to 30 s per call). A stored photo above 16 MiB always answers `500` (known limitation).
- `429`: 300/min. **`503 SERVICO_INDISPONIVEL` with `Retry-After: 5`**: no free slot (8 in flight server-wide, waits up to 2 s); consumes no quota. A page with many thumbnails must expect it and retry.

### Mutations (all `POST`; bucket of 20/min)
`409` bodies carry no `response` except the duplicate protocol. All may answer `503` without `Retry-After` (lock not obtained within 5 s; nothing written; a busy category can cause it, A-6).

| Route | Body | Success | Specific errors |
|---|---|---|---|
| `/gestor/demandas/{id}/situacao` | `{status, versao, numeroProtocolo?, motivo?}` | `200 DemandaDetalhe` | `404`; `409 CONFLITO` (stale `versao`, or duplicate protocol with `response`); `409 PROTOCOLO_DEFINIDO`; `422 TRANSICAO_INVALIDA`; `400` on `status`, `versao`, `numeroProtocolo`, `motivo` |
| `/gestor/revisoes/{ocorrenciaId}` | `{decisao, demandaId?, rodada}` | `ASSOCIAR`, `NOVA_DEMANDA`: `200 {demandaId}`; `REPROCESSAR`: **`202`, empty body** | `404` unknown occurrence; `409 CONFLITO` (not `EM_REVISAO`, already decided, other round, category changed); `409 DEMANDA_ENCERRADA`; `400` on `decisao`, `demandaId`, `rodada` |
| `/gestor/ocorrencias/{id}/separar` | `{demandaId, versao}` | **`201`** `{demandaNovaId}` | `404` unknown or without demanda; `409 CONFLITO` (not in `demandaId`, merged, stale); `409 DEMANDA_ENCERRADA`; `409 OCORRENCIA_UNICA`; `400` |
| `/gestor/ocorrencias/{id}/categoria` | `{demandaId, categoriaId, versao}` | `200 {demandaId, reavaliacao: false}` or `200 {reavaliacao: true}` (`demandaId` omitted) | `404`; `409 CONFLITO`; `409 DEMANDA_ENCERRADA`; `400` on `categoriaId` (unknown or unchanged) or other field |
| `/gestor/demandas/{id}/unir` (`ADMINISTRADOR`) | `{origemId, versao, versaoOrigem}`; `{id}` survives | `200 DemandaDetalhe` of the survivor | `404` either unknown or merged; `409 CONFLITO` (stale); `409 DEMANDA_ENCERRADA` (checked before versions); `400` on `origemId` (itself, other category) or other field |

**Status rules** (BC "change the status"):
- `motivo`: **required** when reopening (leaving a closed status), forbidden otherwise (`400` `motivo`). NFC, stripped, 1..500 code points, **one line** (no `\n`, `\t`, control or format characters).
- Protocol: required to enter `EM_ANDAMENTO` when the demanda has none; accepted on any transition while it has none; immutable afterwards (omit it, or send the same value ignoring case; different = `PROTOCOLO_DEFINIDO`). Stored canonically (NFKC, any space becomes one ordinary space, collapsed, trimmed; invisible fillers, line breaks, tabs, format characters refused), 1..50 code points after that; the returned value may differ from the typed one. Unique across demandas ignoring case, merged ones included (A-3, A-4, A-5, A-12).

**Review rules:** `decisao` is exactly `ASSOCIAR`, `NOVA_DEMANDA` or `REPROCESSAR`; there is no `NAO_ASSOCIAR`. `demandaId` required for `ASSOCIAR` (a listed candidate), **absent** otherwise (A-8). `rodada` 1..32767, from the detail. `REPROCESSAR` sends the occurrence back to matching; it leaves the queue and its photos are `404` while processing; it may return in a new round. No progress route.

**Split and category effects:** the old demanda's new `versao` is not returned (re-read). With `reavaliacao: true` the occurrence leaves the demanda, keeps no demanda while it is matched again, and the old demanda keeps its category. No route maps an occurrence id to its demanda, so after a lost response read the old demanda's occurrences. A repeated split is `409`; a repeated category change is `409` or `404`.

**Union effects:** all occurrences move to the survivor (`origem` `MANUAL`, no `revisadaPor`); the survivor does not inherit the protocol; repeating is `404`; **irreversible**. The citizen of the absorbed demanda then sees the survivor's status and protocol (possibly a regression or no protocol).

## Domain port vs contract (work list for WD1 to WD7)
Panel sources: `src/server/painel/portas.ts`, `dominio.ts`, `fotos.ts`, `src/server/api/*`, `src/features/**`. `src/server/painel/README.md` requirements 10 to 15 are older than BC where they differ (it says the codes and `versao` fields are unknown or absent).

| Port method | Route | Mismatches to resolve | Task |
|---|---|---|---|
| `iniciar`, `entrar`, `gestorAtual`, `encerrar` | the four session routes | None found. Adapter exists, not plugged in `criarPainel` | WD7 |
| `administracaoPara`: `listar`, `autorizar`, `desativar` | administration routes | None found (adapter caps the list at 1000 items). Not plugged in | WD7 |
| `suportaBairro` | none | `false` in HTTP mode; never send `bairro`; no `endereco`/`bairro` data. Search label "Código, protocolo ou endereço" (`BuscaDemanda.tsx`) and the union dialog's address search are false | WD1, WD6 |
| `contadores` | `GET /gestor/contadores` | Shape matches. No polling | WD1 |
| `categorias` | `GET /gestor/categorias` | Shape matches. 60/min; read on each queue and detail render | WD1 |
| `fila` | `GET /gestor/demandas` | `q` matches protocol or id only (not address). `features/demandas/parametros.ts` strips only C0/DEL and cuts at 100 UTF-16 units: other refused characters give `400 q`. `pagina` accepted up to 999999 and `Paginacao` can pass offset 10 000 (`400`; last valid page at 50 is 201). Extra `atualizadoEm` | WD1 |
| `demandaPorCodigo` | `POST .../por-codigo` | Shape matches. Code only in the body; 30/min | WD1 |
| `demanda` | `GET /gestor/demandas/{id}` | `versao` number → domain string (and a validated integer back: done for the status change, `situacao-http.ts`). **Resolved (WD3):** the domain says a closed demanda lists reopening targets (`dominio.ts`, `DemandaDetalhe.transicoesPermitidas`); `historico.statusAnterior` and `motivo` are in the domain and read by `leitura-http.ts` (`lerEvento`; `motivo` capped at 1000 UTF-16 units); the history panel shows `motivo` as text (`ColunaLateral.tsx`, `HistoricoSituacao`), not `statusAnterior`. Open: `unioes`, `atualizadoEm` not in the domain | WD1, WD6 |
| `ocorrencias` | `GET .../ocorrencias` | `imagens[].id` number → string. `origem` optional on the wire, required in the domain. `tamanho` max 100 covers requirement 9. `client.ts` rejects bodies over 1 MiB: 100 items with heavily escaped descriptions could exceed it (inference, not measured) | WD1 |
| `foto` | `GET /gestor/imagens/{id}` | `client.ts` cannot be used (JSON, 1 MiB): own fetch with abort and streaming 16 MiB cap, buffered. `ID_FOTO` is wider than `[1-9][0-9]{0,18}`. **503 + `Retry-After: 5`**: `fotos.ts` turns it into `502` without the header, `PainelFailure.servicoIndisponivel` has no wait time, and `FotoGrade` marks the photo broken for good. Panel limit 10 s (`LIMITE_MS_FOTO`) vs up to 2 s slot wait plus 30 s storage. Up to 500 thumbnails per detail page vs 300/min | WD2 |
| `alterarSituacao` | `POST .../situacao` | **Resolved (WD3), `RT`:** adapter `situacao-http.ts` (`criarSituacaoHttp`): JSON `{status, versao, numeroProtocolo?, motivo?}`, `versao` back as an integer, one request (30 s client timeout, no retry), `200` read as the detail of the same id. The port carries `motivo`; a closed demanda with transitions can be reopened; on its fresh read the action (`situacao/actions.ts`) requires `motivo` on reopening and drops it otherwise, never sends a protocol when one is defined (read-only on screen), requires one for `EM_ANDAMENTO` when none and accepts it optionally for other targets. Duplicate protocol is a field error without refresh; `PROTOCOLO_DEFINIDO` and `TRANSICAO_INVALIDA` have own messages and refresh. Raw input bounds before normalization (`situacao/validacao.ts`, UTF-16 units): protocol 300 (sent trimmed, as typed), `motivo` 4000 (sent NFC, trimmed); then 1..50 and 1..500 code points with the backend's refused characters (`trim()` also strips non-breaking spaces, stricter than BC for `motivo`). The demo applies the status rules (`painel-demo.ts`). **Open:** adapter not plugged into `criarPainel`; after `tempoEsgotado`, `semConexao` or `respostaInvalida` from the mutation the action does not re-read or revalidate the page (client obligation 6; it shows the generic failure message, and a resubmit is checked against a fresh `versao`) | WD7 |
| `revisoes` | `GET /gestor/revisoes` | Port returns the whole list of full items; backend is paginated and gives `candidatas` as a count. New item type, `total`; `DetalheRevisao` index and previous/next depend on the full list. Do not fetch every detail (60/min). Offset max 10 000 | WD4 |
| `revisao` | `GET /gestor/revisoes/{ocorrenciaId}` | Occurrence lacks `distanciaMetros`, `origem` (required by `OcorrenciaEmRevisao`), `endereco`; add `rodada`; candidate `versao`; ids → string; images max 6 (UI shows 2 and "Mais N", at most 4, not the real total); uncapped candidates vs 1 MiB body cap | WD4 |
| `decidirRevisao` | `POST /gestor/revisoes/{ocorrenciaId}` | `NAO_ASSOCIAR` → `NOVA_DEMANDA`; add `REPROCESSAR` and `rodada`; omit `demandaId` unless `ASSOCIAR`. Result `demandaId` is absent on `202` (a `ler` parser would reject the empty body). `DEMANDA_ENCERRADA` is treated as a plain `conflito` ("already decided"; `causa: "demandaEncerrada"` is not read yet): map to `requisicaoInvalida(["demandaId"])` and keep the closed-candidate message. A backend `400 demandaId` does not revalidate the screen today: must reload | WD4 |
| `separar` | `POST .../separar` | Port lacks `demandaId` and `versao`. Success is `201`. Tell apart `OCORRENCIA_UNICA` and `DEMANDA_ENCERRADA` (mapped to `conflito` causes; the screen still treats both as a plain conflict). The ownership scan (`pertenceADemanda`, up to 40 reads vs 60/min) is covered by the backend `409` | WD5 |
| `corrigirCategoria` | `POST .../categoria` | Port lacks `demandaId`, `versao`; returns `void` but the answer says `reavaliacao` (the success message and revalidation must reflect it). `DEMANDA_ENCERRADA` is still treated as a plain `conflito` (cause not read). Same scan as above | WD5 |
| `candidatasUniao` | `GET .../candidatas-uniao` | `ADMINISTRADOR` only: UI offers "Unir" to every role. Domain `CandidataUniao` lacks `versao`. `q` is protocol or id; `lerBusca` refuses less than the backend. Backend field `q` must map to the panel's `busca` | WD6 |
| `unir` | `POST .../unir` | Add `versaoOrigem` to `UnirDemandas`, form and dialog. `200` returns the survivor detail (port returns `void`). `ADMINISTRADOR` check in the action. `DEMANDA_ENCERRADA` is still treated as a plain `conflito` (cause not read), and the code does not say which side. Confirmation must state irreversibility and the protocol effects; the action's pre-check costs extra reads | WD6 |

Cross-cutting: `PainelFailure` tells these apart since WD3 (`falhas.ts`, `erros.ts` `mapearErro`): `conflito` with optional `causa` `protocoloEmUso` (`CONFLITO` whose `response` names `numeroProtocolo`), `protocoloDefinido`, `demandaEncerrada` or `ocorrenciaUnica`; `requisicaoInvalida` with `causa: "transicaoInvalida"`. The status change consumes `protocoloEmUso`, `protocoloDefinido` and `transicaoInvalida`; `demandaEncerrada` and `ocorrenciaUnica` are mapped but consumed by no screen until WD4 to WD6. New routes need `rotaLog` templates; panel id parsing stops at 15 digits (`features/demanda/parametros.ts`), narrower than the backend and harmless for numbers; `api` mode still throws `AdaptadorIndisponivelError` (WD7).

## Not available (do not call)
Address or neighbourhood, geocoding (spec stage 9); "people follow" counter; undo of a union or split; moving a chosen occurrence into a chosen demanda outside a review; category correction of an occurrence without a demanda; changing or clearing a protocol; any other `/gestor/**` path (`denyAll`). BC "Routes at a glance".

## Open questions
- Base URLs, TLS, proxy: `UNKNOWN` (BC "Open questions").
- Pending with the owner (spec "Modo autônomo", BC "Open questions"): A-12 (merged protocol stays taken); union has no reversal record; citizen status/protocol regression after a union; chained unions hide the first protocol.
- Definition of independent reports: `relatos` is the occurrence count (spec B10 open).
- Provisioning of the panel's Google OAuth client and backend variables (BK10, Q18); Workspace restriction or 2FA (Q19).
- How often stored photos exceed 16 MiB: `UNKNOWN`.
- Everything `RT`: first real runs may diverge; fix BC first, then this file.

## Change process
1. The backend updates BC in the same change as the code.
2. The `contract-auditor` syncs this file, citing BC sections and keeping `RT` until someone runs it.
3. Adapters behind `src/server/painel/portas.ts` follow this file, with fake-`fetch` tests asserting method, URL, headers, body, `redirect: "error"` and error mapping.
