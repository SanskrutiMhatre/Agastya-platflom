# syntax=docker/dockerfile:1.7
# =============================================================================
# Agastya Platform - backend image (API, live co-editing, job workers, the PDF renderer, the backup service).
#
# Built from the REPOSITORY ROOT by deploy/docker/build-bundle.sh:
#   docker build -f deploy/docker/backend.Dockerfile -t agastya/backend:<version> .
#
# The renderer is the product's own toolchain, unchanged: backend/vendor (engine, pipelines, FOP 2.10 jars, fonts) is copied as it is,
# and backend/vendor/tools-linux already points xsltproc at /usr/bin/xsltproc and FOP at the shared jars. Debian provides the two
# native programs the Windows product bundles itself: OpenJDK 21 (the Windows JRE is 21.0.13) and xsltproc.
#
# Stages: build (compiles backend and frontend), runtime (what ships), test (runtime + the backend test suite, for the PDF
# regression and smoke tests in the same toolchain; never shipped).
# =============================================================================
ARG NODE_IMAGE=node:24-trixie-slim

# ----------------------------------------------------------------------------- build
FROM ${NODE_IMAGE} AS build
WORKDIR /src
ENV npm_config_fund=false npm_config_audit=false npm_config_update_notifier=false
# dependencies first, so a source change does not reinstall them
COPY package.json ./
COPY backend/package.json backend/package-lock.json backend/
COPY frontend/package.json frontend/package-lock.json frontend/
RUN npm --prefix backend ci && npm --prefix frontend ci
COPY . .
ARG NO_ARIAL=0
RUN npm --prefix backend run build \
 && npm --prefix frontend run build \
 && npm --prefix backend prune --omit=dev
# The program tree as it ships, assembled here so the runtime stage takes it in ONE layer with its final modes (read-only for the
# service account). The packaged layout the server already knows (services/version.ts): <program>/app/backend, <program>/app/frontend/dist.
RUN set -eu; P=/out/opt/agastya/app; mkdir -p $P/backend/node_modules $P/frontend; \
    cp package.json $P/package.json; \
    cd backend; cp -a package.json package-lock.json node_modules dist vendor schemas brex reference templates templates-optional samples assets scripts $P/backend/; cd ..; \
    cp -a frontend/dist $P/frontend/dist; \
    cp -a frontend/node_modules/pdfjs-dist $P/backend/node_modules/pdfjs-dist; \
    if [ "$NO_ARIAL" = "1" ]; then rm -f $P/backend/vendor/tools/fonts/arial*.ttf; fi; \
    mkdir -p /out/opt/agastya/docker; cp deploy/docker/backend/* deploy/docker/netwatch.sh /out/opt/agastya/docker/; \
    chmod -R u+rwX,go+rX,go-w /out/opt/agastya; chmod 0755 /out/opt/agastya/docker/*.sh $P/backend/vendor/tools/fop-2.10/fop/fop

# ----------------------------------------------------------------------------- runtime
FROM ${NODE_IMAGE} AS runtime
ARG AGASTYA_VERSION=0.0.0
ARG GIT_COMMIT=
ARG GIT_DIRTY=false
ARG BUILT_AT=
LABEL org.opencontainers.image.title="Agastya Platform backend" \
      org.opencontainers.image.version="${AGASTYA_VERSION}" \
      org.opencontainers.image.revision="${GIT_COMMIT}" \
      org.opencontainers.image.description="Agastya Platform v2: API, live co-editing, job workers, XSLT + Apache FOP renderer, platform backups"

# OpenJDK 21 (FOP), xsltproc (XSLT 1.0), fontconfig and HarfBuzz (the JVM font manager, libfontmanager.so, needs both; Debian lists
# HarfBuzz only as a recommendation of the headless JRE), util-linux setpriv (drop root after fixing volume ownership)
# apt-get upgrade: the base image's packages with every security fix published for this Debian release (VAPT 2026-12-16: images are
# scanned with Trivy before shipping, docs/audit/VAPT-2026-12.md)
RUN apt-get update \
 && apt-get upgrade -y --no-install-recommends \
 && apt-get install -y --no-install-recommends openjdk-21-jre-headless libharfbuzz0b xsltproc fontconfig ca-certificates util-linux \
 && rm -rf /var/lib/apt/lists/* \
 && groupadd --system --gid 10001 agastya \
 && useradd --system --uid 10001 --gid agastya --home-dir /data --shell /usr/sbin/nologin agastya \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
# ^ the server runs node only: the package managers of the base image stay out of the runtime (VAPT 2026-12-16: npm's own bundled
#   tar carried 22 HIGH CVEs; nothing here installs anything at run time)

WORKDIR /opt/agastya/app/backend
# the whole program in one layer (assembled in the build stage): the server, the vendored renderer, schemas, templates, the built client
# (served for index.html and the editor grammars, services/collab/xml.ts; nginx serves its hashed assets) and the frontend's pdf.js, which
# structure recovery from PDF borrows (services/importer/recover/pdfjs.ts looks in backend/node_modules first)
COPY --from=build /out/opt/agastya /opt/agastya

RUN set -eu; \
    test -x /usr/bin/xsltproc; test -e vendor/tools-linux/libxslt/bin/xsltproc; test -e vendor/tools-linux/fop-2.10/fop/lib; \
    printf '{"version":"%s","commit":"%s","dirty":%s,"builtAt":"%s","runtime":"docker","bundled":{"node":"%s","java":"%s","xsltproc":"%s"}}\n' \
      "${AGASTYA_VERSION}" "${GIT_COMMIT}" "${GIT_DIRTY}" "${BUILT_AT}" "$(node -v)" \
      "$(java -XshowSettings:properties -version 2>&1 | sed -n 's/^ *java.runtime.version = //p')" \
      "$(xsltproc --version | sed -n '1s/.*libxslt \([0-9]*\).*/\1/p')" > /opt/agastya/version.json; \
    mkdir -p /data /backups /backup-copy /var/log/agastya; \
    chown agastya:agastya /data /backups /backup-copy /var/log/agastya

ENV NODE_ENV=production \
    PORT=4040 \
    AGASTYA_WORKSPACE_DIR=/data/workspace \
    AGASTYA_BACKUP_DIR=/backups \
    AGASTYA_LOG_DIR=/var/log/agastya

VOLUME ["/data", "/backups", "/var/log/agastya"]
EXPOSE 4040
ENTRYPOINT ["/opt/agastya/docker/entrypoint.sh"]
CMD ["server"]

# ----------------------------------------------------------------------------- test (not shipped)
FROM runtime AS test
COPY --from=build /src/backend/test /opt/agastya/app/backend/test
# the harness checks the build is newer than the sources (test/helpers.js)
COPY --from=build /src/backend/src /opt/agastya/app/backend/src
COPY --from=build /src/backend/tsconfig.json /opt/agastya/app/backend/tsconfig.json
# pdf.js and its Node canvas, which the PDF regression test renders pages with (test/pdftools.js, test/pdfregress.js)
COPY --from=build /src/frontend/node_modules/pdfjs-dist /opt/agastya/app/frontend/node_modules/pdfjs-dist
COPY --from=build /src/frontend/node_modules/@napi-rs /opt/agastya/app/frontend/node_modules/@napi-rs
# pdf.js resolves its canvas from where it is loaded: the runtime image keeps a pdf.js in backend/node_modules (structure recovery)
COPY --from=build /src/frontend/node_modules/@napi-rs /opt/agastya/app/backend/node_modules/@napi-rs
ENTRYPOINT []
CMD ["node", "--test", "--test-concurrency=1", "test/wp30-pdf-regression.test.js"]
