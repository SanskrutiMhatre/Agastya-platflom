#!/bin/sh
# Network watchdog for a container that joins the "network" service's namespace (docker-compose.yml: network_mode: service:network).
#
# When the network holder restarts, Docker gives it a NEW namespace; a container that had joined the old one keeps running there with
# no interface but loopback, unreachable. This loop notices (the namespace's eth0 is gone) and stops the container cleanly (SIGTERM to
# PID 1: nginx, or the init that forwards it to the server, which writes back open documents first). Docker's restart policy then
# starts it again inside the holder's new namespace.
#
#   netwatch.sh &        started in the background by the container's entry point when AGASTYA_NETWORK_WATCHDOG=1
IFACE="${AGASTYA_NETWORK_WATCHDOG_IFACE:-eth0}"
# no such interface at start (another network mode): nothing to watch
grep -q "^ *${IFACE}:" /proc/net/dev || exit 0
while sleep "${AGASTYA_NETWORK_WATCHDOG_SECONDS:-5}"; do
  if ! grep -q "^ *${IFACE}:" /proc/net/dev; then
    echo "[netwatch] the shared network namespace lost ${IFACE} (the network service restarted): stopping so Docker restarts this container into the new one" >&2
    kill -TERM 1
    exit 0
  fi
done
