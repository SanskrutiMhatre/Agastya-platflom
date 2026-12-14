#!/bin/sh
# Import an exported Agastya project archive (Project > Export) into the running platform, through the same request the
# browser's Import screen sends (POST /api/xengine/import). The same can be done in the browser: Projects > Import, choose the .zip.
#
#   ./import-project.sh projects/ciws-test.zip [--format s1000d|jss|jsg] [--name "New name"] [--url http://127.0.0.1]
#
# Asks for the user name and password of a Project manager or an Author, who will own the project (administrators do not own
# projects). The account must already have chosen its own password (a temporary one is changed in the browser first). Needs curl.
set -eu
cd "$(dirname "$0")"
[ $# -ge 1 ] || { echo "usage: $0 <project archive .zip> [--format s1000d|jss|jsg] [--name <project name>] [--url <server URL>]"; exit 2; }
ZIP="$1"; shift
FORMAT=s1000d; NAME=""
PORT="$( (grep -E '^HTTP_PORT=' .env 2>/dev/null || true) | tail -n 1 | cut -d= -f2)"; URL="http://127.0.0.1:${PORT:-80}"
while [ $# -gt 0 ]; do
  case "$1" in
    --format) FORMAT="$2"; shift 2 ;;
    --name) NAME="$2"; shift 2 ;;
    --url) URL="$2"; shift 2 ;;
    *) echo "unknown argument: $1"; exit 2 ;;
  esac
done
[ -f "$ZIP" ] || { echo "No such file: $ZIP"; exit 1; }
command -v curl >/dev/null || { echo "curl is needed (or import in the browser: Projects > Import)"; exit 1; }

printf 'User name: '; read -r USERNAME
printf 'Password: '; stty -echo 2>/dev/null || true; read -r PASSWORD; stty echo 2>/dev/null || true; echo
JAR="$(mktemp)"; BODY="$(mktemp)"; trap 'rm -f "$JAR" "$BODY"' EXIT

json_escape() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
code="$(curl -sS -o "$BODY" -w '%{http_code}' -c "$JAR" -H 'Content-Type: application/json' \
  --data-binary "{\"username\":\"$(json_escape "$USERNAME")\",\"password\":\"$(json_escape "$PASSWORD")\"}" "$URL/api/auth/login")"
[ "$code" = "200" ] || { echo "Sign-in failed (HTTP $code): $(cat "$BODY")"; exit 1; }

echo "Importing $(basename "$ZIP") as a $FORMAT project..."
set -- -F "file=@$ZIP" --form-string "source=auto" --form-string "target=$FORMAT"
[ -n "$NAME" ] && set -- "$@" --form-string "name=$NAME"
code="$(curl -sS -o "$BODY" -w '%{http_code}' -b "$JAR" "$@" "$URL/api/xengine/import")"
if [ "$code" = "201" ]; then
  echo "Imported (HTTP 201):"; cat "$BODY"; echo
else
  echo "Import failed (HTTP $code): $(cat "$BODY")"; exit 1
fi
