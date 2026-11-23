#!/usr/bin/env bash
# PostToolUse hook (Edit|Write|MultiEdit): formats the edited file with the matching
# `format-file(<globs>)` row in .harness/quality.conf. Silent when nothing matches.
# Never blocks: exit 0 on success or no-op; exit 1 (non-blocking, shown to the user) if the formatter fails.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=hook-input.sh
. "$HERE/hook-input.sh"
# shellcheck source=../lib.sh
. "$HERE/../lib.sh"

ROOT="$(to_unix_path "${CLAUDE_PROJECT_DIR:-$(harness_root)}")"
CONF="$ROOT/.harness/quality.conf"
[ -f "$CONF" ] || exit 0

file="$(tool_input_field file_path)" || exit 0
[ -n "$file" ] || exit 0
file="$(to_unix_path "$file")"
case "$file" in /*) ;; *) file="$ROOT/$file" ;; esac
[ -f "$file" ] || exit 0

case "$file" in
  "$ROOT"/*) rel="${file#"$ROOT"/}" ;;
  *) exit 0 ;;   # outside the project
esac
base="${rel##*/}"

best_len=-1
best_dir=""
best_cmd=""
while IFS=$'\t' read -r _area dir check cmd; do
  case "$check" in format-file*) ;; *) continue ;; esac
  globs="*"
  case "$check" in
    'format-file('*')') globs="${check#format-file(}"; globs="${globs%)}" ;;
  esac
  # Directory match: "." matches everything; otherwise rel must be inside dir.
  d="${dir#./}"; d="${d%/}"
  if [ "$d" = "." ] || [ -z "$d" ]; then
    d=""; len=0
  else
    case "$rel" in "$d"/*) len=${#d} ;; *) continue ;; esac
  fi
  matched=0
  IFS=',' read -r -a patterns <<<"$globs"
  for p in "${patterns[@]}"; do
    p="$(trim "$p")"
    # shellcheck disable=SC2254
    case "$base" in $p) matched=1; break ;; esac
  done
  [ $matched -eq 1 ] || continue
  if [ "$len" -gt "$best_len" ]; then
    best_len=$len; best_dir="${d:-.}"; best_cmd="$cmd"
  fi
done <<<"$(read_conf_rows "$CONF")"

[ -n "$best_cmd" ] || exit 0

quoted="'${file//\'/\'\\\'\'}'"
run="${best_cmd//\{file\}/$quoted}"
if out="$(cd "$ROOT/$best_dir" && bash -c "$run" 2>&1)"; then
  exit 0
fi
echo "format-file hook: formatter failed for $rel" >&2
printf '%s\n' "$out" | tail -n 15 >&2
exit 1
