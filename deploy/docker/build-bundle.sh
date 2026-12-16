#!/bin/sh
# =============================================================================
# Build the Agastya Platform Docker images and the offline deployment bundle (on a build machine with internet access).
#
#   deploy/docker/build-bundle.sh [--project <exported project .zip>]... [--no-arial] [--images-only] [--allow-vendor-changes] [--out <folder>]
#
# Makes, from the repository root:
#   agastya/backend:<version>    runtime image (server, renderer, backup service)
#   agastya/frontend:<version>   nginx image
#   agastya/backend-test:<version>  the backend with its tests (PDF regression in the image's own toolchain; not shipped)
# and, unless --images-only, the folder <out>/agastya-platform-<version>-docker/ plus a .tar.gz of it, holding everything a client
# needs on an offline Linux server: images (docker save), docker-compose.yml, .env.example, secrets/, the exported projects given with
# --project, load-images.sh, import-project.sh, DOCKER-DEPLOYMENT.md and SHA256SUMS.
# Default <out>: release/docker (git-ignored).
# =============================================================================
set -eu

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
HERE="$ROOT/deploy/docker"
cd "$ROOT"

PROJECTS=""; NO_ARIAL=0; IMAGES_ONLY=0; ALLOW_VENDOR=0; OUT="$ROOT/release/docker"
while [ $# -gt 0 ]; do
  case "$1" in
    --project) PROJECTS="$PROJECTS
$2"; shift 2 ;;
    --no-arial) NO_ARIAL=1; shift ;;
    --images-only) IMAGES_ONLY=1; shift ;;
    --allow-vendor-changes) ALLOW_VENDOR=1; shift ;;
    --out) OUT="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

# The renderer ships exactly as committed (CLAUDE.md: vendored code changes only as a recorded, committed exception), so the PDF output of
# the images is the output of the commit they name. A working-tree change under backend/vendor/ stops the build.
if [ "$ALLOW_VENDOR" = "0" ] && [ -n "$(git status --porcelain -- backend/vendor 2>/dev/null)" ]; then
  echo "[bundle] backend/vendor/ has uncommitted changes:" >&2; git status --short -- backend/vendor >&2
  echo "[bundle] commit them (with their entry in docs/JSS_VENDOR_EXCEPTIONS.md) or set them aside; --allow-vendor-changes builds anyway." >&2
  exit 1
fi
VERSION="$(node -p "require('./package.json').version")"
COMMIT="$(git rev-parse HEAD 2>/dev/null || echo unknown)"
DIRTY=false; [ -n "$(git status --porcelain 2>/dev/null)" ] && DIRTY=true
BUILT_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo "[bundle] Agastya Platform $VERSION, commit $COMMIT (uncommitted changes: $DIRTY)"
[ "$NO_ARIAL" = "1" ] && echo "[bundle] building WITHOUT the Arial fonts (--no-arial): documents are set in Liberation Sans"
[ "$NO_ARIAL" = "0" ] && echo "[bundle] NOTE: the proprietary Arial fonts in backend/vendor/tools/fonts are included, as in the Windows product. Whoever distributes the images must hold a licence to redistribute them; use --no-arial otherwise."

ARGS="--build-arg AGASTYA_VERSION=$VERSION --build-arg GIT_COMMIT=$COMMIT --build-arg GIT_DIRTY=$DIRTY --build-arg BUILT_AT=$BUILT_AT"
docker build --pull -f "$HERE/backend.Dockerfile" --target build --build-arg NO_ARIAL=$NO_ARIAL -t "agastya/backend-build:$VERSION" .
# shellcheck disable=SC2086
docker build --pull -f "$HERE/backend.Dockerfile" --target runtime $ARGS --build-arg NO_ARIAL=$NO_ARIAL -t "agastya/backend:$VERSION" .
# shellcheck disable=SC2086
docker build -f "$HERE/backend.Dockerfile" --target test $ARGS --build-arg NO_ARIAL=$NO_ARIAL -t "agastya/backend-test:$VERSION" .
# shellcheck disable=SC2086
# the frontend starts FROM the local build stage too, so its public base image is refreshed here instead of with --pull
docker pull "$(sed -n 's/^ARG NGINX_IMAGE=//p' "$HERE/frontend.Dockerfile")"
docker build -f "$HERE/frontend.Dockerfile" $ARGS --build-arg "BACKEND_BUILD=agastya/backend-build:$VERSION" -t "agastya/frontend:$VERSION" .
[ "$IMAGES_ONLY" = "1" ] && { echo "[bundle] images built"; exit 0; }

NAME="agastya-platform-$VERSION-docker"
B="$OUT/$NAME"
rm -rf "$B"; mkdir -p "$B/images" "$B/projects" "$B/secrets" "$B/backups" "$B/certs"
cp "$HERE/docker-compose.yml" "$HERE/.env.example" "$HERE/load-images.sh" "$HERE/import-project.sh" "$B/"
cp "$ROOT/docs/DOCKER-DEPLOYMENT.md" "$B/DOCKER-DEPLOYMENT.md"
# A ready .env (same as .env.example): docker-compose.yml names it in env_file, and Compose before 2.24 has no "required: false".
cp "$HERE/.env.example" "$B/.env"
: > "$B/secrets/admin_password.txt"; chmod 600 "$B/secrets/admin_password.txt"
chmod 755 "$B/load-images.sh" "$B/import-project.sh"
echo "$PROJECTS" | while IFS= read -r p; do if [ -n "$p" ]; then cp "$p" "$B/projects/"; fi; done
echo "[bundle] saving images"
docker save "agastya/backend:$VERSION" "agastya/frontend:$VERSION" -o "$B/images/agastya-images-$VERSION.tar"
cat > "$B/VERSION.txt" <<EOF
Agastya Platform $VERSION (Docker)
commit   $COMMIT
dirty    $DIRTY
built    $BUILT_AT
images   agastya/backend:$VERSION $(docker image inspect -f '{{.Id}}' "agastya/backend:$VERSION")
         agastya/frontend:$VERSION $(docker image inspect -f '{{.Id}}' "agastya/frontend:$VERSION")
EOF
(cd "$B" && find . -type f ! -name SHA256SUMS ! -name .env ! -path './secrets/*' | sort | xargs sha256sum > SHA256SUMS)
echo "[bundle] packing $NAME.tar.gz"
tar -C "$OUT" -czf "$OUT/$NAME.tar.gz" "$NAME"
(cd "$OUT" && sha256sum "$NAME.tar.gz" > "$NAME.tar.gz.sha256")
du -sh "$B" "$OUT/$NAME.tar.gz"
echo "[bundle] done: $OUT/$NAME.tar.gz"
