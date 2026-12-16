#!/bin/sh
# Frontend (nginx) container entry point:
#   1. the network watchdog (netwatch.sh) when AGASTYA_NETWORK_WATCHDOG=1;
#   2. the HTTPS certificate in /etc/agastya/tls (the deployment's certs/ folder):
#        * tls.crt + tls.key put there by the administrator (the organisation's certificate): used as they are, never touched;
#        * otherwise a local certificate authority (agastya-local-ca.crt/.key, made once, valid 10 years) issues tls.crt for the names
#          in AGASTYA_SERVER_NAMES, plus localhost and 127.0.0.1. Install agastya-local-ca.crt once on the client computers and the
#          browsers trust the server. When AGASTYA_SERVER_NAMES changes, the next start issues a new tls.crt from the same authority.
#   3. nginx's own entry point, which writes the site configuration from its template (AGASTYA_HTTPS_PORT_SUFFIX: the redirect target).
set -eu

if [ "${AGASTYA_NETWORK_WATCHDOG:-0}" = "1" ]; then /usr/local/bin/netwatch.sh & fi

# the "network" service runs this image only to hold the network namespace (sleep infinity): no certificate, no nginx
case "${1:-}" in nginx|nginx-debug) ;; *) exec /docker-entrypoint.sh "$@" ;; esac

TLS=/etc/agastya/tls
mkdir -p "$TLS"
MARK="$TLS/.issued-by-agastya"

names() {
  # every name or address users type, then the two local ones; "*" (accept any name) adds none
  echo "${AGASTYA_SERVER_NAMES:-}" | tr ',' '\n' | sed 's/^ *//; s/ *$//' | grep -vE '^\*?$' || true
  echo localhost
  echo 127.0.0.1
}

san_list() {
  names | awk '!seen[$0]++' | while IFS= read -r n; do
    case "$n" in
      *[!0-9.]*) case "$n" in *:*) echo "IP:$n" ;; *) echo "DNS:$n" ;; esac ;;
      *) echo "IP:$n" ;;
    esac
  done | paste -sd, -
}

if [ -s "$TLS/tls.crt" ] && [ -s "$TLS/tls.key" ] && [ ! -f "$MARK" ]; then
  echo "[agastya] HTTPS: using the certificate in certs/ ($(openssl x509 -in "$TLS/tls.crt" -noout -subject 2>/dev/null || echo 'unreadable'))"
else
  SAN="$(san_list)"
  if [ ! -s "$TLS/agastya-local-ca.key" ] || [ ! -s "$TLS/agastya-local-ca.crt" ]; then
    echo "[agastya] HTTPS: creating the local certificate authority (certs/agastya-local-ca.crt)"
    umask 077
    openssl req -x509 -new -newkey rsa:3072 -nodes -sha256 -days 3650 \
      -subj "/O=Agastya Platform/CN=Agastya Platform local CA $(hostname)-$(date +%Y%m%d)" \
      -addext "basicConstraints=critical,CA:TRUE,pathlen:0" -addext "keyUsage=critical,keyCertSign,cRLSign" \
      -keyout "$TLS/agastya-local-ca.key" -out "$TLS/agastya-local-ca.crt" 2>/dev/null
    chmod 644 "$TLS/agastya-local-ca.crt"
  fi
  if [ ! -s "$TLS/tls.crt" ] || [ "$(cat "$MARK" 2>/dev/null)" != "$SAN" ] \
     || ! openssl x509 -in "$TLS/tls.crt" -noout -checkend 2592000 >/dev/null 2>&1; then
    echo "[agastya] HTTPS: issuing the server certificate for $SAN"
    umask 077
    CN="$(names | head -n1)"
    openssl req -new -newkey rsa:2048 -nodes -sha256 -subj "/O=Agastya Platform/CN=$CN" \
      -keyout "$TLS/tls.key" -out "$TLS/tls.csr" 2>/dev/null
    printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=%s\n' "$SAN" > "$TLS/tls.ext"
    # 825 days: the longest server certificate validity browsers accept; the next start after it nears its end issues a new one
    openssl x509 -req -in "$TLS/tls.csr" -CA "$TLS/agastya-local-ca.crt" -CAkey "$TLS/agastya-local-ca.key" -CAcreateserial \
      -days 825 -sha256 -extfile "$TLS/tls.ext" -out "$TLS/tls.crt" 2>/dev/null
    rm -f "$TLS/tls.csr" "$TLS/tls.ext"
    chmod 644 "$TLS/tls.crt"
    printf '%s' "$SAN" > "$MARK"
  fi
fi
chmod 600 "$TLS/tls.key" 2>/dev/null || true        # read by nginx's master process (root) only

case "${HTTPS_PORT:-443}" in
  443) AGASTYA_HTTPS_PORT_SUFFIX="" ;;
  *)   AGASTYA_HTTPS_PORT_SUFFIX=":${HTTPS_PORT}" ;;
esac
export AGASTYA_HTTPS_PORT_SUFFIX

exec /docker-entrypoint.sh "$@"
