#!/usr/bin/env bash
# PreToolUse hook for agents that may write only specific files (planner, contract-auditor).
# Usage in agent frontmatter: bash ".../write-guard.sh" "docs/specs/*.md" ["other/pattern" ...]
# Patterns are shell globs relative to the repository root ("*" also matches "/").
# Exit 2 blocks the call and tells the agent why.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=hook-input.sh
. "$HERE/hook-input.sh"
# shellcheck source=../lib.sh
. "$HERE/../lib.sh"

ALLOWED="$*"
block() {
  echo "Blocked by write guard: $1. This agent may only write: ${ALLOWED:-nothing}." >&2
  exit 2
}

[ $# -gt 0 ] || block "no allowed paths configured"

ROOT="$(to_unix_path "${CLAUDE_PROJECT_DIR:-$(harness_root)}")"
file="$(tool_input_field file_path)" || block "could not parse the tool input (install jq, perl, python3, or node)"
[ -n "$file" ] || block "no file_path in the tool input"
file="$(to_unix_path "$file")"
case "$file" in /*) ;; *) file="$ROOT/$file" ;; esac

case "$file" in
  *'/../'*|*'/./'*) block "relative path segments are not allowed" ;;
esac
case "$file" in
  "$ROOT"/*) rel="${file#"$ROOT"/}" ;;
  *) block "'$file' is outside the project" ;;
esac

for pattern in "$@"; do
  # shellcheck disable=SC2254
  case "$rel" in $pattern) exit 0 ;; esac
done
block "'$rel' is not an allowed path"
