# Definition of Done

A change is complete only when every applicable item holds:

- [ ] Acceptance criteria are met and stated in the final report.
- [ ] Existing architecture, conventions, and API contract are respected.
- [ ] No speculative endpoint, field, auth flow, or business rule was introduced.
- [ ] Loading, empty, success, and failure states are handled where relevant.
- [ ] Accessibility and responsive behavior were considered (UI changes).
- [ ] Input validation and authorization are enforced server-side (API changes).
- [ ] Tests cover the new behavior and its important edge and error cases.
- [ ] Quality gates (`bash .claude/harness/quality.sh`) are PASS, or each non-PASS is explained.
- [ ] `git diff` was inspected; no unrelated changes.
- [ ] No secrets or personal data are exposed or logged.
- [ ] Reviewer findings are resolved or explicitly accepted by the user.
- [ ] Durable decisions recorded in `docs/DECISIONS.md`; contract changes in `docs/API_CONTRACT.md` (via contract-auditor).
- [ ] `docs/PROJECT_CONTEXT.md` reflects issues, risks, endpoints, and commands this change resolved or created.
- [ ] Medium review findings fixed, or recorded with the reason they were deferred.
- [ ] Final report lists changed files, commands actually run with outcomes, and remaining risks.

A check that was not run is **NOT RUN**, never PASS.
