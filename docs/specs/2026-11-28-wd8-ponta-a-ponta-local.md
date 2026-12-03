---
title: WD8 - panel api mode end to end against the local backend (BE-0 harness)
status: done
approved-by: owner standing instruction 2026-11-27 (take the recommended option and record it as an assumption)
level: L
created: 2026-11-28
areas: [web]
---
# WD8: panel `api` mode end to end against the local backend

## Summary
An opt-in integration suite runs the panel's own server code (`criarPainelHttp` and every HTTP adapter, plus the photo route body `servirFoto` with the real DAL and seal) against the backend that the BE-0 harness runs on `127.0.0.1:8090`. It creates its own synthetic scenario through the citizen API, prints statuses and booleans only, and turns the `RT` facts of `docs/API_CONTRACT.md` into run evidence. Divergences become fix tasks. The real Google browser flow stays a manual check for the owner after Q18.

## Complexity
| Logic | Blast radius | Novelty | Sensitivity | Ambiguity | Verification | Total | Level |
|---|---|---|---|---|---|---|---|
| 1 | 0 | 1 | 2 | 1 | 2 | 7 | L |

- Logic 1: scenario setup, polling for the matching outcome, ordered checks across sessions and rate-limit buckets.
- Blast 0: test-only files, a separate Vitest config and one npm script; no production code changes (fix tasks found by the run are scored on their own).
- Novelty 1: first opt-in integration suite in the repo (adapts the BE-0 `SmokePainel.java` pattern).
- Sensitivity 2: handles staff bearer tokens, ID tokens, the panel key, staff e-mails, tracking codes, protocols and reasons; output must leak none of them.
- Ambiguity 1: citizen route shapes and expected outcomes are in the backend contract and `SmokePainel.java`, to be read, not guessed.
- Verification 2: multi-service run (backend, PostgreSQL, MinIO, two stubs).
- Correction of the triage: total 7 is L by the rubric (not M). Production code is untouched, so the template is kept compact; each task is M on `sonnet`, reviewed by `security-reviewer` on `opus`.

## Context
- Composition: `src/server/painel/painel-http.ts` `criarPainelHttp({apiBaseUrl, chaveIp}, fetch)`; ports in `src/server/painel/portas.ts` (`AutenticacaoGestor.iniciar/entrar/encerrar/gestorAtual`, `PainelRepositorio`, `AdministracaoServidores`).
- Photo route body: `src/server/painel/fotos.ts` `servirFoto` → `src/server/session/dal.ts` `executarComSessaoSelada` → `src/server/painel/repositorio.ts` `criarPainel`/`obterPainel` (config from `src/server/config.ts` `obterConfig`; `reiniciarPainelParaTeste`); seal `src/server/session/selo.ts` `selar`; cookie name `src/server/session/cookie.ts` `NOME_COOKIE`. Existing `vi.mock("next/headers")` patterns: `src/server/session/dal.test.ts`.
- Unit test runner: `vitest.config.ts` (jsdom, include `src/**/*.test.{ts,tsx}`); `npm test` must stay offline.
- BE-0 harness: `C:\repara\backend\repara-backend\tools\be0\README.md` (stubs, `StubGoogle.java token`, sentinels, `GerarSegredos.java verificar`); reference driver `tools/be0/SmokePainel.java` (`preparar`, `relato`, `cidadao`, `login`, checks P-01..P-17 and their expected outcomes).
- Contract: `docs/API_CONTRACT.md` (panel, all `RT`); backend contract `C:\repara\backend\repara-backend\docs\API_CONTRACT.md` sections for `POST /session/anonymous`, `POST /ocorrencia` (multipart, authority `ANONIMO`) and `POST /ocorrencia/consulta`: shapes and limits of these citizen routes are read there, never guessed.
- Constraints: contract client obligation 1 (never log codes, protocols, reasons, e-mails, tokens); no new dependency; one plain command per shell call; `.env*` files are never read by agents.

## Acceptance criteria
- **AC-1** `npm test`, lint and typecheck are unchanged in behaviour: the suite is not collected by `vitest.config.ts`, and it is typechecked and linted like other code.
- **AC-2** `npm run test:local` runs the suite only when `WD8_API_BASE_URL`, `WD8_BE0_DIR` and `WD8_RODADA` are set; otherwise every test is skipped with one reason line. A base URL whose host is not the literal `127.0.0.1` (`localhost` included) is refused before any request, and so is a `WD8_BE0_DIR` inside this repository or any git work tree.
- **AC-3** The suite never prints, and no assertion message or diff contains, a token, ID token, nonce, `vinculo`, panel key, tracking code, protocol, `motivo`, `descricao` or e-mail. Every such runtime value is appended to `<BE0>/sentinelas.txt`, and `java tools/be0/GerarSegredos.java verificar <BE0>/segredos.env <BE0>/logs/wd8-rN.txt` on the saved output exits 0.
- **AC-4** Scenario: in region lat `-18.5 - 0.1*(N-1)`, lng `-47.9 + 0.01*i` (N = `WD8_RODADA`, 1..9; a used N recorded in `<BE0>/wd8-rodadas.txt` is refused), the suite creates citizen sessions and reports with one JPEG photo each and waits (at most 90 s per wave) for: a single-report demanda for status (`sit`); two review items (one for ASSOCIAR, one for NOVA_DEMANDA) and one for REPROCESSAR; a two-occurrence demanda for split; a single and a two-occurrence demanda for category; two open and one closed same-category demandas for union. A setup failure fails the suite with the step name and status.
- **AC-5** Session (adapters): `iniciar` then `entrar` with a stub-minted ID token gives a session with `papel` `ADMINISTRADOR`; `gestorAtual` matches; an e-mail outside the allowlist is `gestorNaoAutorizado`; a reused nonce/token is refused; after `encerrar` the token's `gestorAtual` is `naoAutenticado` and a second `encerrar` is success. With the panel key available the login sends both IP headers; without it the check is reported NOT RUN.
- **AC-6** Administration: `listar` shape; `autorizar` a run servant (`wd8-<N>@be0.example.test`, `SERVIDOR_PUBLICO`) is created, again is `conflito`; the servant logs in (sub bound on first login) with `papel` `SERVIDOR_PUBLICO`; the servant's `candidatasUniao` is `acessoNegado`; deactivating the caller's own row is `conflito`; deactivating the servant at the end succeeds and its token then is `naoAutenticado`.
- **AC-7** Reads: `contadores`, `categorias` (ids looked up by `codigo`), `fila` for both tabs, a `status` of the tab, `categoriaId`, `q` by demanda id and by protocol substring, `tamanho` 100, and a `pagina` past offset 10 000 refused with no request (counted by the injected `fetch`); `demandaPorCodigo` finds the scenario demanda and an unknown code is `naoEncontrado`; `demanda` and `ocorrencias` read without `respostaInvalida` (`unioes` `[]`, `historico` present).
- **AC-8** Photo: `foto` of a scenario image returns `image/jpeg` bytes whose magic matches; a non-numeric id is refused with no request. `servirFoto` with a sealed cookie of a live session (only `next/headers` mocked) answers `200` with the route's headers; after that session's `encerrar`, it answers `401` and the cookie is cleared (the deferred WD-A16 check, server side).
- **AC-9** Status: `ABERTA → EM_ANDAMENTO` with a run protocol succeeds (`versao` +1, protocol returned); stale `versao` is `conflito`; the same status is `requisicaoInvalida` `transicaoInvalida`; a different protocol is `conflito` `protocoloDefinido`; the same protocol on another demanda is `conflito` `protocoloEmUso`; `→ RESOLVIDA`, then reopening without `motivo` is refused and with `motivo` succeeds with the reason in `historico`.
- **AC-10** Review: `revisoes` lists the scenario items; `revisao` gives `rodada` and candidates; a stale `rodada` is `conflito`; ASSOCIAR returns the chosen `demandaId`; NOVA_DEMANDA returns a new id; REPROCESSAR succeeds and the item then is `naoEncontrado` or back in a later round.
- **AC-11** Split and category: split of the second occurrence gives `demandaNovaId` ≠ `demandaId`; split of the only occurrence is `conflito` `ocorrenciaUnica`; stale `versao` is `conflito`; category correction gives the `reavaliacao` outcomes that `SmokePainel.java` P-14 expects for the same layout; an unchanged category is `requisicaoInvalida` on `categoriaId`.
- **AC-12** Union: `candidatasUniao` lists the open partner and not the closed one; stale `versao`/`versaoOrigem` is `conflito`; another category is `requisicaoInvalida` `origemId`; the closed origin is `conflito` `demandaEncerrada`; `unir` returns the survivor with one `unioes` item; a repeat is `naoEncontrado`; the absorbed demanda's `demanda` is `naoEncontrado`.
- **AC-13** Mutations stay within the backend limits: at most 20 mutations per session per minute (sessions split by group or paced), at most 5 live sessions per staff member opened by the run, and every session opened is closed in `afterAll`.
- **AC-14** The run's result, each divergence (route, expected vs observed status/shape, no values) and the fix task it becomes are recorded in this spec's Progress; verified facts are marked as run in `docs/API_CONTRACT.md` by `contract-auditor`.

## Out of scope
- The real Google OAuth flow, a browser, the `__Host-` cookie, `proxy.ts` and Server Actions through Next (manual list below). Feature Server Actions are covered by unit tests; their HTTP part is the adapters exercised here.
- Changing backend code or the BE-0 harness; starting or stopping the backend, DB or stubs (the orchestrator does that per the README).
- Load, concurrency and lock scenarios (BE-0 T8 covers them).

## Design
- **Layout.** `tests/local/` (outside `src/`, so `vitest.config.ts` never collects it; `tsconfig.json` and ESLint already cover `**/*.ts`):
  - `vitest.local.config.ts` at the root: `environment: "node"`, same `@` and `server-only` aliases, include `tests/local/**/*.local.test.ts`, `fileParallelism: false`, long `testTimeout`/`hookTimeout`.
  - npm script `"test:local": "vitest run --config vitest.local.config.ts"` (no dependency).
  - `tests/local/ambiente.ts`: reads and guards the env vars (AC-2), the optional panel key, the used-rodada file.
  - `tests/local/sigilo.ts`: `registrarSentinela(valor)` (append only), and an assertion helper that compares sensitive values as booleans (`expect(a === b, "<label>").toBe(true)`), so no value reaches a diff.
  - `tests/local/cenario.ts`: citizen helpers (`POST /session/anonymous`, multipart `POST /ocorrencia` with native `FormData`/`Blob` and an embedded small JPEG, polling `POST /ocorrencia/consulta` at about 1 s, shapes per the backend contract), the point geometry and themes of `SmokePainel.preparar`.
  - `tests/local/login.ts`: `entrarComo(sub, email, nome)`: `autenticacao.iniciar(ip)`, writes the nonce to `<BE0>/wd8-nonce-*.txt`, runs `java tools/be0/StubGoogle.java token ...` with `child_process.execFile` (no shell, cwd `WD8_BACKEND_DIR`, default `C:/repara/backend/repara-backend`), reads and deletes the token file, `autenticacao.entrar`.
  - `tests/local/*.local.test.ts`: `sessao-admin`, `leituras-foto`, `situacao`, `revisao`, `ocorrencia`, `uniao`, run in that order by one entry or by file name order.
- **Panel under test.** `criarPainelHttp({apiBaseUrl, chaveIp}, fetchContado)`: the injected `fetch` wraps `globalThis.fetch`, counts requests and records route paths with ids replaced by `{id}` and statuses (never bodies, headers or query values), so "refused with no request" is asserted and the run log is a template list.
- **Photo route.** Set `process.env` for `obterConfig` (`PAINEL_MODO=api`, `REPARA_API_BASE_URL`, `PAINEL_SESSION_SECRET` random per run, `PAINEL_CHAVE_IP` only when present), `reiniciarPainelParaTeste()`, mock only `next/headers` `cookies()` with an in-memory jar holding a cookie sealed by `selar`; assert the response and the jar's clear call.
- **Sessions and budgets.** S0 admin: login/logout checks. S1 admin: admin, reads, photo, union. Servant sessions V1 (status, review) and V2 (split, category). Each group stays under 20 mutations; if a group needs more it waits for the next minute. Login requests use `X-Repara-Cliente-Ip` from the documentation range `192.0.2.<N>` when the key is present.
- **Themes.** Reuse the themes of the README's StubVoyage `--temas` list (`t7*` and the base list), known to have distinct vectors; a new region keeps runs apart.
- **Alternative rejected.** Driving the panel only through a running `next dev` with HTTP calls: needs the Google flow (Q18) for a cookie and adds a process; the adapters plus `servirFoto` cover the panel server code without it.

## Tasks
| ID | Title | Files | ACs | Depends on | Level | Model | Done when |
|---|---|---|---|---|---|---|---|
| T1 | Harness: config, script, env guard, secrecy helpers, login helper, citizen scenario | `vitest.local.config.ts`, `package.json` (script only), `tests/local/ambiente.ts`, `sigilo.ts`, `cenario.ts`, `login.ts`, `tests/local/sessao-admin.local.test.ts` | AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-13 | — | M | sonnet | `npm test` and gates unchanged (test count same); without env vars `npm run test:local` skips everything; with the backend running, session/admin checks and scenario setup pass or report divergences |
| T2 | Reads and photo checks (adapters + `servirFoto`) | `tests/local/leituras-foto.local.test.ts` | AC-7, AC-8 | T1 | M | sonnet | checks run green or each failure is a recorded divergence |
| T3 | Mutation checks: status, review, split, category, union | `tests/local/situacao.local.test.ts`, `revisao.local.test.ts`, `ocorrencia.local.test.ts`, `uniao.local.test.ts` | AC-9, AC-10, AC-11, AC-12, AC-13 | T1 | M | sonnet | as T2; mutation budgets respected (no `429` caused by the run) |
| T4 | Run and evidence: one full run, output saved to `<BE0>/logs/wd8-rN.txt`, leak check, Progress filled | this spec (Progress) | AC-3, AC-14 | T2, T3 | M | orchestrator + qa (haiku) | `GerarSegredos.java verificar` exit 0; result and divergences recorded |
| T5 | Fix divergences (one task per finding, scored on its own; adapter fixes get fake-`fetch` unit tests) | per finding | AC-14 | T4 | per finding | per finding | the finding's check passes in a rerun with a new N |
| T6 | Contract and context: mark run facts in `docs/API_CONTRACT.md`; WD8 state and the manual list in `docs/PROJECT_CONTEXT.md` | `docs/API_CONTRACT.md` (contract-auditor), `docs/PROJECT_CONTEXT.md` | AC-14 | T4 (T5 if any) | S | contract-auditor (sonnet) + haiku | facts cite the run date and N; `RT` kept on anything not exercised |

## Test plan
- AC-1, AC-2: `bash .claude/harness/quality.sh --skip build` (same test count as before) and `npm run test:local` without env vars (all skipped).
- AC-3 to AC-13: `npm run test:local` with `WD8_API_BASE_URL=http://127.0.0.1:8090`, `WD8_BE0_DIR=<BE0>`, `WD8_RODADA=N`, redirected to `<BE0>/logs/wd8-rN.txt`; then the `verificar` leak check on that file.
- Manual checks deferred to the owner after Q18 (real Google client in `.env.local`, browser): sign-in with Google from `/entrar` and return to the queue; the `__Host-` session cookie flags; sign-out in another tab then a thumbnail answers `401` and the cookie is cleared in the browser; every screen's mutation once by hand (status with protocol, review, split, category, union dialog with its confirmation); the unknown-outcome notice (ADR-013) by stopping the backend mid-request; `/sessao/expirada` after the idle expiry.

## Risks and mitigations
- Leaks through Vitest diffs or error messages: boolean assertions for sensitive values, labels without values, sentinel file plus `verificar` (AC-3).
- Rate limits: `POST /ocorrencia` 60/h per IP (about 16 reports per run; a backend restart resets counters), staff login 10/min per IP, mutations 20/min per session: budgets in Design; a `429` is reported, never retried in a loop.
- A 6th live session revokes the oldest one of that staff member: the run opens at most 2 admin and 2 servant sessions and closes them.
- Matching timing: a wave that does not settle in 90 s fails setup with its step name, no retry of reports.
- Local data accumulates (regions, a deactivated servant, one union): synthetic only, in the BE-0 database; a new N per run.
- Reading `segredos.env` in-process: only the panel key, never printed or logged; without it AC-5's IP check is NOT RUN.

## Assumptions
- A1 Shape: opt-in suite under `tests/local/` with its own Vitest config and `test:local`, excluded from `npm test` and the gates (recommended option of the request). An npm script is not a dependency.
- A2 The suite exercises adapters, `criarPainelHttp` and `servirFoto` (with only `next/headers` mocked); Server Actions are not run (they need Next's request context; unit tests cover them).
- A3 The panel key is read by the suite process from `<BE0>/segredos.env` (`REPARA_PAINEL_CHAVES`, first key; format per `GerarSegredos.java`), as `SmokePainel.java` does; no agent reads that file.
- A4 Matching outcomes are observed through the citizen `POST /ocorrencia/consulta` (the panel has no JDBC driver and may not add one); its fields come from the backend contract.
- A5 Region `-18.5 - 0.1*(N-1)` with N 1..9 is free of the T6 (-15.8), T7 (-16.5), T8 (-17.5) and T9 (-19.5) regions.
- A6 Expected outcomes that this repo's contract leaves open (category `reavaliacao` per layout, REPROCESSAR follow-up) follow `SmokePainel.java` P-12/P-14.
- A7 WD8's Q18 dependency is split: the server side runs now with stub tokens; the Google and browser part is the deferred manual list.

## Open questions
| # | Question | Blocking? | Owner | Answer |
|---|---|---|---|---|
| 1 | Q18: panel OAuth client and secret, for the deferred manual checks | no | owner | pending |

## Progress
- 2026-11-28: spec written (planner). Level L (total 7), not M as first triaged.

| Task | Model | Result | Notes |
|---|---|---|---|
| T1 | sonnet | done | live rodada 1: sessao-admin 13/13 |
| T2 | sonnet | done | live rodada 2: leituras-foto 20/20 |
| T3 | sonnet | done | live rodada 3: full sequence 62/62 |
| Review | reviewer opus, security-reviewer opus | M1, M2 and L1–L6 fixed (sonnet, one round); security Lows 1, 3, 4 fixed | re-review: all fixed, nothing new. Rodada 4 stopped at citizen `POST /ocorrencia` 429 (hourly budget of the earlier runs); backend restarted |
| T4 | qa (haiku) | PASS | rodada 5 (`<BE0>/logs/wd8-r5.txt`): 6 files, 62/62, 0 skipped, IP-header check ran; leak check 0 of 5 secrets and 0 of 1138 sentinels; full `quality.sh` with build PASS |
| T5 | — | not needed | no divergence from `docs/API_CONTRACT.md` |
| T6 | contract-auditor + orchestrator | done | `API_CONTRACT.md` "Run evidence (WD8)"; `PROJECT_CONTEXT.md` updated |

Deferred (Low): `<BE0>/sentinelas.txt` keeps runtime values in plain text, as the BE-0 harness does (security Low 2); anonymous device tokens of the scenario are never revoked (local synthetic data). Still `RT` (not asserted): raw `201`/`202` statuses, staff reactivation `200`, backend photo headers, queue order, refused `q` characters, merged-demanda paths, `DEMANDA_ENCERRADA` on review/split/category, last-admin conflict. Deferred to the owner after Q18: real Google sign-in in a browser, the cookie in a browser, sign-out in another tab then a photo.
