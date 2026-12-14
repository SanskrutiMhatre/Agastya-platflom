# syntax=docker/dockerfile:1.7
# =============================================================================
# Agastya Platform - frontend image: nginx, the entry point users reach at http://<server-ip>.
#
# Built from the REPOSITORY ROOT by deploy/docker/build-bundle.sh, after the backend image (it takes the built client from that image's
# build stage, so the client nginx serves and the client the server serves are the same build):
#   docker build -f deploy/docker/frontend.Dockerfile --build-arg BACKEND_BUILD=agastya/backend-build:<version> -t agastya/frontend:<version> .
#
# nginx serves the hashed client assets itself and passes everything else (index.html with its security headers, the API, the WebSocket
# of live co-editing) to the server on 127.0.0.1:4040 of the shared network namespace (docker-compose.yml explains why).
# =============================================================================
ARG BACKEND_BUILD=agastya/backend-build:latest
ARG NGINX_IMAGE=nginx:1.28-alpine

FROM ${BACKEND_BUILD} AS client

FROM ${NGINX_IMAGE}
ARG AGASTYA_VERSION=0.0.0
ARG GIT_COMMIT=
LABEL org.opencontainers.image.title="Agastya Platform frontend (nginx)" \
      org.opencontainers.image.version="${AGASTYA_VERSION}" \
      org.opencontainers.image.revision="${GIT_COMMIT}"
RUN rm -f /etc/nginx/conf.d/default.conf
COPY deploy/docker/nginx/nginx.conf /etc/nginx/nginx.conf
COPY deploy/docker/nginx/agastya.conf /etc/nginx/conf.d/agastya.conf
COPY deploy/docker/nginx/starting.html /usr/share/nginx/agastya/_starting.html
COPY --from=client /src/frontend/dist /usr/share/nginx/html
COPY --chmod=0755 deploy/docker/netwatch.sh /usr/local/bin/netwatch.sh
COPY --chmod=0755 deploy/docker/frontend-entrypoint.sh /usr/local/bin/agastya-frontend-entrypoint.sh
RUN nginx -t
EXPOSE 80
ENTRYPOINT ["/usr/local/bin/agastya-frontend-entrypoint.sh"]
CMD ["nginx", "-g", "daemon off;"]
