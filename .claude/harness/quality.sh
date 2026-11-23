#!/usr/bin/env bash
# Runs the quality gates declared in .harness/quality.conf.
#
# Usage: bash .claude/harness/quality.sh [--area NAME] [--only c1,c2] [--skip c1,c2]
#   checks: format, lint, typecheck, test, build, whitespace (git diff --check)
#
# Exit codes: 0 PASS (known baseline failures allowed) | 1 new FAIL | 2 no FAIL but something NOT RUN | 3 not configured
# Known pre-existing failures: .harness/quality.baseline, one "area/check  # reason" per line.
set -u

# shellcheck source=lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

ROOT="$(harness_root)"
CONF="$ROOT/.harness/quality.conf"
BASELINE="$ROOT/.harness/quality.baseline"
LOG_DIR="$ROOT/.harness/logs"

AREA_FILTER=""
ONLY=""
SKIP=""
while [ $# -gt 0 ]; do
  case "$1" in
    --area) AREA_FILTER="${2:-}"; shift 2 ;;
    --area=*) AREA_FILTER="${1#*=}"; shift ;;
    --only) ONLY="${2:-}"; shift 2 ;;
    --only=*) ONLY="${1#*=}"; shift ;;
    --skip) SKIP="${2:-}"; shift 2 ;;
    --skip=*) SKIP="${1#*=}"; shift ;;
    -h|--help) sed -n '2,8p' "${BASH_SOURCE[0]}"; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; exit 64 ;;
  esac
done

in_list() { # in_list <item> <comma-list>
  case ",$2," in *",$1,"*) return 0 ;; esac
  return 1
}

selected() { # selected <check>
  if [ -n "$ONLY" ] && ! in_list "$1" "$ONLY"; then return 1; fi
  if [ -n "$SKIP" ] && in_list "$1" "$SKIP"; then return 1; fi
  return 0
}

mkdir -p "$LOG_DIR"
[ -f "$LOG_DIR/.gitignore" ] || printf '*\n' >"$LOG_DIR/.gitignore"

RESULTS=()
FAILS=0
NOTRUN=0
KNOWN=0
FIXED=0

# baseline_reason <area> <check>: prints the reason when "area/check" is a known pre-existing failure.
baseline_reason() {
  [ -f "$BASELINE" ] || return 1
  local line key reason
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$(trim "$line")" in ''|'#'*) continue ;; esac
    key="$(trim "${line%%#*}")"
    reason="$(trim "${line#*#}")"
    [ "$reason" = "$line" ] && reason="known failure"
    if [ "$key" = "$1/$2" ]; then printf '%s' "$reason"; return 0; fi
  done <"$BASELINE"
  return 1
}
RAN_ANY=0

record() { # record <status> <area> <check> <seconds> <note>
  local t="-"
  [ "$4" = "-" ] || t="${4}s"
  RESULTS+=("$(printf '%-8s %-10s %-11s %6s  %s' "$1" "$2" "$3" "$t" "$5")")
  case "$1" in
    FAIL) FAILS=$((FAILS + 1)) ;;
    "NOT RUN") NOTRUN=$((NOTRUN + 1)) ;;
    KNOWN) KNOWN=$((KNOWN + 1)) ;;
  esac
}

# missing_reason <dir> <command>: prints a reason when the command cannot run; empty otherwise.
missing_reason() {
  local dir="$1" cmd="$2" tok
  local -a words
  set -f
  read -r -a words <<<"$cmd"
  set +f
  for tok in "${words[@]}"; do
    case "$tok" in *=*) continue ;; *) break ;; esac   # skip leading VAR=value
  done
  case "$tok" in
    */*) [ -e "$ROOT/$dir/$tok" ] || { echo "not found: $tok"; return; } ;;
    *) command -v "$tok" >/dev/null 2>&1 || { echo "tool not on PATH: $tok"; return; } ;;
  esac
  case "$tok" in
    npm|npx|pnpm|yarn|bun|bunx)
      # Workspaces may hoist node_modules to the repository root.
      if [ -f "$ROOT/$dir/package.json" ] && [ ! -d "$ROOT/$dir/node_modules" ] && [ ! -d "$ROOT/node_modules" ]; then
        echo "dependencies not installed (node_modules missing)"
      fi
      ;;
  esac
}

# missing_tool_in_log <exit-code> <log>: succeeds (and prints the evidence) when the failure means a
# tool or dependency is not installed, rather than a real check failure.
missing_tool_in_log() {
  local rc="$1" log="$2" hit
  hit="$(grep -m1 -E "command not found|is not recognized as an internal or external command|is not recognized as a command|not the tsc command you are looking for|Cannot find module '(eslint|vitest|jest|next|typescript|prettier)|could not determine executable to run|JAVA_HOME is not set" "$log" 2>/dev/null)"
  if [ -n "$hit" ]; then printf '%s' "$(trim "$hit" | cut -c1-120)"; return 0; fi
  if [ "$rc" -eq 127 ]; then printf 'exit 127'; return 0; fi
  return 1
}

run_check() { # run_check <area> <dir> <check> <command>
  local area="$1" dir="$2" check="$3" cmd="$4" reason log start rc secs
  RAN_ANY=1
  if [ ! -d "$ROOT/$dir" ]; then
    record "NOT RUN" "$area" "$check" "-" "directory not found: $dir"
    return
  fi
  reason="$(missing_reason "$dir" "$cmd")"
  if [ -n "$reason" ]; then
    record "NOT RUN" "$area" "$check" "-" "$reason"
    return
  fi
  log="$LOG_DIR/${area}-${check}.log"
  echo "==> [$area] $check: $cmd"
  start=$SECONDS
  ( cd "$ROOT/$dir" && bash -c "$cmd" ) >"$log" 2>&1
  rc=$?
  secs=$((SECONDS - start))
  if [ $rc -eq 0 ]; then
    if baseline_reason "$area" "$check" >/dev/null; then
      FIXED=$((FIXED + 1))
      record "PASS" "$area" "$check" "$secs" "now passes: remove $area/$check from .harness/quality.baseline"
    else
      record "PASS" "$area" "$check" "$secs" "$cmd"
    fi
  elif [ "$rc" -ne 127 ] && reason="$(baseline_reason "$area" "$check")" && ! missing_tool_in_log "$rc" "$log" >/dev/null; then
    record "KNOWN" "$area" "$check" "$secs" "known baseline failure ($reason) — log: .harness/logs/${area}-${check}.log"
  elif missing="$(missing_tool_in_log "$rc" "$log")"; then
    record "NOT RUN" "$area" "$check" "$secs" "tool or dependency missing: $missing (install dependencies, then re-run)"
  else
    record "FAIL" "$area" "$check" "$secs" "exit $rc — log: .harness/logs/${area}-${check}.log"
    echo "---- last 30 lines of $log ----"
    tail -n 30 "$log"
    echo "----"
  fi
}

ROWS="$(read_conf_rows "$CONF")"
if [ -z "$ROWS" ]; then
  echo "NOT CONFIGURED: $CONF has no checks. Run /harness-init in Claude Code." >&2
  exit 3
fi

while IFS=$'\t' read -r area dir check cmd; do
  case "$check" in format-file*) continue ;; esac
  if [ -n "$AREA_FILTER" ] && [ "$area" != "$AREA_FILTER" ]; then continue; fi
  selected "$check" || continue
  run_check "$area" "$dir" "$check" "$cmd"
done <<<"$ROWS"

# Built-in: whitespace errors in uncommitted changes.
if selected whitespace && [ -z "$AREA_FILTER" ]; then
  RAN_ANY=1
  if (cd "$ROOT" && git rev-parse --is-inside-work-tree) >/dev/null 2>&1; then
    log="$LOG_DIR/repo-whitespace.log"
    if (cd "$ROOT" && git diff --check && git diff --cached --check) >"$log" 2>&1; then
      record "PASS" "repo" "whitespace" "0" "git diff --check (staged + unstaged)"
    else
      record "FAIL" "repo" "whitespace" "0" "log: .harness/logs/repo-whitespace.log"
      tail -n 30 "$log"
    fi
  else
    record "NOT RUN" "repo" "whitespace" "-" "not a git repository"
  fi
fi

if [ "$RAN_ANY" -eq 0 ]; then
  echo "No checks matched the given filters." >&2
  exit 3
fi

echo
echo "== Quality gates =="
printf '%-8s %-10s %-11s %6s  %s\n' "RESULT" "AREA" "CHECK" "TIME" "DETAIL"
printf '%s\n' "${RESULTS[@]}"
echo

[ "$FIXED" -gt 0 ] && echo "Note: baseline entries now passing: $FIXED. Remove them from .harness/quality.baseline."
if [ "$FAILS" -gt 0 ]; then
  echo "QUALITY GATES: FAIL ($FAILS new failure(s), $KNOWN known, $NOTRUN not run)"
  exit 1
elif [ "$NOTRUN" -gt 0 ]; then
  echo "QUALITY GATES: INCOMPLETE ($NOTRUN not run, $KNOWN known)"
  exit 2
elif [ "$KNOWN" -gt 0 ]; then
  echo "QUALITY GATES: PASS with $KNOWN known baseline failure(s) (.harness/quality.baseline)"
  exit 0
fi
echo "QUALITY GATES: PASS"
exit 0
