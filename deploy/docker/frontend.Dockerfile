# syntax=docker/dockerfile:1.7
# =============================================================================
# Agastya Platform - frontend image: nginx, the entry point users reach at https://<server-ip> (http:// redirects there).
#
# Built from the REPOSITORY ROOT by deploy/docker/build-bundle.sh, after the backend image (it takes the built client from that image's
# build stage, so the client nginx serves and the client the server serves are the same build):
#   docker build -f deploy/docker/frontend.Dockerfile --build-arg BACKEND_BUILD=agastya/backend-build:<version> -t agastya/frontend:<version> .
#
# nginx serves the hashed client assets itself and passes everything else (index.html with its security headers, the API, the WebSocket
# of live co-editing) to the server on 127.0.0.1:4040 of the shared network namespace (docker-compose.yml explains why).
# =============================================================================
ARG BACKEND_BUILD=agastya/backend-build:latest
ARG NGINX_IMAGE=nginx:1.30-alpine

FROM ${BACKEND_BUILD} AS client

FROM ${NGINX_IMAGE}
ARG AGASTYA_VERSION=0.0.0
ARG GIT_COMMIT=
LABEL org.opencontainers.image.title="Agastya Platform frontend (nginx)" \
      org.opencontainers.image.version="${AGASTYA_VERSION}" \
      org.opencontainers.image.revision="${GIT_COMMIT}"
# openssl: the entry point issues the HTTPS certificate when the deployment brings none (frontend-entrypoint.sh)
# apk upgrade: the base image's packages with every security fix published for this Alpine release (VAPT 2026-12-16: the cached
# nginx:1.28-alpine carried 99 fixed HIGH/CRITICAL CVEs, OpenSSL among them, which terminates HTTPS here)
RUN apk upgrade --no-cache && apk add --no-cache openssl && rm -f /etc/nginx/conf.d/default.conf
COPY deploy/docker/nginx/nginx.conf /etc/nginx/nginx.conf
COPY deploy/docker/nginx/agastya.conf.template /etc/nginx/templates/agastya.conf.template
COPY deploy/docker/nginx/starting.html /usr/share/nginx/agastya/_starting.html
COPY --from=client /src/frontend/dist /usr/share/nginx/html
COPY --chmod=0755 deploy/docker/netwatch.sh /usr/local/bin/netwatch.sh
COPY --chmod=0755 deploy/docker/frontend-entrypoint.sh /usr/local/bin/agastya-frontend-entrypoint.sh
# the configuration is checked with a throwaway certificate and the rendered template; both are removed again
RUN mkdir -p /etc/agastya/tls \
 && openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=build-check -keyout /etc/agastya/tls/tls.key -out /etc/agastya/tls/tls.crt 2>/dev/null \
 && AGASTYA_HTTPS_PORT_SUFFIX= envsubst '${AGASTYA_HTTPS_PORT_SUFFIX}' < /etc/nginx/templates/agastya.conf.template > /etc/nginx/conf.d/agastya.conf \
 && nginx -t \
 && rm -f /etc/agastya/tls/tls.key /etc/agastya/tls/tls.crt /etc/nginx/conf.d/agastya.conf
EXPOSE 80 443
ENTRYPOINT ["/usr/local/bin/agastya-frontend-entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
