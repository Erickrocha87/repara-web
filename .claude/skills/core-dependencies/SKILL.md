---
name: core-dependencies
description: Dependency hygiene — when and how to propose adding, upgrading, or removing packages. Use before touching any manifest (pubspec.yaml, package.json, pom.xml, build.gradle).
user-invocable: false
---

# Dependency hygiene

Before proposing a package:
1. Check whether the language/framework or an existing dependency already solves the need.
2. Check compatibility with the project's language, framework, and runtime versions.
3. Check maintenance activity, license, platform support, transitive weight, and known vulnerabilities.
4. State why it is needed and the alternatives considered.
5. Ask for approval. Adding, removing, or upgrading dependencies always requires it.

Rules:
- Use the project's package manager and wrapper only; never mix managers.
- No blanket upgrades (`pub upgrade`, `npm update`, version bumps across the board).
- Applications commit their lockfiles; do not hand-edit them.
- Read breaking-change notes for major upgrades and list required code changes.
- Code generators added with a dependency must be documented in `docs/PROJECT_CONTEXT.md`.
