#!/bin/sh
# Load the Agastya Platform images on the offline server (run once per version, in the deployment folder):
#   ./load-images.sh
# Checks every file of the folder against SHA256SUMS first, then runs docker load. Then: docker compose up -d
set -eu
cd "$(dirname "$0")"
echo "Checking the files against SHA256SUMS..."
sha256sum -c --quiet SHA256SUMS
for t in images/*.tar; do
  echo "Loading $t ..."
  docker load -i "$t"
done
docker image ls --filter reference='agastya/*'
echo "Images loaded. Next: docker compose up -d"
