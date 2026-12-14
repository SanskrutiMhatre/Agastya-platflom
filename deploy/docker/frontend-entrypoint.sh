#!/bin/sh
# Frontend (nginx) container entry point: the network watchdog (netwatch.sh) when AGASTYA_NETWORK_WATCHDOG=1, then nginx's own entry point.
if [ "${AGASTYA_NETWORK_WATCHDOG:-0}" = "1" ]; then /usr/local/bin/netwatch.sh & fi
exec /docker-entrypoint.sh "$@"
