# API contract — verified facts only

Every entry needs a source. Unknown values stay `UNKNOWN`. Never fill a value from naming conventions or guesses.

## Role of this repository
- [x] Consumer (the panel will call the Repara backend, server-side only; ADR-001).
- Provider contract of record: `C:\repara\backend\repara-backend\docs\API_CONTRACT.md` (BC). Verified facts shared with the mobile app are kept in `../repara/docs/API_CONTRACT.md` (error envelope, `internalCode` catalogue, enums, date format, tracking code). The panel's error handling (`src/server/api/erros.ts`, `falhas.ts`) follows that envelope and catalogue.

## Status on 2026-11-23
The backend has NO staff login and NO panel routes: no `/gestor/*`, no queue, no status change, no merge/split, no category fix, no review decision, no photo reading, no address or neighbourhood. Source: BC "Routes at a glance" (citizen routes only; any other path is `denyAll`) and the spec's gap table (B1 to B14) in `../repara/docs/specs/2026-11-22-painel-gestor-web.md`, section "Backend gaps".

**Every panel route is a PROPOSAL (PROPOSTA), not a contract.** The paths, bodies, fields and status codes written in the spec (B1 to B14) are what the panel's ports and demo implementation were shaped after; none of them was published by the backend, so none is recorded here as a fact. This file does not copy them: read the spec table, and treat each row as `UNKNOWN` until the backend publishes it in BC.

| Gap | What the panel needs (spec B* row, PROPOSAL) | Status here |
|---|---|---|
| B1 | staff login, logout, current manager; session token (opaque, not rotating), login lockout | `UNKNOWN` |
| B2 | ordered queue with filters, tab totals, lookup by tracking code, categories for staff | `UNKNOWN` |
| B3 | full demanda detail and its occurrences (paginated) | `UNKNOWN` |
| B4 | photo bytes with the manager's bearer | `UNKNOWN` |
| B5 | change status with the official protocol and a concurrency version | `UNKNOWN` |
| B6 | merge demandas (candidates and merge) | `UNKNOWN` |
| B7 | split an occurrence into a new demanda | `UNKNOWN` |
| B8 | change an occurrence's category | `UNKNOWN` |
| B9 | address and neighbourhood (reverse geocoding) | `UNKNOWN` |
| B10 | definition of independent reports (`relatos`) | `UNKNOWN` |
| B11 | review queue and decision (associate or not) | `UNKNOWN` |
| B12 | audit trail of manager actions | `UNKNOWN` |
| B13 | "N people follow" counter | `UNKNOWN` |
| B14 | author of an occurrence (anonymous or with account) | `UNKNOWN` |

## Verified endpoints used by the panel
None yet.

## Process to turn a proposal into a contract
1. The backend publishes the route in BC (the provider updates its contract in the same change as the code; migrations there need human approval).
2. The `contract-auditor` copies the verified rows here, citing BC sections, and marks what is still `RT`.
3. T15 (spec task list) writes the HTTP adapter for that delivery (one subtask per B* delivery) behind the existing ports in `src/server/painel/portas.ts`, with tests that assert method, path, headers, body and mapping with a fake `fetch`. The screens do not change; the domain types in `src/server/painel/dominio.ts` are adjusted to the real contract.
4. The adapter must meet the requirements written for it in `src/server/painel/README.md`, section "Requirements for the HTTP adapter (T15)" (items 1 to 15: per-photo authorization, fixed path and origin, `redirect: "error"`, no forwarded browser headers, timeouts and byte caps, upstream never trusted, atomic `versao` comparison and transition validation, protocol length unit, merge and split atomicity, bound search parameter, review decision rules) and, for the session, `src/server/session/README.md` ("Deploy notes and residual risks").

## Open questions
See Q1 to Q12 in the spec (roles, allowed status transitions, merge rules, review with zero candidates, address source, citizen identity visibility, independent reports, tracking-code visibility, staff account creation and session lifetimes, single or multi-agency, hosting and TLS).
