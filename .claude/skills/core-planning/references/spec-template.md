---
title: <short title>
status: draft            # draft | needs-input | approved | in-progress | done | abandoned
approved-by:             # user | auto
level: L                 # S | M | L
created: YYYY-MM-DD
areas: [<area>, ...]
---
# <Title>

## Summary
Two or three sentences: what changes for whom, and why.

## Complexity
| Logic | Blast radius | Novelty | Sensitivity | Ambiguity | Verification | Total | Level |
|---|---|---|---|---|---|---|---|
| 0–2 | 0–2 | 0–2 | 0–2 | 0–2 | 0–2 | n | S/M/L |

Rationale: one line per dimension that scored above 0, about what the change does (not file count).

## Context
- Relevant code: `path` — role, for each important file
- Contract facts used (with source)
- Constraints and conventions that apply

## Acceptance criteria
- **AC-1**: Given ..., when ..., then ...
- **AC-2**: ...

## Out of scope
- ...

## Design
- Approach, and the data/control flow through the existing layers
- New or changed types, endpoints, state, and screens (only those documented or approved)
- Alternatives considered (only when the choice was open) and why this one

## Tasks
| ID | Title | Files | ACs | Depends on | Level | Model | Done when |
|---|---|---|---|---|---|---|---|
| T1 | | | AC-1 | — | S | haiku | |
| T2 | | | AC-1, AC-2 | T1 | M | sonnet | |

## Test plan
- Unit, integration/component, E2E/manual — which ACs each covers

## Risks and mitigations
- ...

## Rollout (if applicable)
- Migrations, feature flags, compatibility, ordering across services

## Assumptions
<!-- Required in --auto mode: each assumption that replaced a blocking question, with its rationale. -->
- ...

## Open questions
| # | Question | Blocking? | Owner | Answer |
|---|---|---|---|---|

## Progress
<!-- The orchestrator updates this: task status, model used, escalations, gate results. -->
