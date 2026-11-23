# API contract — verified facts only

Every entry needs a source. Unknown values stay `UNKNOWN`. Never fill a value from naming conventions or guesses.

## Role of this repository
- [x] Consumer (the panel will call the Repara backend, server-side only).
- Provider contract of record: `C:\repara\backend\repara-backend\docs\API_CONTRACT.md` (BC). Verified facts shared with the mobile app are kept in `../repara/docs/API_CONTRACT.md` (error envelope, `internalCode` catalogue, enums, date format, tracking code).

## Status on 2026-11-22
The backend has NO staff login and NO panel routes: no `/gestor/*`, no queue, no status change, no merge/split, no category fix, no review decision, no photo reading, no address or neighbourhood. Source: BC "Routes at a glance" (citizen routes only; any other path is `denyAll`) and the spec's gap table (B1 to B14) in `../repara/docs/specs/2026-11-22-painel-gestor-web.md`.

Everything the panel needs is therefore `UNKNOWN` here. Proposals in the spec are PROPOSTA, not contract. When the backend delivers a route, update BC first, then add the verified row below with its source.

## Verified endpoints used by the panel
None yet.

## Open questions
See Q1 to Q12 in the spec.
