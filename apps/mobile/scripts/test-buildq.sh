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

# Caller wiring: stub buildq records its args and does NOT run the command.
MOBILE="$(cd "$HERE/.." && pwd)"
printf '#!/bin/sh\necho "$@" > "%s/cargs"\nexit ${STUB_RC:-0}\n' "$TMP" > "$STUB/buildq-rec"; mv "$STUB/buildq-rec" "$TMP/rec"; chmod +x "$TMP/rec"
mkdir -p "$TMP/recbin"; cp "$TMP/rec" "$TMP/recbin/buildq"
caller() { env -i HOME="$HOME" PATH="$TMP/recbin:/usr/bin:/bin" $1 bash "${@:2}" 2>"$TMP/err" >/dev/null; }
rm -f "$TMP/cargs"; caller "" "$MOBILE/.maestro/run.sh"; check "run.sh rc" 0 $?
check "run.sh heavy+label" "--label chat-crdt:maestro -- $MOBILE/.maestro/run.sh" "$(cat "$TMP/cargs")"
rm -f "$TMP/cargs"; caller "" "$MOBILE/.maestro/scripts/build-e2e.sh" ios X; check "build-e2e rc" 0 $?
check "build-e2e light+label" "--light --label chat-crdt:e2e-build -- $MOBILE/.maestro/scripts/build-e2e.sh ios X" "$(cat "$TMP/cargs")"
caller "STUB_RC=75" "$MOBILE/.maestro/run.sh"; check "run.sh set -e propagates 75" 75 $?
check "run.sh prints 75 explanation under set -e" 1 "$(grep -c 'queue wait timed out' "$TMP/err")"
exit $fails
