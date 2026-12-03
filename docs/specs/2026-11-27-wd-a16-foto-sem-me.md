---
title: WD-A16 - photo route without a per-photo GET /gestor/me in api mode
status: done
approved-by: auto (owner standing instruction of 2026-11-27: take the recommended option and report it)
level: L
created: 2026-11-27
areas: [web]
task: WD-A16 (roadmap `docs/specs/2026-11-26-plano-pendencias-painel.md`, owner decision 1; cross-repo spec `../repara/docs/specs/2026-11-24-backend-rotas-de-dados-do-painel.md`, A-16)
---
# WD-A16: photo route without a per-photo `GET /gestor/me` in api mode

## Summary
Today every `GET /api/fotos/{id}` runs the full DAL, so each photo costs one `GET /gestor/me` (120/min per session) before the photo itself (300/min). In `api` mode the photo route will instead check the sealed cookie locally and let the backend's bearer check on `GET /gestor/imagens/{id}` decide whether the session is still alive. Demo mode keeps the full check. With `/me` gone from the photo path, the thumbnail pace can be relaxed (WD2's interim mitigation). The change needs an ADR (ADR-012).

**Owner decision 1 (A-16) was taken as approved on 2026-11-27, under the owner's standing instruction of that date ("take the recommended option, record it, report at the end"). The recommendation was "approve with ADR".** It has not been confirmed by the owner in person.

## Complexity
| Logic | Blast radius | Novelty | Sensitivity | Ambiguity | Verification | Total | Level |
|---|---|---|---|---|---|---|---|
| 1 | 1 | 1 | 2 | 0 | 1 | 6 | L |

- Logic 1: a second DAL flavor with a mode branch. There is no new algorithm.
- Blast 1: `src/server/session/dal.ts` is the shared security module, and the change amends ADR-005 and ADR-007.
- Novelty 1: it adapts the existing DAL and seal pattern.
- Sensitivity 2: a session-check change on a route that serves citizens' personal data (photos).
- Verification 1: route tests with the real DAL and a faked panel. A revoked token is checked by hand in WD8 (`RT`).

Sensitivity 2 with Blast 1 makes this **L**, which corrects the roadmap's M.

## Context
- `src/server/painel/fotos.ts` `servirFoto`: today it runs `executarComSessao`, then the `ID_FOTO` check, then `repositorio.foto` with a 40 s backstop. It answers with no body on failure.
- `src/server/session/dal.ts` `verificar`: reads the cookie (dynamic), config and panel; `abrir` the seal; calls `autenticacao.gestorAtual(token)` (`/gestor/me`); checks the role (`papelPermitidoNoPainel`). `executarComSessao` clears the cookie on a dead seal and on a `naoAutenticado` from `fn`.
- `src/server/session/selo.ts` `abrir`: AES-256-GCM with an HKDF key. Tampering, another key, garbage or oversize gives `invalida`. Past `expiraEmSeg` (the backend's absolute expiry) gives `expirada`. The seal holds `{token, expiraEmSeg, nome, papel}`.
- `src/server/painel/foto-http.ts`: sends the caller's bearer, fixed route, `redirect: "error"`. A `401` maps to `naoAutenticado` (tested in `foto-http.test.ts`). A `503` keeps `Retry-After`.
- `src/server/demo/painel-demo.ts` `repositorioPara(token).foto`: runs inside `com()`, which refuses a token that is not a live in-memory demo session.
- `src/features/demanda/carregamento-foto.ts` `RITMO_MINIATURAS`: 8 burst, then one every 800 ms, at most 83 per tab in any 60 s. This was sized for the 120/min `/me` limit.
- Contract (`docs/API_CONTRACT.md`):
  - "Authentication": every failure is the same `401 NAO_AUTENTICADO`. That covers absolute expiry (8 h), idle expiry (30 min), revocation, eviction of the oldest of 5 sessions, and a role change or deactivation, which invalidates the token. A staff token is needed on `/gestor/**` (a device token gets `403`). A database outage during bearer validation is `503` without `Retry-After`, and it is not an auth failure.
  - "`GET /gestor/imagens/{id}`": per-photo visibility is the backend's. Limits are 300/min and 8 in flight.

## Threat model in api mode (what still stops a bad session once `/me` is skipped)
| Caller | Stopped by | Answer | Cookie |
|---|---|---|---|
| No cookie | DAL, before anything else | 401, no backend call | untouched |
| Forged, tampered, other key, garbage, oversize | `abrir` (GCM tag) | 401, no backend call | cleared |
| Authentic seal past `expiraEmSeg` | `abrir` (`expirada`) | 401, no backend call | cleared |
| Authentic seal, role other than `SERVIDOR_PUBLICO`/`ADMINISTRADOR` | sealed `papel`, checked locally | 403, no backend call | kept |
| Authentic, unexpired seal whose backend session is dead (logout elsewhere, idle 30 min, eviction, role change, deactivation) | the backend's bearer check on `/gestor/imagens/{id}` | 401, no bytes | cleared (by the `naoAutenticado` from `fn`) |
| Live session, photo it may not see | backend visibility rule (B4) | 404 / 403 | kept |
| Backend down while validating the bearer | backend `503` | 503, the grid retries | kept |

- The sealed `papel` only refuses early. It never grants anything: both panel roles may read photos, and any role change invalidates the token on the backend.
- Unchanged:
  - The check runs before the id is read.
  - `SameSite=Lax` keeps cross-site `<img>` loads from sending the cookie, and the response has `Cross-Origin-Resource-Policy: same-origin`.
  - A copied cookie stays usable until the backend token dies (session README, residual risk). The skip does not widen that window, because the backend validates the same token.
- What is lost:
  - The panel's second, independent liveness check per photo. If the backend's image route ever stopped validating the bearer, the panel would no longer catch it. Mitigation: the WD8 manual check.
  - The panel no longer gets a fresh name or role from the backend on photo requests. The route does not use them.
- Demo mode: there is no backend, so the only authority would be the demo's in-memory `com()`. The demo keeps the full DAL check (`gestorAtual` included), so its behaviour does not change.

## Acceptance criteria
- **AC-1** In api mode, with an authentic, unexpired seal and a panel role, `servirFoto` calls `repositorio.foto(id)` bound to the seal's token. It never calls `autenticacao.gestorAtual`. The answer (status, headers, bytes) is the same as today.
- **AC-2** In api mode, with no cookie, the answer is 401. Neither `gestorAtual` nor `foto` is called, and no cookie is written.
- **AC-3** In api mode, a forged, other-key, garbage or expired seal gets 401. The cookie is cleared with `opcoesParaLimpar`, and no backend call is made.
- **AC-4** In api mode, a seal with role `USUARIO` gets 403. No backend call is made, and the cookie is kept.
- **AC-5** In api mode, when `foto` answers `naoAutenticado`, the route answers 401 and the cookie is cleared. When it answers `acessoNegado`, the route answers 403 and the cookie is kept. `naoEncontrado` gives 404. `limiteExcedido` and `servicoIndisponivel` give 429 and 503, with `Retry-After` when known. In every case the cookie is kept.
- **AC-6** In api mode, an invalid id with no cookie or a dead seal gets 401, not 404: the check stays first. An invalid configuration gets 502, as today.
- **AC-7** Demo mode is unchanged. The photo route runs the full DAL check, `gestorAtual` included. Every existing test in `fotos-sem-sessao.test.ts`, `fotos.test.ts`, `dal.test.ts` and `repositorio.test.ts` passes without edits to its assertions. Demo is still refused in production.
- **AC-8** The new DAL flavor:
  - gives `fn` only the bound `repositorio`, never the token, the sealed `gestor` or `administracao`;
  - does not repeat the cookie and seal logic of `verificar`, which is factored and shared;
  - may be used only by `src/server/painel/fotos.ts`. A test fails when any other non-test file under `src/` references it.
- **AC-9** `RITMO_MINIATURAS.intervaloMs` is 400, so a tab starts at most 8 + 150 = 158 thumbnails in any 60 s. Comments cite the 300/min photo limit instead of `/me`. The tests that assert the pace are updated to the new numbers.
- **AC-10** Documentation:
  - ADR-012 in `docs/DECISIONS.md` (decision, the threat-model table in short, what is lost, how to revert, and decision 1 recorded exactly as above);
  - a rule in `src/server/session/README.md`;
  - the "Photo proxy" and "HTTP photo adapter (WD2)" paragraphs of `src/server/painel/README.md`, including the residual risk paragraph.
- **AC-11** Lint, typecheck and test pass after each task. The build passes at the end.

## Out of scope
- Plugging api mode into `criarPainel` (WD7). Until WD7, the api branch is reached only by tests with a mocked `obterPainel`.
- Pages and Server Actions, which keep the full check (`/me`).
- The backend photo limits.
- The cookie-clobber race described under Risks.
- Editing the cross-repo spec. The orchestrator records the A-16 outcome there.

## Design
- `dal.ts`:
  - Factor the head of `verificar` (cookie, config, panel, `abrir`) into one private step. `verificar` keeps calling `gestorAtual` after it.
  - Add `executarComSessaoSelada<T>(fn: (acesso: { repositorio: PainelRepositorio }) => Promise<Resultado<T>>)`:
    - if `painel.modo === "demo"`, run `executarComSessao` unchanged;
    - otherwise run the shared step, then `papelPermitidoNoPainel(conteudo.gestor.papel)` (else `acessoNegado`, cookie kept), then `fn({ repositorio: painel.repositorioPara(token) })`;
    - clear the cookie on a dead seal, or on `naoAutenticado` from `fn`, exactly like `executarComSessao`.
  - Its doc comment states the threat model and that only the photo route may use it.
- `fotos.ts`: swap `executarComSessao` for `executarComSessaoSelada`. Nothing else changes.
- Guard test: a vitest that reads the files under `src/` (excluding `*.test.*` and `dal.ts`) and allows the identifier only in `src/server/painel/fotos.ts`. Same idea as `dal-em-todas-as-paginas.test.ts`.
- Alternative not taken: skipping `/me` in demo mode too, relying on `com()`. Rejected, because the task requires the demo to stay as it is, and `com()` checks no role.

## Tasks
| ID | Title | Files | ACs | Depends on | Level | Model | Done when |
|---|---|---|---|---|---|---|---|
| T1 | Sealed-session DAL flavor, photo route on it | `src/server/session/dal.ts` (+`dal.test.ts`), `src/server/painel/fotos.ts`, `src/server/painel/fotos-sem-sessao.test.ts` (new api-mode cases next to the untouched demo ones), new guard test under `src/server/session/` | AC-1 to AC-8 | WD2 to WD6 in the tree | L | sonnet | each threat-model row has an api-mode test asserting status, `gestorAtual`/`foto` calls and the cookie write; demo cases unchanged; gates green |
| T2 | Relax the thumbnail pace | `src/features/demanda/carregamento-foto.ts` (+its test) | AC-9 | T1 | S | haiku | constant and comment changed; pace tests assert 400 ms / 158 per 60 s; gates green |
| T3 | ADR-012 and notes | `docs/DECISIONS.md`, `src/server/session/README.md`, `src/server/painel/README.md` | AC-10 | T1, T2 | S | haiku | text matches the code; no code change |

Review: `reviewer` plus `security-reviewer` on **opus** after T1, and again at the end.

## Test plan
- Focused: `npm test -- src/server/session src/server/painel src/features/demanda`.
- Then `bash .claude/harness/quality.sh --skip build` per task, and the full gates with the build at the end.
- Not covered: the real backend's `401` on the image route for a revoked or idle token (`RT`). Add it to the WD8 checklist: sign out in another tab, then load a photo, and expect 401 with the cookie cleared.

## Risks and mitigations
- **Backend regression on bearer validation goes unnoticed.** Mitigations: the BC states auth on all of `/gestor/**`, and WD8 has the manual check above.
- **Cookie clobber (existing, unchanged).** A photo request still in flight with an old session, answered `401` after a new sign-in, sends a clearing `Set-Cookie` that can drop the new cookie. Today `/me` has the same race. It is not fixed here.
- **Pace across tabs.** Two tabs can pass 300/min. The `429` and `503` retries absorb it, and enlarged pictures stay unpaced, as before.

## Assumptions
- **A16-1** Owner decision 1 is approved under the standing instruction of 2026-11-27. The recommendation was "approve with ADR", and it is recorded exactly that way in ADR-012.
- **A16-2** Only api mode skips `/me`. The demo has no backend to enforce the session, so it keeps the full check, and its behaviour is unchanged.
- **A16-3** The sealed `papel` is used only to refuse a non-panel role early. The backend stays the authority.
- **A16-4** The pace drops to 400 ms, about 53% of the 300/min photo limit per tab, the same margin style as before. This can be reverted by restoring 800.

## Open questions
| # | Question | Blocking? | Owner | Answer |
|---|---|---|---|---|
| 1 | Confirm decision 1 (taken under the standing instruction) | no | owner | pending |

## Progress

| Task | Model | Result | Escalations |
|---|---|---|---|
| T1 | sonnet | done; opus security review and code review clean of Medium or higher | reviews interrupted by a usage limit, resumed |
| T2 | haiku | done | interrupted by a usage limit, resumed |
| T3 | haiku | done (ADR-012) | none |
| Test fix | sonnet | an intermittent pace test in `FotoGrade.test.tsx` made deterministic | none |

Gates with build: PASS (91 files, 3122 tests).

**Deferred (Low)**
- A locally refused photo id answers 404 and keeps the cookie even if the backend session is dead (recorded in ADR-012).
- The session guard test does not scan `dal.ts`.
- One sentence in the painel README about limits is imprecise (fixed in WD7).
