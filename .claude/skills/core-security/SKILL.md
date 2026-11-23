---
name: core-security
description: Stack-agnostic application security and privacy rules — secrets, authentication and authorization, input handling, transport, logging, and dependencies. Use when code touches auth, user data, storage, external calls, or configuration.
user-invocable: false
---

# Security and privacy

## Secrets
- Never embed API keys, private keys, passwords, signing material, or backend secrets in source, assets, or client builds. Anything shipped to a browser or mobile device is public.
- Configuration via environment or a secret manager; commit only variable names and examples (`.env.example`).

## Authentication and sessions
- Follow the documented auth protocol exactly; never invent refresh or logout endpoints.
- Store credentials only where the platform provides protection (httpOnly secure cookies, OS keystore/secure storage). Never in localStorage or plain preferences.
- Logout invalidates server-side state when the protocol supports it; avoid refresh loops.

## Authorization
- Enforced on the server for every operation, including object-level ownership checks (prevent IDOR).
- Client-side checks are UX only, never security.

## Input and output
- Treat all external input (requests, API responses, files, deep links, env) as untrusted: validate shape and limits at the boundary.
- Parameterized queries only; no string-built SQL, shell commands, or file paths from input.
- Encode output for its context; avoid raw HTML injection.
- Error responses never expose stack traces, SQL, or internal identifiers.

## Transport
- TLS everywhere; never disable certificate validation or allow cleartext as a shortcut.
- CORS explicit and minimal; CSRF protection when cookies authenticate.

## Logging and data
- Never log credentials, tokens, cookies, full payloads with personal data, or documents. Mask identifiers when required.
- Collect and retain the minimum personal data needed.

## Dependencies
- New dependencies need justification, a maintenance and license check, and approval.
- Do not pin to unknown forks or install from untrusted sources.
