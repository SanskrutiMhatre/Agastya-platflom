#!/bin/sh
# =============================================================================
# Agastya Platform backend container entry point.
#
#   server            the platform server (API, WebSocket, live co-editing, job workers and the FOP renderer)
#   backup-service    the backup service (deploy/docker/backend/backup-service.sh loop)
#   backup-now | list | verify <archive> | restore <archive> [--force] | check
#                     one-off backup commands: docker compose run --rm --no-deps backup <command>
#   anything else     run as given (e.g. sh, node scripts/reset-admin.js ...)
#
# Started as root only to give the mounted volumes to the service account (uid 10001), then drops to it with setpriv.
# Nothing here changes how the server itself behaves: its settings are the AGASTYA_* variables of docker-compose.yml.
# =============================================================================
set -eu

APP=/opt/agastya/app/backend
WS="${AGASTYA_WORKSPACE_DIR:-/data/workspace}"
SECRET_ADMIN="${AGASTYA_ADMIN_PASSWORD_FILE:-/run/secrets/agastya_admin_password}"

as_service() {
  if [ "$(id -u)" = "0" ]; then exec setpriv --reuid=agastya --regid=agastya --init-groups -- "$@"; fi
  exec "$@"
}

# The volumes and the host folder for backup copies may arrive owned by root (a new volume, a bind mount Docker created).
own() {
  [ "$(id -u)" = "0" ] || return 0
  for d in "$@"; do
    [ -n "$d" ] || continue
    mkdir -p "$d"
    if [ "$(stat -c %u "$d")" != "10001" ]; then chown -R agastya:agastya "$d"; fi
  done
}

own "$(dirname "$WS")" "$WS" "${AGASTYA_BACKUP_DIR:-/backups}" "${AGASTYA_BACKUP_COPY_DIR:-}" "${AGASTYA_LOG_DIR:-}"
cd "$APP"

cmd="${1:-server}"
case "$cmd" in
  server)
    # leave and come back when the shared network namespace is replaced (docker-compose.yml: the network service restarted)
    if [ "${AGASTYA_NETWORK_WATCHDOG:-0}" = "1" ] && [ "$(id -u)" = "0" ]; then /opt/agastya/docker/netwatch.sh & fi
    # Unattended first administrator (the product's own path, scripts/first-admin.js): INITIAL_ADMIN_USERNAME plus a non-empty Docker
    # secret holding a TEMPORARY password, changed at the first sign-in. Idempotent: nothing happens once any administrator exists.
    if [ -n "${INITIAL_ADMIN_USERNAME:-}" ] && [ -s "$SECRET_ADMIN" ]; then
      if [ "$(id -u)" = "0" ]; then
        setpriv --reuid=agastya --regid=agastya --init-groups -- node scripts/first-admin.js "$INITIAL_ADMIN_USERNAME" --workspace "$WS" < "$SECRET_ADMIN" \
          || echo "[entrypoint] first administrator not created (see the message above); the setup screen offers it in the browser" >&2
      else
        node scripts/first-admin.js "$INITIAL_ADMIN_USERNAME" --workspace "$WS" < "$SECRET_ADMIN" \
          || echo "[entrypoint] first administrator not created (see the message above); the setup screen offers it in the browser" >&2
      fi
    fi
    as_service node dist/index.js
    ;;
  backup-service|backup-now|list|verify|restore|check)
    as_service /opt/agastya/docker/backup-service.sh "$@"
    ;;
  *)
    as_service "$@"
    ;;
esac
