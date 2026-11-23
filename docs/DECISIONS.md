# Architecture decisions

Short records of durable decisions, newest first. One entry per decision.
Task history does not belong here.

## ADR-001: Panel is a separate Next.js project with server-side backend access
- Date: 2026-11-22
- Status: accepted (owner approved the spec on 2026-11-22; the detailed decisions W1 to W4 are in `../repara/docs/specs/2026-11-22-painel-gestor-web.md` and move here as they are implemented).
- Decision: the manager panel lives in its own repository `repara-web` (Next 16, TypeScript, Tailwind, npm). The browser never calls the backend; the Next server does.
- Consequences: backend credentials never reach the bundle; the panel needs its own contract file (`docs/API_CONTRACT.md`) and quality gates.
