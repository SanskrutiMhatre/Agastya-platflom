#!/bin/sh
# =============================================================================
# Agastya Platform backup service (Docker). Uses only the product's own backup code (backend/scripts/agastya-backup.js:
# platform backup = consistent database image + every file + SHA-256 manifest).
#
# The server itself makes the scheduled backups (AGASTYA_BACKUP_INTERVAL_HOURS, AGASTYA_BACKUP_KEEP) into /backups and puts a verified
# copy of each into /backup-copy (AGASTYA_BACKUP_COPY_DIR, a folder on the host). This service adds what a container deployment needs:
#
#   backup-service        loop: every BACKUP_VERIFY_HOURS restore-tests the newest archive (full restore into a scratch folder, every
#                         file and table checked), and makes a backup itself when the newest one is older than
#                         AGASTYA_BACKUP_INTERVAL_HOURS + 2 h (the server's scheduler did not run); its result feeds the healthcheck
#   backup-now            a backup now (kind "manual": never pruned), then verified and copied to /backup-copy
#   list                  the archives in /backups and /backup-copy
#   verify <archive>      restore-test one archive
#   restore <archive> [--force]
#                         replace the platform's data with the archive. Stop the server first (docker compose stop backend).
#                         The current data is kept beside it as workspace.before-restore-<time>, never deleted.
#   check                 database quick_check, schema level, newest backup and its age
#
# <archive> is a file name in /backups or /backup-copy, or a path inside the container.
# =============================================================================
set -eu

APP=/opt/agastya/app/backend
CLI="node $APP/scripts/agastya-backup.js"
WS="${AGASTYA_WORKSPACE_DIR:-/data/workspace}"
DIR="${AGASTYA_BACKUP_DIR:-/backups}"
COPY="${AGASTYA_BACKUP_COPY_DIR:-}"
STATUS="$DIR/.backup-service-status"
VERIFY_HOURS="${BACKUP_VERIFY_HOURS:-24}"
INTERVAL_HOURS="${AGASTYA_BACKUP_INTERVAL_HOURS:-24}"
# the restore test unpacks into the backup volume, not the container's own layer
SCRATCH="$DIR/.scratch"
mkdir -p "$SCRATCH"
export TMPDIR="$SCRATCH"

log() { echo "[backup] $(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }
newest() { ls -1t "$DIR"/agastya-backup-*.zip 2>/dev/null | head -n 1 || true; }
age_hours() { echo $(( ( $(date +%s) - $(stat -c %Y "$1") ) / 3600 )); }
status() { printf '%s %s %s\n' "$(date +%s)" "$1" "$2" > "$STATUS.tmp" && mv "$STATUS.tmp" "$STATUS"; }

resolve() {
  case "$1" in
    /*) echo "$1" ;;
    *) if [ -f "$DIR/$1" ]; then echo "$DIR/$1"; elif [ -n "$COPY" ] && [ -f "$COPY/$1" ]; then echo "$COPY/$1"; else echo "$DIR/$1"; fi ;;
  esac
}

copy_out() {
  [ -n "$COPY" ] && [ -d "$COPY" ] || return 0
  name="$(basename "$1")"
  [ -f "$COPY/$name" ] && return 0
  cp "$1" "$COPY/.$name.part" && mv "$COPY/.$name.part" "$COPY/$name"
  a="$(sha256sum "$1" | cut -d' ' -f1)"; b="$(sha256sum "$COPY/$name" | cut -d' ' -f1)"
  if [ "$a" != "$b" ]; then log "copy of $name differs from the original; removed"; rm -f "$COPY/$name"; return 1; fi
  log "copied $name to the host folder"
}

backup_now() {
  [ -f "$WS/publisher.db" ] || { log "no database yet at $WS/publisher.db"; return 1; }
  out="$($CLI backup --workspace "$WS" --to "$DIR" --kind "${1:-manual}")" || { echo "$out"; return 1; }
  echo "$out"
  file="$(echo "$out" | sed -n 's/^Backup written: //p')"
  $CLI verify "$file"
  copy_out "$file"
}

verify_newest() {
  f="$(newest)"
  if [ -z "$f" ]; then status 0 "no backup yet"; log "no backup yet"; return 0; fi
  if $CLI verify "$f"; then status 0 "$(basename "$f") verified"; copy_out "$f" || true
  else status 1 "$(basename "$f") failed the restore test"; log "RESTORE TEST FAILED: $f"; fi
}

case "${1:-backup-service}" in
  backup-service)
    log "backup service started: restore test every ${VERIFY_HOURS} h; server backups every ${INTERVAL_HOURS} h into $DIR${COPY:+, copies in $COPY}"
    status 0 "starting"
    i=0
    while [ ! -f "$WS/publisher.db" ]; do
      [ $((i % 12)) -eq 0 ] && log "waiting for the server to create its database"
      i=$((i + 1)); sleep 5
    done
    sleep "${BACKUP_FIRST_DELAY_SECONDS:-900}"
    while :; do
      f="$(newest)"
      if [ "$INTERVAL_HOURS" != "0" ] && { [ -z "$f" ] || [ "$(age_hours "$f")" -ge $((INTERVAL_HOURS + 2)) ]; }; then
        log "newest backup is missing or older than $((INTERVAL_HOURS + 2)) h: making one"
        if backup_now cli; then :; else status 1 "backup failed"; fi
      fi
      verify_newest
      sleep $((VERIFY_HOURS * 3600))
    done
    ;;
  healthcheck)
    # healthy unless the last backup or restore test failed
    [ -f "$STATUS" ] || exit 0
    [ "$(cut -d' ' -f2 "$STATUS")" = "0" ]
    ;;
  backup-now) backup_now manual ;;
  list)
    echo "Backups in $DIR (server volume):"; ls -lh "$DIR"/agastya-backup-*.zip 2>/dev/null || echo "  none"
    if [ -n "$COPY" ]; then echo "Copies in $COPY (host folder):"; ls -lh "$COPY"/agastya-backup-*.zip 2>/dev/null || echo "  none"; fi
    [ -f "$STATUS" ] && echo "Last service result: $(cut -d' ' -f3- "$STATUS") ($(date -u -d "@$(cut -d' ' -f1 "$STATUS")" +%Y-%m-%dT%H:%M:%SZ))"
    ;;
  verify)
    [ $# -ge 2 ] || { echo "usage: verify <archive>"; exit 2; }
    $CLI verify "$(resolve "$2")"
    ;;
  check) $CLI check --workspace "$WS" ;;
  restore)
    [ $# -ge 2 ] || { echo "usage: restore <archive> [--force]"; exit 2; }
    archive="$(resolve "$2")"; force="${3:-}"
    [ -f "$archive" ] || { echo "No such archive: $archive"; exit 1; }
    if [ -f "$WS/.agastya-server.lock" ] && [ "$force" != "--force" ]; then
      echo "The server holds the data folder ($WS/.agastya-server.lock)."
      echo "Stop it first: docker compose stop backend   (then run this again)."
      echo "If the server is already stopped and this lock was left by a crash, add --force."
      exit 1
    fi
    stamp="$(date -u +%Y%m%dT%H%M%SZ)"
    target="$(dirname "$WS")/workspace.restoring-$stamp"
    log "restoring $(basename "$archive") into $target"
    $CLI restore "$archive" "$target"
    if [ -d "$WS" ]; then mv "$WS" "$(dirname "$WS")/workspace.before-restore-$stamp"; log "previous data kept as $(dirname "$WS")/workspace.before-restore-$stamp"; fi
    mv "$target" "$WS"
    rm -f "$WS/.agastya-server.lock"
    log "restored. Start the server: docker compose start backend"
    ;;
  *) echo "unknown command: $1"; exit 2 ;;
esac
