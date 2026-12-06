#!/usr/bin/env bash
# Restore recipe for Sign71 must live next to the dump instructions.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DOC="$ROOT/docs/ops/vps-backups.md"
fail=0

need() {
  local pat=$1
  if grep -Eq "$pat" "$DOC"; then
    echo "ok   /$pat/"
  else
    echo "FAIL missing /$pat/ in $DOC"
    fail=1
  fi
}

need 'pg_restore.*-d sign71'
need 'sign71_data'
need 'SECRET_KEY_BASE'
need '/usr/local/bin/erp71-backup'

if [ "$fail" -ne 0 ]; then
  exit 1
fi
echo "vps-backups Sign71 restore recipe present"
