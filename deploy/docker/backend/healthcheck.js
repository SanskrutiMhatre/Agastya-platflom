// Container healthcheck of the server: GET /api/ready on the loopback listener (database answers, data folder writable, disk above the floor).
// Exit 0 = healthy. Uses Node's own fetch: the image carries no curl.
const port = process.env.PORT || '4040';
fetch(`http://127.0.0.1:${port}/api/ready`, { signal: AbortSignal.timeout(8000) })
  .then((r) => process.exit(r.status === 200 ? 0 : 1))
  .catch(() => process.exit(1));
