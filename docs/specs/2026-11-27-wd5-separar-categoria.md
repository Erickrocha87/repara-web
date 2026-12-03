---
status: done
level: M
task: WD5 (cross-repo spec `../repara/docs/specs/2026-11-24-backend-rotas-de-dados-do-painel.md`; roadmap `docs/specs/2026-11-26-plano-pendencias-painel.md`)
approved-by: auto (owner standing instruction of 2026-11-27: take the recommended option and report it)
---

# WD5: split an occurrence and correct its category follow the backend contract

## Summary
Bring "Separar em nova demanda" and "Corrigir categoria" in line with `POST /gestor/ocorrencias/{id}/separar` and `POST /gestor/ocorrencias/{id}/categoria` (`docs/API_CONTRACT.md` "Mutations", "Split and category effects", client obligations 3 and 6, rows `separar` and `corrigirCategoria`; BC sections of the same routes; decisions A-9 and A-11 of the cross-repo spec, whose "Modo autônomo" overrides AC-23/AC-24). The port carries `demandaId` and `versao` (A-9). `OCORRENCIA_UNICA`, `DEMANDA_ENCERRADA` and the plain `409` (stale `versao`, occurrence no longer in the demanda, demanda merged: A-9, A-11) are told apart. Category correction returns `reavaliacao`, and the screen copy follows it. The panel's own ownership scan (`pertenceADemanda`, up to 40 reads against a 60/min limit) is removed, because the backend `409` now covers it (contract row `separar`). **WD5 includes the HTTP adapter** (`ocorrencia-http.ts`, fake-`fetch` tests), as WD1 to WD4 did and as requirement 14 asks. `criarPainel` is untouched, so `api` mode stays unplugged (WD7). Demo mode enforces the same rules.

## Complexity
- Logic 1: mapping, validation and UI states. Concurrency is the backend's; the panel only passes `versao` through.
- Blast 1: shared domain, port and demo.
- Novelty 0: follows the WD3/WD4 adapter pattern.
- Sensitivity 1: input validation and error handling. No free text, protocol or tracking code is sent.
- Ambiguity 1: demo matching and copy are resolved as assumptions.
- Verification 1: component, action and fake-fetch tests.

Total 5 → **M**. Triage confirmed.

## Acceptance criteria
- **AC-1 Domain and port** (`dominio.ts`, `portas.ts`):
  - `SepararOcorrencia = {ocorrenciaId, demandaId, versao: string}` and `CorrigirCategoria = SepararOcorrencia & {categoriaId}`.
  - `separar(pedido)` → `{demandaNovaId}`.
  - `corrigirCategoria(pedido)` → `ResultadoCategoria = {reavaliacao: false, demandaId} | {reavaliacao: true}`.
  - Port comments cite the contract and no longer say "no versao, no demanda id".
- **AC-2 Demo** (`painel-demo.ts`): same order of refusals as BC. Nothing is written on any refusal.
  - `separar`, in order:
    1. unknown occurrence or one without a demanda → `naoEncontrado`;
    2. occurrence not in `demandaId` (unknown `demandaId` included) → `conflito`;
    3. demanda merged (`fora`) → `conflito`;
    4. stale `versao` → `conflito`;
    5. closed → `conflito` with `causa: "demandaEncerrada"`;
    6. only occurrence → `conflito` with `causa: "ocorrenciaUnica"`;
    7. success: new open demanda, occurrence `MANUAL`, old `versao` + 1.
  - `corrigirCategoria`, in order:
    1. `naoEncontrado` as above;
    2. not in `demandaId` → `conflito`;
    3. unknown category → `requisicaoInvalida(["categoriaId"])`;
    4. merged → `conflito`;
    5. stale `versao` → `conflito`;
    6. same as the current category → `requisicaoInvalida(["categoriaId"])`;
    7. closed → `causa: "demandaEncerrada"`.
  - Category success, only occurrence: the demanda's and the occurrence's category change, `versao` + 1, result `{reavaliacao: false, demandaId}`, and the demanda is no longer emptied (resolves report decision 21).
  - Category success, other occurrences remain: the occurrence leaves with the new category, old `versao` + 1, result `{reavaliacao: true}`. The demo then re-links it at once (`DEMO ASSUMPTION`, S-3) without raising any other demanda's `versao`.
- **AC-3 Adapter, split**: `criarOcorrenciaHttp(cliente, token).separar` sends `POST /gestor/ocorrencias/{ocorrenciaId}/separar` with `rotaLog` `/gestor/ocorrencias/:id/separar`.
  - The body is built field by field: `{demandaId, versao}`, both JSON integers (`versao` parsed with `lerVersao`).
  - A bad `ocorrenciaId` → `requisicaoInvalida(["id"])`, a bad `demandaId` → `["demandaId"]`, a bad `versao` → `["versao"]`, each without a request.
  - Success: any 2xx (the contract says `201`) with `{demandaNovaId}`. The id must be valid and differ from `demandaId`, else `respostaInvalida`.
- **AC-4 Adapter, category**: `POST /gestor/ocorrencias/{ocorrenciaId}/categoria` with `rotaLog` `/gestor/ocorrencias/:id/categoria`.
  - The body is `{demandaId, categoriaId, versao}`, all JSON integers.
  - `categoriaId` must be an integer from 1 to 2147483647, else `requisicaoInvalida(["categoriaId"])` without a request. The other ids are checked as in AC-3.
  - `200` with `reavaliacao` boolean (required). `false` requires `demandaId` equal to the sent one. With `true`, a present `demandaId` is ignored. Anything else → `respostaInvalida`.
- **AC-5 Adapter, both**: failures pass through `mapearErro` unchanged (`DEMANDA_ENCERRADA` and `OCORRENCIA_UNICA` stay `conflito` with their `causa`, with no WD4-style reshaping). One request per call, never retried. Log events carry only the route template, status and code: no ids, no body.
- **AC-6 Action** (`features/demanda/ocorrencia/actions.ts`): order DAL → input → fresh `demanda(demandaId)` → checks → port with `{ocorrenciaId, demandaId, versao}` from the form (category: plus `categoriaId`). The fresh category list check stays. The ownership scan (`pertenceADemanda`, `conferirPosse`, `MSG_BUSCA_INCOMPLETA`, reason `incompleta`) is removed. Outcomes ("refresh" = the existing `revalidarDemanda`):

  | Condition | Message (pt-BR, app-owned) | Refresh |
  |---|---|---|
  | fresh read `404` | `MSG_NAO_ENCONTRADA` | yes |
  | fresh `versao` ≠ form, or port plain `conflito` | `MSG_CONFLITO` + the conflict complement | yes |
  | fresh closed, or port `causa: "demandaEncerrada"` | `MSG_ENCERRADA` | yes |
  | split: fresh `totalOcorrencias` < 2, or port `causa: "ocorrenciaUnica"` | `MSG_UNICA` | yes |
  | port `naoEncontrado` | `MSG_OCORRENCIA_AUSENTE` | yes |
  | category not in the fresh list, or port `requisicaoInvalida` naming `categoriaId` | field `MSG_CATEGORIA_INVALIDA` | port case only |
  | category equal to the fresh current one | field `MSG_CATEGORIA_ATUAL` | no |
  | `naoAutenticado` | redirect to `/entrar?expirou=1` | — |
  | any other failure (including `503`, `429`, other `requisicaoInvalida`) | `mensagemDaFalha` | no |
  | split success | `mensagemDeSeparar(id)` with the link, as today | old and new |
  | category success | `mensagemDeCategoria(nome, reavaliacao)`, chosen by the **port's** `reavaliacao`, never by the screen's `unica` | yes |
- **AC-7 Copy** (`estado.ts`, `AcoesOcorrencia.tsx`):
  - `reavaliacao: false` → "Categoria corrigida para {nome}. A demanda inteira passou para essa categoria."
  - `reavaliacao: true` → "Categoria corrigida para {nome}. A ocorrência saiu desta demanda e passa de novo pelo agrupamento automático."
  - Preview (`textoDeCategoria(nome, unica)`), with `unica` → "Com a categoria {nome}, a demanda inteira passa para {nome}."
  - Preview without `unica` → "Com a categoria {nome}, esta ocorrência sai desta demanda e passa de novo pelo agrupamento automático com demandas de {nome}."
  - `PainelCategoria` receives `unica`. The split dialog text is unchanged (BC confirms it).
- **AC-8 Privacy**: nothing new is logged. Only the template `rotaLog` is logged. No `descricao` or other occurrence data reaches the adapter.
- **AC-9 Tests and gates**:
  - Adapter: method, URL, headers, exact body, `redirect: "error"`, the 201 body, the foreign or equal `demandaNovaId`, each `reavaliacao` shape, the `demandaId` mismatch, every mapped code, no request on bad input, log events.
  - Demo: every AC-2 step and that nothing is written on a refusal.
  - Action: every AC-6 row; the port receives `demandaId`/`versao`; no `ocorrencias` read happens.
  - Component: both previews and both success messages.
  - Gates: lint, typecheck and test PASS.

## Design
- `ocorrencia-http.ts` follows `situacao-http.ts` (type `OcorrenciaDoPainel = Pick<PainelRepositorio, "separar" | "corrigirCategoria">`). It reuses `ehId` from `leitura-http.ts` and exports `lerVersao` from `situacao-http.ts`, with no behaviour change. `leitura-http.ts` itself is not edited, to avoid touching WD4's uncommitted file. Bodies are far below 4096 bytes. Split success uses `ler(json)`; the status is not checked (S-2).
- Action: `conferirDemanda` keeps the version → closed → only-occurrence order. `estadoDeFalha` switches on `falha.causa` for `conflito`. `precisaAtualizar` adds the two causes and the port's `categoriaId` refusal. The `Motivo` union loses `incompleta`. `ausente` stays, for the port's `naoEncontrado`.
- Unknown outcome after a lost answer: the screen neither refreshes nor resends (AC-6). A retry is safe: if the change was applied, the next attempt re-reads the demanda, gets the conflict and only then refreshes. In the backend a repeated split is `409` and a repeated category change is `409` (when `false`) or `404`/`409` (when `true`), so nothing is applied twice. Refreshing right after an unknown outcome is pending (WD7, as in WD4).

## Tasks
| ID | Title | Files | ACs | Level / model | Depends | Done when |
|---|---|---|---|---|---|---|
| T1 | Port with `demandaId`/`versao`, demo rules, action outcomes | `dominio.ts`, `portas.ts`, `src/server/demo/painel-demo.ts` (+test; fixtures only if a rule test needs them), `features/demanda/ocorrencia/{actions,estado}.ts` (+tests) | AC-1, AC-2, AC-6, AC-7 (success messages), AC-9 | M / sonnet | WD4 committed | demo and action tests cover every row; scan tests removed with the code (S-5); lint, typecheck, test PASS |
| T2 | HTTP adapter | new `ocorrencia-http.ts` + `ocorrencia-http.test.ts`; `export` of `lerVersao` in `situacao-http.ts` | AC-3, AC-4, AC-5, AC-8, AC-9 | M / sonnet | T1 | fake-fetch tests cover AC-3 to AC-5; `criarPainel` untouched |
| T3 | Category preview copy | `estado.ts` (`textoDeCategoria`), `AcoesOcorrencia.tsx` (+test) | AC-7 (preview) | S / haiku | T1 | both previews tested by text; gates PASS |
| T4 | Adapter notes | `src/server/painel/README.md` (requirement 14 status, new "HTTP occurrence adapter (WD5)" section) | — | S / haiku | T2, T3 | text cites the contract and `ocorrencia-http.ts`; no code change |

T2 and T3 can run in parallel after T1 (disjoint files except `estado.ts`, which only T3 edits after T1). Review: `reviewer` and `security-reviewer` (sonnet, Sensitivity 1) after T3. After merge, the `contract-auditor` resolves the `separar`/`corrigirCategoria` rows in `docs/API_CONTRACT.md` and the decision 21/22 lines in `docs/PROJECT_CONTEXT.md` (not a task here).

## Test plan
Focused: `npm test -- src/server/painel src/server/demo src/features/demanda`. Then `bash .claude/harness/quality.sh --skip build`, and the build at the end. Not covered: the real backend (`RT`), a real browser, a screen reader, async re-matching.

## Assumptions (auto mode, no blocking questions)
- **S-1** The ownership scan is removed. The backend refuses a foreign occurrence with `409` (A-9). The scan cost up to 40 reads against the 60/min route limit. A stale screen now shows the conflict message instead of "não está mais nesta demanda", and both refresh.
- **S-2** Split success accepts any 2xx with a valid body. The contract says `201`, and nothing differs by status.
- **S-3** The demo has no matching. After a correction with `reavaliacao: true`, the occurrence joins the first open, non-merged demanda of the new category, or a new one. Origin is `AUTOMATICA` and no other `versao` is raised (BC: `versao` moves only on manual changes). The demo skips the round cap of 32767.
- **S-4** The fresh `demanda` and `categorias` reads stay (ADR-008). They give specific messages without spending the 20/min mutation bucket.
- **S-5** Tests that only exercised the removed scan are deleted with it. The reason is that the code no longer exists and the backend `409` replaces it. No other assertion is loosened.
- **S-6** WD5 starts after WD4 is committed. Both touch `dominio.ts`, `portas.ts` and the demo.
- **S-7** The copy for `reavaliacao: true` does not promise an outcome (association, new demanda or review). The BC says only that the matching runs again.

## Risks
- Shared files with WD4 (S-6): merge conflicts if both run at once.
- The demo now changes a single-occurrence demanda's category instead of emptying it. Existing demo and screen tests that asserted the old behaviour must be updated to the BC rule, not loosened.
- `RT`: the order of refusals and the response shapes come from BC and have not run against the backend.

## Progress
| Task | Model | Result | Escalations |
|---|---|---|---|
| T1 | sonnet | done (13 tests of the removed ownership scan deleted, S-5) | none |
| T2 | sonnet | done | none |
| T3 | haiku | done | none |
| T4 | haiku | done | none |
| Review fixes | sonnet | 1 Medium (false README claim) and 4 Low fixed; re-review clean | none |

**Deferred (Low)**
- One component test name says "and the card stays", which the harness cannot prove.
- README requirement 14 cites the panel contract for the new demanda's `versao` 0; the source is the backend contract. The demo starts new demandas at `versao` 1 (opaque to the app).
- No refresh right after an unknown outcome (WD7).
