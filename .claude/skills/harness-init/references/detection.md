# Stack detection and command discovery

## Areas
An area is a directory with its own manifest or build. A single app is one area, `.`.
Monorepo markers: `pnpm-workspace.yaml`, `package.json#workspaces`, `turbo.json`, `nx.json`, `melos.yaml`, `settings.gradle(.kts)` with `include`, Maven `<modules>`.
Give areas short names: `app`, `mobile`, `web`, `api`.

## Signal → pack
| Signal | Pack |
|---|---|
| `pubspec.yaml` depending on the `flutter` SDK | `stack-flutter` |
| `pubspec.yaml` without Flutter (pure Dart) | draft `stack-dart` (Dart sections of `stack-flutter` apply) |
| `package.json` with a `next` dependency | `stack-nextjs` |
| `package.json` with React but no Next (Vite, CRA, Remix...) | draft `stack-react` (React/TS sections of `stack-nextjs` apply) |
| `pom.xml` / `build.gradle(.kts)` with the Spring Boot parent or plugin | `stack-spring` |
| Anything else (Go, Python, .NET, Kotlin/Android, Swift/iOS, Node API, ...) | draft `stack-<name>` from `pack-template.md` |

One repository can activate several packs (e.g. `stack-nextjs` + `stack-spring`).

## Toolchain pins
`.fvmrc` or `.fvm/fvm_config.json` (FVM: prefix Flutter/Dart commands with `fvm`), `.nvmrc`, `.node-version`, `engines` and `packageManager` in `package.json`, `.tool-versions` (asdf/mise), `.java-version`, `.sdkmanrc`, `<java.version>` or Gradle toolchains.

## Command discovery, in priority order
1. Commands the project already defines: `package.json` scripts, Makefile/Taskfile/justfile, configured Gradle/Maven plugins, `melos.yaml` scripts, CI workflow steps, README instructions.
2. Canonical commands of a tool, only when its config or dependency is present (e.g. `npx prettier --check .` only with a Prettier config or dependency; `spotless:check` only with the Spotless plugin configured).
3. Otherwise leave the check out and list it under Unknowns. Never invent script names.

When CI and local scripts differ, prefer CI's commands: CI is what gates merges.
Use wrappers (`./mvnw`, `./gradlew`) over global tools.

## Node package manager
`pnpm-lock.yaml` → pnpm, `yarn.lock` → yarn, `bun.lock` / `bun.lockb` → bun, `package-lock.json` → npm.
Use `<pm> run <script>` for scripts and `<pm> exec <bin>` (or `npx`) for binaries.

## Are dependencies installed?
- Node: `node_modules/` exists in the area (or the workspace root).
- Flutter/Dart: `.dart_tool/` exists.
- Java: the wrapper downloads itself; the JDK must be on PATH.

If not installed, the dry run reports NOT RUN. Tell the user the install command; don't run it without approval.

## quality.conf format
```
# area | dir | check | command
web | apps/web | lint | pnpm run lint
web | apps/web | format-file(*.ts,*.tsx) | pnpm exec prettier --write {file}
```
- `check` is one of: `format`, `lint`, `typecheck`, `test`, `build`, or `format-file(<globs>)`.
- `dir` is relative to the repository root. The command runs inside it.
- `format-file` rows are used only by the post-edit hook; `{file}` is replaced by the edited file's path.
- Rows run in file order. Put fast checks first.
