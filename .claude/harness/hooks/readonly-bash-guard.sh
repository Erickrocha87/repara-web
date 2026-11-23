#!/usr/bin/env bash
# PreToolUse hook for read-only agents (reviewer, security-reviewer).
# Allows only inspection commands; exit 2 blocks the call and tells the agent why.
# Best-effort guard: it narrows what a read-only agent can do; it is not a sandbox.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=hook-input.sh
. "$HERE/hook-input.sh"
# shellcheck source=../lib.sh
. "$HERE/../lib.sh"

ALLOWED_HELP="git diff/log/show/status/blame/ls-files/ls-tree/cat-file/rev-parse/merge-base/grep, cd, ls, cat, head, tail, wc, grep, rg, find (no -exec/-delete), tree, pwd, echo, stat, file, sort, uniq, cut, diff"

block() {
  echo "Blocked by read-only guard: $1. Allowed: $ALLOWED_HELP." >&2
  exit 2
}

cmd="$(tool_input_field command)" || block "could not parse the command (install jq, perl, python3, or node)"
[ -n "$cmd" ] || exit 0

# Harmless stderr redirections are allowed; any other redirection or substitution is not.
c="$cmd"
c="${c//2>\/dev\/null/}"
c="${c//2>&1/}"
case "$c" in
  *'$('*|*'`'*|*'>'*|*'<('*|*'<<'*) block "redirection or command substitution is not allowed" ;;
esac
case "$c" in
  *$'\n'*) block "multi-line commands are not allowed" ;;
esac

# Split on command separators and check every segment.
c="${c//&&/;}"
c="${c//||/;}"
c="${c//|/;}"
c="${c//&/;}"
IFS=';' read -r -a segments <<<"$c"

for seg in "${segments[@]}"; do
  seg="$(trim "$seg")"
  [ -n "$seg" ] || continue
  set -f
  read -r -a w <<<"$seg"
  set +f
  case "${w[0]}" in
    git)
      i=1
      while [ $i -lt ${#w[@]} ]; do
        case "${w[$i]}" in
          --no-pager|-P) i=$((i + 1)) ;;
          -C) i=$((i + 2)) ;;
          *) break ;;
        esac
      done
      sub="${w[$i]:-}"
      case "$sub" in
        diff|log|show|status|blame|ls-files|ls-tree|cat-file|rev-parse|merge-base|grep|shortlog|describe) ;;
        *) block "git $sub is not an inspection command" ;;
      esac
      case " $seg " in *" --output"*|*" --ext-diff"*) block "git output/ext-diff options are not allowed" ;; esac
      ;;
    find)
      case " $seg " in
        *" -exec"*|*" -delete"*|*" -ok"*|*" -fprint"*|*" -fls"*) block "find actions are not allowed" ;;
      esac
      ;;
    rg)
      case " $seg " in *" --pre"*) block "rg --pre is not allowed" ;; esac
      ;;
    cd|ls|cat|head|tail|wc|grep|egrep|fgrep|tree|pwd|echo|stat|file|sort|uniq|cut|diff|basename|dirname|realpath|true) ;;
    *) block "'${w[0]}' is not an inspection command" ;;
  esac
done

exit 0
