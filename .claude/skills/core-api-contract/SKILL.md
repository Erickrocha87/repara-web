---
name: core-api-contract
description: Rules for working with API contracts from both sides — consuming an external API (never guess) and providing one (never break it). Use whenever code calls or serves an HTTP/GraphQL/RPC API.
user-invocable: false
---

# API contract discipline

## Evidence
- Sources, in order of authority: spec files (OpenAPI, GraphQL schema, proto) → server source code → `docs/API_CONTRACT.md` entries with a source → client usage (weakest).
- Cite sources as `path` plus symbol (`AccountController#deposit`, `AccountDto.balance`), not line numbers: lines go stale with every edit. Use line numbers only in one-off reports.
- Undocumented route, field, status, header, or auth step = UNKNOWN. Stop and ask; record the question in `docs/API_CONTRACT.md`.

## As a consumer
- Centralize base URL, timeouts, headers, auth, and serialization in one client layer.
- Typed DTOs at the boundary, mapped to domain types where useful. Validate required fields; tolerate unknown fields; malformed responses must not crash.
- Map failures to typed categories only as the contract defines them: connectivity, timeout, cancelled, unauthorized, forbidden, not found, conflict, validation, rate limit, server, parse, unknown.
- Explicit timeouts. No automatic retry of non-idempotent requests. Refresh tokens only per the documented flow; no recursive refresh loops.
- Tests use mocked HTTP and assert method, path, headers, body, and mapping.

## As a provider
- The published contract is a promise. Breaking changes (removed or renamed fields, changed types or status codes, new required inputs) need versioning or a migration plan and explicit approval.
- Update the spec in the same change as the code.
- Validate every input; return a consistent error envelope with correct status codes.
- Contract tests assert JSON field names, types, and error bodies.

## Both
- Dates and times: explicit format and timezone. Money: never floating point.
- Pagination, sorting, and filtering semantics documented and bounded.
