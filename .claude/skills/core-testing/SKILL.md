---
name: core-testing
description: Stack-agnostic testing strategy — what to test at each level, how to mock boundaries, regression tests, and evidence rules. Use when writing, reviewing, or running tests.
user-invocable: false
---

# Testing strategy

## What to test
- **Unit**: pure logic, validators, mappers, error translation, state transitions.
- **Boundary** (repository/client/controller): mocked or faked I/O; assert method, path, headers, payload, status mapping, and error mapping against the documented contract.
- **UI/component**: user-visible behavior and every async state (loading, empty, error, success). Query by role, label, or semantics, not internal structure.
- **Integration/E2E**: critical flows only, when the infrastructure exists.

## How
- Deterministic and isolated: no real network, clock, randomness, or shared state without control. Never call production or shared environments from tests.
- Mock at the boundary you own (HTTP adapter, repository), not deep internals.
- One behavior per test; descriptive names; arrange/act/assert.
- Test error and edge cases, not only the happy path: empty input, nulls, limits, timeouts, unauthorized, malformed payloads.
- Bug fix → regression test that fails before the fix.
- Each test must fail if the behavior it targets is removed. Watch concurrency, retry, and error-path tests whose assertions also hold when the target branch never runs.
- Follow the project's existing test frameworks, helpers, and folder layout.

## Never
- Delete, skip, or weaken tests or assertions to get green without explicit approval and a written reason.
- Assert implementation details that block safe refactoring.
- Claim a test passed without running it in this session.
