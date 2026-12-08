# shellcheck shell=bash
# Source this file; then: run_queued [--light] <label> -- <cmd...>
#
# Runs <cmd> through `buildq`, the machine-wide build/test queue on the dev Mac
# (crewmates). Default is heavy (runs alone: simulator/UI tests); --light is
# for builds (up to 2 at once, never beside a heavy job). Falls back to running
# the command directly when `buildq` is not on PATH (CI, other machines) or
# BUILDQ_DISABLE=1 is set. The command's exit code is returned unchanged;
# exit 75 is also explained (even for callers running under set -e) on stderr (queue timeout, command never ran).
run_queued() {
  local weight=() label rc
  if [ "${1:-}" = "--light" ]; then weight=(--light); shift; fi
  label="$1"; shift
  [ "${1:-}" = "--" ] && shift
  if [ -z "${BUILDQ_DISABLE:-}" ] && command -v buildq >/dev/null 2>&1; then
    rc=0
    buildq ${weight[@]+"${weight[@]}"} --label "$label" -- "$@" || rc=$?
    if [ "$rc" -eq 75 ]; then
      echo "==> buildq: exit 75 for $label (queue wait timed out; see 'buildq status'). Retry, or BUILDQ_DISABLE=1 to bypass." >&2
    fi
    return "$rc"
  fi
  "$@"
}
