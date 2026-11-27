---
status: done
level: M
task: WD3 (cross-repo spec `../repara/docs/specs/2026-11-24-backend-rotas-de-dados-do-painel.md`; roadmap `docs/specs/2026-11-26-plano-pendencias-painel.md`)
approved-by: owner (2026-11-26)
---

# WD3: status change ("Situação") follows the backend contract

## Summary
Bring "Alterar situação" in line with `POST /gestor/demandas/{id}/situacao` (`docs/API_CONTRACT.md` "Mutations", "Status rules"; BC "change the status"): the port carries `motivo`; a closed demanda can be reopened with a one-line reason; the protocol is read only once defined; `TRANSICAO_INVALIDA`, `PROTOCOLO_DEFINIDO` and the `409 CONFLITO` naming `numeroProtocolo` (A-3) are told apart from a stale `versao`. **WD3 includes the HTTP adapter of `alterarSituacao`** (`situacao-http.ts`, fake-`fetch` tests), because the cross-repo task cites README requirements 10 and 11 (adapter requirements) and WD1/WD2 set the pattern of one adapter per task. `api` mode stays unplugged: `criarPainel` is untouched (WD7). Demo mode enforces the same rules. Changes panel spec AC-20/AC-21 as the cross-repo WD3 row states.

## Complexity
Logic 1 (validation, error mapping, UI states) · Blast 1 (shared `falhas.ts`/`erros.ts`, domain, demo) · Novelty 1 (adapts the WD1 adapter pattern) · Sensitivity 1 (input validation; free-text reason and protocol must never be logged) · Ambiguity 1 (UX gaps resolved below as assumptions) · Verification 1 (component and fake-fetch tests). Total 6 → **M**. Triage confirmed.

## Acceptance criteria
- **AC-1** `AlterarSituacao` (domain) has `motivo?: string`; `EventoHistorico` has `statusAnterior?` and `motivo?`. `leitura-http.ts` reads both from `historico[]` (optional, present-but-bad = invalid answer) and the detail panel shows a reopening reason as plain text under its event.
- **AC-2** `PainelFailure` distinguishes, without breaking existing switches: `conflito` with `causa` `protocoloEmUso` (`CONFLITO` whose `response` has `campo` `numeroProtocolo`), `protocoloDefinido` (`PROTOCOLO_DEFINIDO`), `demandaEncerrada` (`DEMANDA_ENCERRADA`), `ocorrenciaUnica` (`OCORRENCIA_UNICA`); `requisicaoInvalida` with `causa: "transicaoInvalida"` (`TRANSICAO_INVALIDA`, 422). A `CONFLITO` without that field stays a plain `conflito`. Unknown codes keep the status fallback.
- **AC-3** `criarSituacaoHttp(cliente, token)` sends `POST /gestor/demandas/{id}/situacao` with JSON `{status, versao, numeroProtocolo?, motivo?}`: `versao` is a JSON integer parsed from the domain string (non-canonical or unsafe integer → `requisicaoInvalida(["versao"])`, no request); a bad id → `requisicaoInvalida(["id"])`, no request; absent optionals are omitted. `rotaLog` is `/gestor/demandas/:id/situacao`; the success body is parsed with the WD1 detail reader and must be the same demanda id, else `respostaInvalida`. No retry. Nothing logs the id, protocol or reason.
- **AC-4** Allowed transitions come only from the fresh `transicoesPermitidas`. A closed demanda with a non-empty list enables "Alterar situação" and offers the reopening targets. An empty list keeps the button soft-disabled with "Nenhuma alteração de situação disponível.".
- **AC-5** Reopening (fresh status closed, target open) requires "Motivo da reabertura": single-line text input, NFC, trimmed, 1 to 500 code points, refusing control, format, line/paragraph separator, private-use, unassigned characters and more than 3 combining marks in a row. Invalid or missing → field error on `motivo`, no backend call. On any other transition a submitted `motivo` is dropped, never sent.
- **AC-6** When the fresh demanda has a protocol, the dialog shows it as read-only text (no form field) and the action never sends `numeroProtocolo`. Without one: required for `EM_ANDAMENTO` (reopening included), optional for any other target, with the hint that it cannot be changed once saved. The requirement is decided by the action on the fresh read, not by the browser.
- **AC-7** Protocol validation matches the backend's canonical form: NFKC, Unicode spaces to one ordinary space, collapsed, trimmed, 1 to 50 code points; refuses what `motivo` refuses plus the invisible fillers listed in BC "Canonical protocol form". The typed text (trimmed) is sent; the backend's returned value is what the screen shows after success. A `numeroProtocolo` field error no longer always says "obrigatório": empty → required text, otherwise invalid text.
- **AC-8** Error states (pt-BR, app-owned): `protocoloEmUso` → field error on the protocol ("Este protocolo já está em uso em outra demanda."), no refresh; `protocoloDefinido` → summary "Esta demanda já tem um protocolo oficial." + refresh; `transicaoInvalida` → summary "Esta mudança de situação não é mais permitida." + refresh; plain `conflito` and `naoEncontrado` as today; `motivo` field error from the backend shown on the field; `401` redirects as today.
- **AC-9** Demo repository applies the BC rules: the BC transition table (closed → `ABERTA`/`EM_ANDAMENTO`; same status → `transicaoInvalida`), reason required/forbidden, protocol immutable (same value ignoring case accepted and ignored, different → `protocoloDefinido`), unique ignoring case across all demandas including absorbed ones (→ `protocoloEmUso`), required for `EM_ANDAMENTO` only when none, `encerradoEm` cleared on reopening, history row with `statusAnterior` and `motivo`. The "DEMO ASSUMPTION" comment on `TRANSICOES` is replaced by the BC source.
- **AC-10** Tests: erros mapping per code; adapter (method, URL, headers, exact body, `redirect: "error"`, every mapped error, malformed/foreign-id success, no protocol/reason in log events); validation (reason and protocol edge cases: line break, tab, zero-width, U+2028, emoji counting as one, 500/501 points, NBSP spacing); action (fresh-read decisions, dropping of `motivo`/protocol, every AC-8 branch and its revalidation); component (closed demanda reopening flow, read-only protocol, optional protocol, field focus); demo rules. Gates: lint, typecheck, test PASS.

## Design
- `src/server/api/falhas.ts`: add optional `causa?: CausaConflito` to `conflito` and optional `causa?: "transicaoInvalida"` to `requisicaoInvalida`. Optional fields keep every existing `switch`/check compiling and behaving as now (WD4 to WD6 then switch on `causa`). `mensagemDaFalha` unchanged.
- `src/server/api/erros.ts` `mapearErro`: `CONFLITO` → `{tipo:"conflito", causa:"protocoloEmUso"}` iff `campos` includes `numeroProtocolo`; new cases `PROTOCOLO_DEFINIDO`, `DEMANDA_ENCERRADA`, `OCORRENCIA_UNICA`, `TRANSICAO_INVALIDA` (`campos: []`).
- `src/server/painel/dominio.ts`: fields of AC-1; update the `transicoesPermitidas` comment (reopening is in the screens). `leitura-http.ts`: export the detail reader (`lerDetalhe`) and extend `lerEvento` (reason bounded at 1000 UTF-16 units).
- New `src/server/painel/situacao-http.ts` (`Pick<PainelRepositorio, "alterarSituacao">`), same style as `leitura-http.ts`; the client already applies the mutation timeout to non-GET. Body stays under 4096 bytes (500 + 50 code points as raw UTF-8).
- Reason and protocol rules as pure functions in `src/features/demanda/situacao/validacao.ts` (`motivoValido`, `protocoloValido`, normalizers) used by the form (to enable "Salvar situação") and the action. `lerPedidoSituacao` only reads and format-checks; the action decides required/forbidden after the fresh `repositorio.demanda` read (existing order: DAL, input, fresh read, port; ADR-008). `estaEncerrada` + target in `STATUS_ABERTOS` = reopening.
- `estado.ts`: `CampoSituacao` adds `motivo`; new messages. `AlterarSituacao.tsx`: remove the `encerrada` block (keep `semOpcoes`), reason field when the chosen target reopens, read-only protocol line, optional protocol field. `ColunaLateral.tsx` `HistoricoSituacao`: reason as text.
- Demo `src/server/demo/painel-demo.ts` `alterarSituacao` + `TRANSICOES` per AC-9.

## Tasks
| ID | Title | Files | ACs | Level / model | Depends | Done when |
|---|---|---|---|---|---|---|
| T1 | Shared failure causes and mapping | `src/server/api/falhas.ts`, `erros.ts`, `erros.test.ts` | AC-2, AC-10 | M / sonnet | — | every new code mapped and tested; existing tests unchanged and green |
| T2 | Domain fields and HTTP adapter | `dominio.ts`, `leitura-http.ts` (+test), new `situacao-http.ts` + `situacao-http.test.ts` | AC-1 (data), AC-3, AC-10 | M / sonnet | T1 | fake-fetch tests cover AC-3; `criarPainel` untouched |
| T3 | Demo rules aligned with BC | `src/server/demo/painel-demo.ts`, `painel-demo.test.ts` (fixtures only if a test needs a closed demanda without protocol) | AC-9, AC-10 | M / sonnet | T1, T2 | demo tests cover each rule |
| T4 | Screen and action: reopening, read-only protocol, new errors | `src/features/demanda/situacao/*` (+tests), `ColunaLateral.tsx` (+test if present) | AC-1 (UI), AC-4 to AC-8, AC-10 | M / sonnet | T1 to T3 | action and component tests green; lint, typecheck, test PASS |
| T5 | Adapter notes | `src/server/painel/README.md` (requirements 10, 11 now met by the backend contract and `situacao-http.ts`) | — | S / haiku | T2 | text cites the contract, no code change |

Review: `reviewer` + `security-reviewer` (sonnet, Sensitivity 1) after T4; focus on logging of protocol/reason and on the action trusting only the fresh read.

## Test plan
Focused: `npm test -- src/server/api src/server/painel src/server/demo src/features/demanda`. Then gates with `--skip build`. Not covered: real backend (`RT`), real browser, screen reader.

## Assumptions (no blocking questions)
- **S-1** Optional protocol is offered for non-`EM_ANDAMENTO` targets when none is set (backend allows it; a protocol can only be set with a transition, so closing without one would make it settable only by reopening).
- **S-2** `PROTOCOLO_DEFINIDO` and `TRANSICAO_INVALIDA` mean the screen is stale: refresh, like `conflito`. A duplicate protocol is not stale: no refresh, user fixes the value.
- **S-3** The reopening reason is shown to staff in the detail history (contract: staff routes only), as text.
- **S-4** The panel trims with JS `trim()`, which also strips non-breaking spaces; slightly stricter than the backend, harmless.
- **S-5** A-12 (absorbed demandas keep their protocol taken) is pending the owner; the duplicate message does not mention it.
- **S-6** `DEMANDA_ENCERRADA`/`OCORRENCIA_UNICA` causes are mapped now but consumed only by WD4 to WD6; until then they behave as today's `conflito`.

## Risks
- Reason and protocol are free text that may hold personal data: never in logs, URLs, `rotaLog` or persisted state; render as text only.
- Demo transition change (ABERTA → RESOLVIDA now allowed, closed reopenable) may break existing demo and screen tests; update them to the BC rules, never loosen assertions.
- `docs/API_CONTRACT.md` "Domain port vs contract" row for `alterarSituacao` becomes resolved: the `contract-auditor` updates it after merge (not part of these tasks).

## Progress
| Task | Model | Result | Escalations |
|---|---|---|---|
| T1 | sonnet | done | none |
| T2 | sonnet | done | none |
| T3 | sonnet | done (demo also validates and canonicalizes reason and protocol) | none |
| T4 | sonnet | done | none |
| T5 | haiku | done | none |
| Review fixes | sonnet | done: 1 Medium and 4 Low fixed, re-review found no Medium or higher | none |

**Deviations**
- AC-5/AC-7: raw input bounds checked before normalization (protocol 300, reason 4000 UTF-16 units).
- AC-9: the demo also validates and canonicalizes reason and protocol.

**Deferred (Low)**
- No re-read or revalidation after a mutation with unknown outcome: unreachable until `api` mode is plugged (WD7).
- Validation rules duplicated between `validacao.ts` and `painel-demo.ts`: they agree today.
- A protocol of more than 300 spaces enables Save and is then refused on the field: harmless.
