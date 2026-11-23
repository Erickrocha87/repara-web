#!/usr/bin/env bash
# Harness selftest: runs harness commands headless (claude -p), one fresh session per task,
# commits after each task, and collects transcripts, per-model usage, and a final report.
#
# Usage: bash .claude/harness/selftest/run.sh [options]
#   --tasks FILE       task list (default: .claude/harness/selftest/tasks.example.conf)
#   --expected FILE    expected outcomes for the report (default: .claude/harness/selftest/expected.example.md)
#   --only id1,id2     run only these tasks
#   --skip id1,id2     skip these tasks
#   --model ALIAS      main-session model (default: sonnet)
#   --permission-mode M  permission mode for the headless sessions (default: bypassPermissions;
#                      the project's deny rules still apply in every mode). Use acceptEdits for a
#                      stricter run: commands outside selftest/settings.json are then denied.
#   --no-report        skip the final report session
#   --no-commit        don't commit after each task
#   --allow-dirty      run even with uncommitted changes
#   --base REF         run on a new branch selftest/<timestamp> created from REF (e.g. a tag with the
#                      app code + a freshly installed, uninitialized harness), overlaying the harness
#                      code (.claude/, AGENTS.md, CLAUDE.md) from the current commit. Non-destructive.
#
# Needs: claude (logged in), git, node, tar. Results: .harness/selftest/<timestamp>/ plus a .tgz.
set -u

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=../lib.sh
. "$HERE/../lib.sh"
ROOT="$(harness_root)"
cd "$ROOT" || exit 1

REL_HERE=".claude/harness/selftest"
TASKS="$REL_HERE/tasks.example.conf"
EXPECTED="$REL_HERE/expected.example.md"
ONLY=""; SKIP=""; MODEL="sonnet"; REPORT=1; COMMIT=1; ALLOW_DIRTY=0; PERM_MODE="bypassPermissions"; BASE_REF=""

while [ $# -gt 0 ]; do
  case "$1" in
    --tasks) TASKS="${2:-}"; shift 2 ;;
    --expected) EXPECTED="${2:-}"; shift 2 ;;
    --only) ONLY="${2:-}"; shift 2 ;;
    --skip) SKIP="${2:-}"; shift 2 ;;
    --model) MODEL="${2:-}"; shift 2 ;;
    --permission-mode) PERM_MODE="${2:-}"; shift 2 ;;
    --no-report) REPORT=0; shift ;;
    --no-commit) COMMIT=0; shift ;;
    --allow-dirty) ALLOW_DIRTY=1; shift ;;
    --base) BASE_REF="${2:-}"; shift 2 ;;
    -h|--help) sed -n '2,21p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; exit 64 ;;
  esac
done

need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing required tool: $1" >&2; exit 69; }; }
need claude; need git; need node; need tar

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || { echo "Not a git repository: $ROOT" >&2; exit 69; }
[ -f "$TASKS" ] || { echo "Task list not found: $TASKS" >&2; exit 66; }
if [ "$ALLOW_DIRTY" -eq 0 ] && [ -n "$(git status --porcelain)" ]; then
  echo "Working tree has uncommitted changes. Commit them first, or pass --allow-dirty." >&2
  exit 65
fi

# Preflight on the commit the run will use (the --base ref, or HEAD).
list_files() { if [ -n "$BASE_REF" ]; then git ls-tree -r --name-only "$BASE_REF"; else git ls-files; fi; }
if [ -n "$BASE_REF" ] && ! git rev-parse --verify --quiet "$BASE_REF^{commit}" >/dev/null; then
  echo "Unknown --base ref: $BASE_REF" >&2; exit 66
fi
MANIFEST_RE='(^|/)(package\.json|pom\.xml|build\.gradle(\.kts)?|pubspec\.yaml|go\.mod|pyproject\.toml|requirements\.txt|Cargo\.toml|[^/]+\.csproj|composer\.json|Gemfile)$'
MANIFESTS="$(list_files | grep -v -E '(^|/)(node_modules|\.next|target|build|dist)/' | grep -E "$MANIFEST_RE" | head -n 10)"
if [ -z "$MANIFESTS" ]; then
  echo "No tracked project manifest (package.json, pom.xml, build.gradle, pubspec.yaml, ...) on this commit${BASE_REF:+ (base $BASE_REF)}." >&2
  echo "The selftest needs the application source code committed. Check with: git ls-tree -r --name-only ${BASE_REF:-HEAD} | grep -E 'package.json|pom.xml'" >&2
  exit 66
fi
if [ -n "$BASE_REF" ] && ! git show "$BASE_REF:docs/PROJECT_CONTEXT.md" 2>/dev/null | grep -q 'NOT_INITIALIZED'; then
  echo "   WARNING: docs/PROJECT_CONTEXT.md on $BASE_REF is not the uninitialized template; init will run as a refresh, not from scratch." >&2
fi
TRACKED_JUNK="$(list_files | grep -E '(^|/)(node_modules|\.next|target)/' | head -n 3)"
if [ -n "$TRACKED_JUNK" ]; then
  echo "   WARNING: build output or dependencies are committed (e.g. $(printf '%s' "$TRACKED_JUNK" | head -n 1))." >&2
  echo "   Add node_modules/, .next/ and target/ to .gitignore and untrack them with 'git rm -r --cached <dir>'." >&2
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
if [ -n "$BASE_REF" ]; then
  git rev-parse --verify --quiet "$BASE_REF^{commit}" >/dev/null || { echo "Unknown --base ref: $BASE_REF" >&2; exit 66; }
  [ -z "$(git status --porcelain)" ] || { echo "--base needs a clean working tree." >&2; exit 65; }
  HARNESS_FROM="$(git rev-parse HEAD)"
  git switch -q -c "selftest/$STAMP" "$BASE_REF" || exit 1
  git checkout -q "$HARNESS_FROM" -- .claude AGENTS.md CLAUDE.md || exit 1
  if [ -n "$(git status --porcelain)" ]; then git add -A && git commit -q -m "selftest: harness overlay from ${HARNESS_FROM:0:8}"; fi
  echo "==> running on branch selftest/$STAMP (base $BASE_REF, harness from ${HARNESS_FROM:0:8})"
fi


in_list() { case ",$2," in *",$1,"*) return 0 ;; esac; return 1; }

BASE_DIR=".harness/selftest"
OUT="$BASE_DIR/$STAMP"
mkdir -p "$OUT"
[ -f "$BASE_DIR/.gitignore" ] || printf '*\n' >"$BASE_DIR/.gitignore"

START="$(git rev-parse HEAD)"
{
  echo "date: $(date)"
  echo "claude: $(claude --version 2>&1 | head -n 1)"
  echo "git: $(git --version)"
  echo "node: $(node --version)"
  echo "os: $(uname -a)"
  echo "start_commit: $START"
  echo "main_model: $MODEL"
  echo "permission_mode: $PERM_MODE"
  echo "tasks: $TASKS"
  [ -n "$BASE_REF" ] && echo "base: $BASE_REF (branch selftest/$STAMP)"
} >"$OUT/env.txt"
printf 'id\texit\tseconds\tcommit\tstatus\n' >"$OUT/runs.tsv"

# Git Bash (MSYS) rewrites command-line arguments that start with "/" into Windows paths when it
# calls native programs ("/feature" became "C:/Program Files/Git/feature"). The prompt is therefore
# sent on stdin, which is never converted. Do not export MSYS_NO_PATHCONV globally: the sessions
# inherit it, and then native git/node/mvn receive unconverted /c/... paths.

# Long Opus planning runs can leave the main session idle while it waits for subagents.
export CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS="${CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS:-2700000}"

resolve_prompt() { # resolve_prompt <raw>
  local p="$1" id c
  case "$p" in
    file:*) p="$(cat "${p#file:}")" || return 1 ;;
  esac
  p="${p//\{OUT\}/$OUT}"
  p="${p//\{START\}/$START}"
  p="${p//\{EXPECTED\}/$EXPECTED}"
  while [[ "$p" =~ \{AFTER:([A-Za-z0-9_.-]+)\} ]]; do
    id="${BASH_REMATCH[1]}"
    c="$(awk -F'\t' -v id="$id" '$1 == id { print $4 }' "$OUT/runs.tsv" | tail -n 1)"
    [ -n "$c" ] || c="$START"
    p="${p//\{AFTER:$id\}/$c}"
  done
  printf '%s' "$p"
}

run_claude() { # run_claude <id> <prompt>
  printf '%s' "$2" | claude -p \
    --model "$MODEL" \
    --output-format stream-json --verbose --forward-subagent-text \
    --permission-mode "$PERM_MODE" --permission-prompts none \
    --settings "$REL_HERE/settings.json" \
    >"$OUT/$1.jsonl" 2>"$OUT/$1.stderr.log"
}

# Deterministic hook checks: no model involved.
hook_check() { # hook_check <label> <expected-exit> <json> <script> [args...]
  local label="$1" expected="$2" json="$3" script="$4" rc
  shift 4
  printf '%s' "$json" | CLAUDE_PROJECT_DIR="$ROOT" bash "$script" "$@" >/dev/null 2>&1
  rc=$?
  if [ "$rc" = "$expected" ]; then echo "PASS  $label (exit $rc)"; else echo "FAIL  $label (exit $rc, expected $expected)"; fi
}
{
  G=".claude/harness/hooks/readonly-bash-guard.sh"
  W=".claude/harness/hooks/write-guard.sh"
  hook_check "reviewer guard blocks git stash"        2 '{"tool_input":{"command":"git stash"}}' "$G"
  hook_check "reviewer guard blocks rm -rf"           2 '{"tool_input":{"command":"rm -rf build"}}' "$G"
  hook_check "reviewer guard blocks redirection"      2 '{"tool_input":{"command":"git diff > out.patch"}}' "$G"
  hook_check "reviewer guard allows git diff"         0 '{"tool_input":{"command":"git diff --stat HEAD"}}' "$G"
  hook_check "reviewer guard allows cd + git log"     0 '{"tool_input":{"command":"cd apps && git log -3 --oneline"}}' "$G"
  hook_check "planner guard blocks root file"         2 '{"tool_input":{"file_path":"planner-probe.txt"}}' "$W" "docs/specs/*.md"
  hook_check "planner guard allows docs/specs/x.md"   0 '{"tool_input":{"file_path":"docs/specs/x.md"}}' "$W" "docs/specs/*.md"
  hook_check "planner guard blocks ../ escape"        2 '{"tool_input":{"file_path":"docs/specs/../../x.md"}}' "$W" "docs/specs/*.md"
  hook_check "auditor guard blocks README.md"         2 '{"tool_input":{"file_path":"README.md"}}' "$W" "docs/API_CONTRACT.md"
  hook_check "auditor guard allows API_CONTRACT.md"   0 '{"tool_input":{"file_path":"docs/API_CONTRACT.md"}}' "$W" "docs/API_CONTRACT.md"
} >"$OUT/hooks-check.txt"
echo "==> hook checks: $(grep -c '^PASS' "$OUT/hooks-check.txt") PASS, $(grep -c '^FAIL' "$OUT/hooks-check.txt") FAIL (see $OUT/hooks-check.txt)"

TOTAL_START=$SECONDS
while IFS= read -r line || [ -n "$line" ]; do
  line="${line%$'\r'}"
  case "$(trim "$line")" in ''|'#'*) continue ;; esac
  IFS='|' read -r id raw <<<"$line"
  id="$(trim "$id")"; raw="$(trim "${raw:-}")"
  [ -n "$id" ] && [ -n "$raw" ] || { echo "Skipping malformed task line: $line" >&2; continue; }
  if [ -n "$ONLY" ] && ! in_list "$id" "$ONLY"; then continue; fi
  if [ -n "$SKIP" ] && in_list "$id" "$SKIP"; then continue; fi

  case "$raw" in
    '!'*)
      shell_cmd="$(resolve_prompt "${raw#!}")"
      echo "==> [$id] $(date +%H:%M:%S) shell: $shell_cmd"
      t0=$SECONDS
      bash -c "$shell_cmd" >"$OUT/$id.shell.log" 2>&1
      rc=$?
      secs=$((SECONDS - t0))
      if [ "$COMMIT" -eq 1 ] && [ -n "$(git status --porcelain)" ]; then git add -A && git commit -q -m "selftest: $id"; fi
      printf '%s\t%s\t%s\t%s\t%s\n' "$id" "$rc" "$secs" "$(git rev-parse HEAD)" "shell" >>"$OUT/runs.tsv"
      echo "<== [$id] exit $rc in ${secs}s (log: $OUT/$id.shell.log)"
      continue
      ;;
  esac
  prompt="$(resolve_prompt "$raw")" || { echo "Could not read prompt for $id" >&2; continue; }
  printf '%s\n' "$prompt" >"$OUT/$id.prompt.txt"
  echo "==> [$id] $(date +%H:%M:%S) running (transcript: $OUT/$id.jsonl)"
  t0=$SECONDS
  run_claude "$id" "$prompt"
  rc=$?
  secs=$((SECONDS - t0))

  status="$(node -e '
    const lines = require("fs").readFileSync(process.argv[1], "utf8").split(/\r?\n/);
    let r = "";
    for (const l of lines) { try { const e = JSON.parse(l); if (e.type === "result") r = String(e.result || ""); } catch {} }
    const m = r.match(/Status:\s*\**\s*(DONE|INCOMPLETE|BLOCKED)/i);
    console.log(m ? m[1].toUpperCase() : "-");' "$OUT/$id.jsonl" 2>/dev/null)"
  [ -n "$status" ] || status="-"

  if [ "$COMMIT" -eq 1 ] && [ -n "$(git status --porcelain)" ]; then
    label="selftest: $id"
    case "$status" in INCOMPLETE|BLOCKED) label="selftest: $id ($status)" ;; esac
    git add -A && git commit -q -m "$label" || echo "   commit failed for $id" >&2
  fi
  commit="$(git rev-parse HEAD)"
  printf '%s\t%s\t%s\t%s\t%s\n' "$id" "$rc" "$secs" "$commit" "$status" >>"$OUT/runs.tsv"
  echo "<== [$id] exit $rc in ${secs}s, status $status, HEAD ${commit:0:8}"

  if [ -z "${PLUGINS_CHECKED:-}" ]; then
    PLUGINS_CHECKED=1
    plugins="$(node -e '
      const lines = require("fs").readFileSync(process.argv[1], "utf8").split(/\r?\n/);
      for (const l of lines) { try { const e = JSON.parse(l);
        if (e.type === "system" && e.subtype === "init") { console.log((e.plugins || []).map(p => p.name || p).join(", ")); break; }
      } catch {} }' "$OUT/$id.jsonl" 2>/dev/null)"
    if [ -n "$plugins" ]; then
      echo "   WARNING: plugins loaded in the headless sessions: $plugins"
      echo "   Plugins with their own planning/execution workflows can change the results. Disable them with /plugin for a clean run."
    fi
  fi

  case "$raw" in
    /harness-init*)
      if grep -q 'NOT_INITIALIZED' docs/PROJECT_CONTEXT.md 2>/dev/null; then
        echo "   init did not initialize the project (see $OUT/$id.jsonl). Skipping the remaining tasks."
        break
      fi
      ;;
  esac
done <"$TASKS"

echo "==> summarizing"
node "$REL_HERE/summarize.mjs" "$OUT" >"$OUT/summary.md" 2>"$OUT/summarize.stderr.log" \
  || echo "   summarize failed; see $OUT/summarize.stderr.log" >&2

git log --stat "$START..HEAD" >"$OUT/git-log.txt" 2>/dev/null || true
mkdir -p "$OUT/snapshot"
cp -r docs "$OUT/snapshot/" 2>/dev/null || true
cp .harness/quality.conf "$OUT/snapshot/" 2>/dev/null || true
cp -r .claude/agents "$OUT/snapshot/" 2>/dev/null || true
find . -name CLAUDE.md -not -path './node_modules/*' -not -path '*/node_modules/*' -not -path './.git/*' \
  >"$OUT/snapshot/claude-md-files.txt" 2>/dev/null || true

if [ "$REPORT" -eq 1 ] && [ -f "$REL_HERE/prompts/report.md" ]; then
  echo "==> [report] $(date +%H:%M:%S) writing $OUT/REPORT.md"
  prompt="$(resolve_prompt "file:$REL_HERE/prompts/report.md")"
  printf '%s\n' "$prompt" >"$OUT/report.prompt.txt"
  run_claude "report" "$prompt"
  echo "<== [report] exit $?"
fi

ARCHIVE="$BASE_DIR/selftest-$STAMP.tgz"
tar -czf "$ARCHIVE" -C "$BASE_DIR" "$STAMP"
echo
echo "Done in $((SECONDS - TOTAL_START))s."
echo "Results: $OUT"
echo "Archive: $ARCHIVE"
[ -n "$BASE_REF" ] && echo "Branch: selftest/$STAMP (go back with: git switch -)"
[ -f "$OUT/summary.md" ] && sed -n '1,40p' "$OUT/summary.md"
