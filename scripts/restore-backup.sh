#!/usr/bin/env bash
# Puts the dashboard back to one of its nightly backups (README, "Backups").
#   scripts/restore-backup.sh             # list the backups
#   scripts/restore-backup.sh latest      # restore the newest
#   scripts/restore-backup.sh <file>      # restore one from the list
#   scripts/restore-backup.sh undo        # go back to how it was before the restore
set -euo pipefail
cd "$(dirname "$0")/.."

tool() { docker compose run --rm -T backend node dist/restoreBackup.js "$@"; }

choice="${1:-}"
if [ -z "$choice" ]; then
  tool list
  echo
  echo "To restore one: scripts/restore-backup.sh <file>   (or: latest)"
  exit 0
fi
if [ "$choice" = latest ]; then choice="$(tool list | tail -1 | tr -d '\r')"; fi

if [ "$choice" = undo ]; then
  echo "This puts back the data from just before the last restore."
else
  echo "This replaces everything in the dashboard with $choice."
  echo "Changes made since then will no longer show. (scripts/restore-backup.sh undo brings them back.)"
fi
if [ "${2:-}" != --yes ]; then
  read -r -p "Type yes to go ahead: " answer
  [ "$answer" = yes ] || { echo "Nothing changed."; exit 1; }
fi

docker compose stop backend
trap 'docker compose up -d backend' EXIT
if [ "$choice" = undo ]; then tool undo; else tool restore "$choice"; fi
echo "Starting the dashboard again…"
