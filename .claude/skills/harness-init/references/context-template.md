---
status: INITIALIZED
mode: brownfield            # or greenfield
generated: YYYY-MM-DD
packs: [stack-...]
---
# Project context

<!-- Dense and factual. Every fact has a path. Mark proposals as "Proposed" and greenfield plans as "Planned". Target: at most ~150 lines. -->

## Summary
One paragraph: what the system is, who uses it, and what this repository contains (and what lives elsewhere, e.g. "backend in another repo").

## Areas
| Area | Path | Stack (version) | Build / package tool | Pack |
|---|---|---|---|---|

## Architecture
Per area:
- Entry points: `path`
- Layout and layers, with real paths
- State and data flow
- Integration: HTTP client/server, persistence, auth/session (paths)
- Module boundaries and dependency direction

## Conventions to preserve
Naming, error handling, logging, dependency injection, styling/design tokens, i18n, test naming — each with an example path.

## Commands
| Area | Purpose | Command | Defined in |
|---|---|---|---|
| | install | | |
| | run | | |
| | format / lint / typecheck / test / build | | `.harness/quality.conf` |

## Testing
Frameworks, where tests live, fixtures/mocks, what is not covered.

## Environments and configuration
Config mechanism and environment variable NAMES (never values).

## Risks and known issues
Quality dry-run failures, tech debt, inconsistencies found.

## Unknowns and questions
Open items for the team or the API owner.

<!-- keep: everything below this line survives /harness-init refresh -->
## Team notes
