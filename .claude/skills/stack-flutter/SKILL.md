---
name: stack-flutter
description: Flutter and Dart engineering pack — architecture, state, networking and errors, UI and accessibility, security, testing, and quality commands for Flutter apps. Use when working on Dart or Flutter code.
paths: ["**/*.dart", "**/pubspec.yaml", "**/analysis_options.yaml"]
user-invocable: false
---

# Stack pack: Flutter + Dart

## First, check versions and setup
- Read `pubspec.yaml` (`environment.sdk`, `environment.flutter`) and pins. `.fvmrc` or `.fvm/` means FVM: prefix commands with `fvm`.
- Use only language features the SDK constraint allows (sealed classes and patterns need Dart 3; dot shorthands need Dart 3.10+).
- Starting with Flutter 3.44, Material and Cupertino are moving out of the core SDK. Keep the imports the project already uses; check the release notes for its version before changing them.

## Architecture
- A coherent existing architecture wins over any default.
- Default for new code: feature-first. `lib/features/<feature>/{presentation,application,domain,data}`, shared code in `lib/core/`, bootstrap/routing/theme in `lib/app/`. Omit layers that add nothing.
- Dependency direction points inward: `domain` imports no Flutter widgets, HTTP clients, or JSON libraries.
- Repository interfaces only where they clarify a boundary or enable meaningful tests. No pass-through use-case classes.

## State
- Use the state library already present (Riverpod, Bloc, Provider, ...). If there is none, propose one; never add it silently.
- Model async state explicitly (sealed classes, `AsyncValue`, Bloc states), not loose booleans that allow impossible combinations.
- Scope state to its owner. Dispose controllers, streams, focus nodes, and subscriptions.
- No I/O or side effects in `build`.

## Networking and errors
- Reuse the existing HTTP client (dio or `package:http`). Centralize base URL, timeouts, headers, and interceptors.
- DTOs at the data boundary (manual or json_serializable/freezed, following the project), mapped to domain types where useful. Validate required fields; malformed JSON must not crash the app.
- Map failures to a typed hierarchy as defined by the API contract (no connection, timeout, cancelled, unauthorized, forbidden, not found, validation, rate limit, server, parse, unknown).
- No automatic retry of non-idempotent requests. Token refresh only per the documented flow, guarded against recursive loops in interceptors.
- Environment base URLs via `--dart-define` / `--dart-define-from-file`, non-secret values only. Everything in the binary is extractable.

## Security
- Persist tokens only if the auth design requires it, and then in `flutter_secure_storage` (or platform keystore), never in SharedPreferences.
- No `badCertificateCallback` bypass, no cleartext traffic, no logging of tokens or PII (including HTTP body logging in release builds).
- Request OS permissions just in time with a rationale. Validate deep-link parameters; restrict WebView JavaScript channels and file access.

## UI and accessibility
- Use theme tokens (`Theme.of(context)`, `ColorScheme`, `TextTheme`, project spacing constants) and the project's l10n for strings. No repeated hardcoded colors, sizes, or text.
- Handle safe areas, keyboard insets, small screens, landscape where relevant, and large text scaling (no fixed heights around text).
- Icon-only controls need `tooltip` or `semanticLabel`/`Semantics`. Touch targets at least 48x48. Logical focus order.
- `const` constructors where possible. `ListView.builder`/`GridView.builder` for unbounded lists. Keys when item identity matters. Split large widgets.
- Every async screen renders loading, empty, error (with retry when meaningful), and success.

## Testing
- Unit tests for domain logic, mappers, and error translation.
- Widget tests for visible behavior and each async state.
- Repository/client tests with mocked HTTP (`mocktail`/`mockito` or `http`'s `MockClient`, following the project) asserting method, path, headers, body, and mapping.
- `integration_test` for critical flows when the infrastructure exists. Golden tests only if the project already uses them.

## Code quality
- `analysis_options.yaml` is law. No `// ignore:` without a narrow, commented reason and approval.
- Avoid `dynamic`, `as` casts on untrusted data, `!` without an invariant, and `late` without a guarantee. Use `unawaited(...)` explicitly for intentional fire-and-forget.
- Generated files (`*.g.dart`, `*.freezed.dart`): regenerate with `dart run build_runner build --delete-conflicting-outputs`; never edit by hand.

## Quality gates (quality.conf rows; prefix with `fvm ` when FVM is used)
```
app | . | format | dart format --output=none --set-exit-if-changed .
app | . | lint   | flutter analyze
app | . | test   | flutter test
app | . | format-file(*.dart) | dart format {file}
```
If the project formats with different settings (e.g. excludes generated files or uses a custom line length via `analysis_options.yaml`), use its own command.

## Review checklist
- [ ] No HTTP, JSON parsing, or persistence inside widgets
- [ ] All async states rendered; raw exceptions never shown to users
- [ ] Overflow, text scaling, safe areas, and keyboard considered
- [ ] Controllers/streams disposed; no work in `build`
- [ ] No tokens/PII in logs; credentials in secure storage only
- [ ] Tests for new behavior and its error states
