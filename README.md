# repara-web

Manager panel ("painel do servidor") of Repara, the urban-problem reporting service. Municipal staff work one queue of demandas, read the occurrences and photos, change a demanda's status with the official protocol, merge or split demandas, fix a category and decide the occurrences the system could not group (review). UI copy is pt-BR; code and docs are English.

This repository is only the panel (Next.js 16, React 19, TypeScript, Tailwind 4, npm). The citizen app is `../repara` (Flutter) and the backend is a separate Spring project. The browser never calls the backend: Next's server does (ADR-001).

**Current state.** The backend has no staff login and no panel routes yet, so the only mode that runs today is **demo**, which uses fictional data kept in memory. The demo is refused when `NODE_ENV=production`. The real adapters (task T15) wait for the backend. Nothing here has run against real data.

## Run it in demo mode

1. Install: `npm ci`.
2. Copy `.env.example` to `.env.local` and fill the variables (names only are listed in `.env.example`):
   - `PAINEL_MODO=demo`
   - `PAINEL_SESSION_SECRET`: a base64 secret of at least 32 bytes, for example the output of `openssl rand -base64 32`. Do not commit it.
   - `REPARA_API_BASE_URL`: not needed in demo mode.
   - `PAINEL_NOME_ORGAO`: optional agency name.
3. Start: `npm run dev`, then open <http://localhost:3000> (use `localhost`: the session cookie is `__Host-` and `Secure`, which browsers accept on `localhost` but not on another plain-http host).
4. Sign in with the documented demo credentials, shown on the login screen in demo mode: e-mail `gestor@demo.invalid`, password `senha-de-demonstracao` (fictional, defined in `src/server/demo/fixtures.ts`).

Demo state lives in the memory of the server process: a restart (or a second instance) starts again from the fixtures and ends every session.

All variables are server-only and must not use the `NEXT_PUBLIC_` prefix (that is a configuration error). An invalid configuration shows an error screen that names the variables, never their values.

## Tests and quality gates

| What | Command |
|---|---|
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` (`npx next typegen && npx tsc --noEmit`) |
| Tests (Vitest 4, Testing Library, jsdom; no network) | `npm test` |
| Build | `npm run build` |
| All gates (commands live in `.harness/quality.conf`, logs in `.harness/logs/`) | `bash .claude/harness/quality.sh` |

There is no formatter configured. There are no end-to-end tests yet.

## Where things are

- `src/app/`: thin routes (`/entrar`, `/demandas`, `/demandas/[id]`, `/revisao`, `/revisao/[ocorrenciaId]`, `/api/fotos/[id]`, `/sessao/expirada`).
- `src/features/<screen>/`: components, Server Actions, validation and tests per screen.
- `src/server/`: server-only code: configuration, backend client, sealed session and data access layer, ports and the isolated demo implementation.
- `src/ui/`, `src/lib/format/`: design system and formatting helpers.

## Documentation

- `AGENTS.md`, `CLAUDE.md`: rules for agents working in this repository.
- `docs/PROJECT_CONTEXT.md`: current state, architecture map, commands, risks and unknowns.
- `docs/DECISIONS.md`: architecture decisions (ADR-001 to ADR-009).
- `docs/API_CONTRACT.md`: the backend contract the panel needs. Every panel route is still a proposal.
- `docs/RELATORIO_DECISOES.md`: decisions taken in the autonomous sessions, with the reason and how to revert each (pt-BR).
- `src/server/session/README.md`: session, cookie and deploy notes. `src/server/painel/README.md`: ports, demo isolation, photo proxy and the requirements for the future HTTP adapter.
- Spec: `../repara/docs/specs/2026-11-22-painel-gestor-web.md` (in the mobile repository).
