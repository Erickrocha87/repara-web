---
status: INITIALIZED
mode: brownfield
generated: 2026-11-22
packs: [stack-nextjs]
---
# Project context

## Summary
Repara manager panel ("painel do servidor"): a desktop web app where municipal staff work a single queue of demandas, see occurrences with photos, change status with the official protocol, and fix groupings (merge, split, change category, review `EM_REVISAO`). This repository holds only the panel. The citizen mobile app is in `../repara` (Flutter); the backend is a separate Spring app (`C:\repara\backend\repara-backend`). The backend has no staff login and no panel routes yet, so nothing here runs against real data (NOT RUN). Done so far: T0 (foundation: design tokens, Figtree, pt-BR layout, security headers, placeholder `/demandas`) and T1 (test runner). No panel features exist yet.

Spec (approved by the owner on 2026-11-22, P0 and D1 approved too): `../repara/docs/specs/2026-11-22-painel-gestor-web.md`. UI copy is pt-BR; code and docs are English.

## Areas
| Area | Path | Stack (version) | Build / package tool | Pack |
|---|---|---|---|---|
| web | `.` | Next 16.4.6, React 19.3.0, TypeScript ^5, Tailwind 4.3.3 (`package.json`) | npm (`package-lock.json`) | stack-nextjs |

## Architecture
- App Router, code under `src/app/` (`layout.tsx`, `page.tsx`, `globals.css`); alias `@/*` (`tsconfig.json`). Turbopack with `@tailwindcss/turbopack` (`next.config.ts`); `cacheComponents: true` and `partialPrefetching: true` are on, so rendering and caching follow the Cache Components rules.
- Planned (spec, not implemented): server-only backend client, sealed httpOnly session cookie, repository interfaces with an isolated demo implementation, panel shell, queue, demanda detail, status change, merge, split, review.
- Next ships version-matched docs in `node_modules/next/dist/docs/`; read them before writing Next code (`AGENTS.md`).

## Conventions to preserve
- pt-BR UI strings; no secrets in `NEXT_PUBLIC_*`; browser never calls the backend.
- Demo data must never be shown as real (spec W3).

## Commands
| Area | Purpose | Command | Defined in |
|---|---|---|---|
| web | install | `npm ci` | `package-lock.json` |
| web | run | `npm run dev` | `package.json` |
| web | lint | `npm run lint` | `.harness/quality.conf` |
| web | typecheck | `npx next typegen && npx tsc --noEmit` | `.harness/quality.conf` |
| web | test | `npm test` | `.harness/quality.conf` |
| web | build | `npm run build` | `.harness/quality.conf` |
| repo | gates | `bash .claude/harness/quality.sh` | `.claude/harness/` |

## Testing
Vitest 4 + Testing Library with jsdom (`vitest.config.ts`, `vitest.setup.ts`; tests are `src/**/*.test.{ts,tsx}`, run with `npm test`). Dependencies approved as D1 by the owner on 2026-11-22. `vitest` is pinned to major 4 because vitest 5 requires `@types/node` 22 or newer and the project has 20; `jest-dom` is not installed (assert on `textContent`/roles). One smoke test exists (`src/app/(painel)/demandas/page.test.tsx`).

## Environments and configuration
None yet. Planned in T0/T2: server-only variables for the backend base URL and the session secret (names in `.env.example`, never values).

## Risks and known issues
- Gates pass (lint, typecheck, build) on the bare scaffold as of 2026-11-22. No `format` gate (no formatter configured).
- The backend lacks every route the panel needs (spec section "Gaps", B1 to B14). Real adapters (T15) wait for them.
- `repara-web` has its own git repository (created by `create-next-app`), separate from `../repara`.

## Unknowns and questions
See Q1 to Q12 in the spec (roles, allowed status transitions, merge rules, address source, staff account creation, citizen identity visibility).

<!-- keep: everything below this line survives /harness-init refresh -->
## Team notes
