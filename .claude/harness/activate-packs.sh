#!/usr/bin/env bash
# Sets which stack packs (skills named stack-*) are preloaded into the harness agents.
#
# Usage:
#   bash .claude/harness/activate-packs.sh stack-flutter stack-spring   # replace active packs
#   bash .claude/harness/activate-packs.sh --list                       # show current state
#   bash .claude/harness/activate-packs.sh --none                       # remove all packs
#
# Agents updated: planner, implementer, reviewer, security-reviewer, contract-auditor.
# Core skills listed in each agent's `skills: [...]` line are kept; only stack-* entries change.
set -eu

# shellcheck source=lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

ROOT="$(harness_root)"
AGENTS_DIR="$ROOT/.claude/agents"
SKILLS_DIR="$ROOT/.claude/skills"
PACK_AGENTS="planner implementer reviewer security-reviewer contract-auditor"

list() {
  local a f
  echo "Available packs:"
  for f in "$SKILLS_DIR"/stack-*/SKILL.md; do
    [ -f "$f" ] || continue
    a="$(basename "$(dirname "$f")")"
    if grep -qi '^Status: DRAFT' "$f"; then echo "  $a (draft)"; else echo "  $a"; fi
  done
  echo "Agents:"
  for a in $PACK_AGENTS; do
    printf '  %-18s %s\n' "$a" "$(grep -m1 '^skills:' "$AGENTS_DIR/$a.md" 2>/dev/null || echo '(no skills line)')"
  done
}

if [ $# -eq 0 ]; then
  sed -n '2,9p' "${BASH_SOURCE[0]}"
  exit 64
fi

case "$1" in
  --list) list; exit 0 ;;
  --none) PACKS="" ;;
  -*) echo "Unknown option: $1" >&2; exit 64 ;;
  *)
    PACKS=""
    for p in "$@"; do
      case "$p" in
        stack-*) ;;
        *) echo "Pack names must start with 'stack-': $p" >&2; exit 65 ;;
      esac
      if [ ! -f "$SKILLS_DIR/$p/SKILL.md" ]; then
        echo "Pack not found: .claude/skills/$p/SKILL.md" >&2
        exit 66
      fi
      PACKS="${PACKS:+$PACKS,}$p"
    done
    ;;
esac

for a in $PACK_AGENTS; do
  f="$AGENTS_DIR/$a.md"
  if [ ! -f "$f" ]; then
    echo "Agent file missing: $f" >&2
    exit 66
  fi
  if ! awk 'NR==1 && $0=="---"{fm=1; next} fm && $0=="---"{exit} fm && /^skills:[[:space:]]*\[.*\][[:space:]]*$/{found=1} END{exit !found}' "$f"; then
    echo "No 'skills: [...]' line in the frontmatter of $f — add one (e.g. 'skills: []')." >&2
    exit 65
  fi
  tmp="$f.tmp.$$"
  awk -v packs="$PACKS" '
    NR == 1 && $0 == "---" { fm = 1; print; next }
    fm == 1 && $0 == "---" { fm = 2; print; next }
    fm == 1 && !done && /^skills:[[:space:]]*\[/ {
      line = $0
      sub(/^skills:[[:space:]]*\[/, "", line)
      sub(/\][[:space:]]*$/, "", line)
      n = split(line, items, ",")
      out = ""
      for (i = 1; i <= n; i++) {
        s = items[i]
        gsub(/^[[:space:]]+|[[:space:]]+$/, "", s)
        if (s == "" || s ~ /^stack-/) continue
        out = out (out == "" ? "" : ", ") s
      }
      if (packs != "") {
        m = split(packs, p, ",")
        for (i = 1; i <= m; i++) out = out (out == "" ? "" : ", ") p[i]
      }
      print "skills: [" out "]"
      done = 1
      next
    }
    { print }
  ' "$f" >"$tmp"
  mv "$tmp" "$f"
done

echo "Active packs: ${PACKS:-none}"
list
