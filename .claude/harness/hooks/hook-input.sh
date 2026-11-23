#!/usr/bin/env bash
# Hook helper: reads the hook JSON from stdin once and exposes tool_input_field.
# Source it; do not execute it. Parsers tried in order: jq, perl (JSON::PP), python3, node.

HOOK_INPUT="$(cat)"

# tool_input_field <key>: prints .tool_input.<key> when it is a string. Returns 1 if no parser works.
tool_input_field() {
  local key="$1" out
  if command -v jq >/dev/null 2>&1; then
    if out="$(printf '%s' "$HOOK_INPUT" | jq -r --arg k "$key" '.tool_input[$k] // empty | strings' 2>/dev/null)"; then
      printf '%s' "$out"; return 0
    fi
  fi
  if command -v perl >/dev/null 2>&1; then
    if out="$(printf '%s' "$HOOK_INPUT" | perl -MJSON::PP -e '
        local $/; my $d = eval { JSON::PP->new->utf8->decode(<STDIN>) } or exit 1;
        my $v = $d->{tool_input}{$ARGV[0]}; print $v if defined $v && !ref $v;' "$key" 2>/dev/null)"; then
      printf '%s' "$out"; return 0
    fi
  fi
  if command -v python3 >/dev/null 2>&1; then
    if out="$(printf '%s' "$HOOK_INPUT" | python3 -c '
import json, sys
v = (json.load(sys.stdin).get("tool_input") or {}).get(sys.argv[1])
sys.stdout.write(v if isinstance(v, str) else "")' "$key" 2>/dev/null)"; then
      printf '%s' "$out"; return 0
    fi
  fi
  if command -v node >/dev/null 2>&1; then
    if out="$(printf '%s' "$HOOK_INPUT" | node -e '
let s = ""; process.stdin.on("data", c => s += c).on("end", () => {
  const v = (JSON.parse(s).tool_input || {})[process.argv[1]];
  if (typeof v === "string") process.stdout.write(v);
});' "$key" 2>/dev/null)"; then
      printf '%s' "$out"; return 0
    fi
  fi
  return 1
}
