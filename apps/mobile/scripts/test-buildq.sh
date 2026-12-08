#!/usr/bin/env bash
# Tests lib/buildq.sh: queue use, direct fallback, exit codes, bypass switch.
# Run: bash apps/mobile/scripts/test-buildq.sh
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
STUB="$TMP/stub"; EMPTY="$TMP/empty"; mkdir -p "$STUB" "$EMPTY"
printf '#!/bin/sh\necho "$@" > "%s/args"\nwhile [ "$1" != "--" ]; do shift; done; shift; exec "$@"\n' "$TMP" > "$STUB/buildq"
chmod +x "$STUB/buildq"
fails=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: expected [$2] got [$3]"; fails=$((fails+1)); fi; }
run() { # run <path-prefix> <extra-env> <helper args...>
  local p="$1" e="$2"; shift 2
  env -i HOME="$HOME" PATH="$p:/usr/bin:/bin" $e bash -c 'source "$0"; run_queued "$@"' "$HERE/lib/buildq.sh" "$@" 2>"$TMP/err"
}
rm -f "$TMP/args"; run "$STUB" "" lbl -- true; check "heavy uses buildq" "--label lbl -- true" "$(cat "$TMP/args")"
rm -f "$TMP/args"; run "$STUB" "" --light lbl -- true; check "light flag" "--light --label lbl -- true" "$(cat "$TMP/args")"
rm -f "$TMP/args"; run "$EMPTY" "" lbl -- true; check "absent runs direct (rc)" 0 $?; check "absent: no buildq call" "" "$(cat "$TMP/args" 2>/dev/null)"
run "$EMPTY" "" lbl -- sh -c 'echo hi >"'"$TMP"'/out"'; check "absent runs the command" hi "$(cat "$TMP/out")"
for c in 0 1 75; do run "$STUB" "" lbl -- sh -c "exit $c"; check "propagates $c" $c $?; done
run "$STUB" "" lbl -- sh -c 'exit 75'; check "75 reported" 1 "$(grep -c 'buildq' "$TMP/err")"
rm -f "$TMP/args"; run "$STUB" "BUILDQ_DISABLE=1" lbl -- sh -c 'exit 3'; check "bypass rc" 3 $?; check "bypass skips buildq" "" "$(cat "$TMP/args" 2>/dev/null)"
exit $fails
