#!/usr/bin/env bash
# Shared helpers for the harness scripts. Source it; do not execute it.

# trim <string>: strip leading and trailing whitespace.
trim() {
  local s="$1"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "$s"
}

# to_unix_path <path>: backslashes to slashes; on Git Bash/Cygwin, C:/x -> /c/x.
to_unix_path() {
  local p="${1//\\//}"
  if command -v cygpath >/dev/null 2>&1; then
    p="$(cygpath -u "$p" 2>/dev/null || printf '%s' "$p")"
  fi
  printf '%s' "$p"
}

# harness_root: repository root (two levels above .claude/harness).
harness_root() {
  local here
  here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  (cd "$here/../.." && pwd)
}

# read_conf_rows <conf>: prints "area<TAB>dir<TAB>check<TAB>command" for each data row.
read_conf_rows() {
  local conf="$1" line area dir check cmd
  [ -f "$conf" ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$(trim "$line")" in ''|'#'*) continue ;; esac
    IFS='|' read -r area dir check cmd <<<"$line"
    area="$(trim "$area")"; dir="$(trim "${dir:-}")"; check="$(trim "${check:-}")"; cmd="$(trim "${cmd:-}")"
    if [ -z "$area" ] || [ -z "$dir" ] || [ -z "$check" ] || [ -z "$cmd" ]; then
      echo "quality.conf: ignoring malformed row: $line" >&2
      continue
    fi
    printf '%s\t%s\t%s\t%s\n' "$area" "$dir" "$check" "$cmd"
  done <"$conf"
}
