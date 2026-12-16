'use strict';
// VAPT 2026-12-16 regressions (docs/audit/VAPT-2026-12.md):
//   D2  a stored SVG with a script must not run as a document of the application's origin;
//   A1b the application's Content-Security-Policy has no 'unsafe-eval';
//   A6  an anonymous caller is not told which source revision the server runs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers');

const PW = 'Correct-Horse-9!';
let h; let admin; let alice; let pid;
const P = (suffix) => `/api/projects/${pid}${suffix}`;

test.before(async () => {
  h = await boot();
  admin = new h.Client('admin');
  await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'Site Admin' });
  const made = await admin.post('/api/team/users', { username: 'alice', fullName: 'Alice Author', role: 'author' });
  alice = new h.Client('alice');
  await alice.post('/api/auth/login', { username: 'alice', password: made.json.tempPassword });
  await alice.post('/api/auth/onboarding', { username: 'alice', password: PW });
  pid = (await alice.post('/api/projects', { name: 'VAPT' })).json.project.id;
});
test.after(async () => { await h.close(); });

const upload = (name, body, type) => {
  const fd = new FormData(); fd.append('file', new Blob([body], { type }), name);
  return alice.req('POST', P('/media'), fd);
};

test('D2: an uploaded SVG is served in a sandbox that runs no script; a PNG keeps the plain API policy', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>fetch("/api/admin/users")</script><rect width="9" height="9"/></svg>';
  assert.equal((await upload('evil.svg', svg, 'image/svg+xml')).status, 200, 'SVG stays an accepted picture format');
  const got = await alice.get(P('/media/evil.svg'));
  assert.equal(got.status, 200);
  assert.match(got.headers.get('content-type'), /image\/svg\+xml/);
  const csp = got.headers.get('content-security-policy') || '';
  assert.match(csp, /default-src 'none'/, csp);
  assert.match(csp, /(^|;\s*)sandbox(;|$)/, csp);
  assert.doesNotMatch(csp, /script-src/, 'no script source is allowed at all');
  assert.equal(got.headers.get('x-content-type-options'), 'nosniff');

  assert.equal((await upload('fine.png', Buffer.from('89504e470d0a1a0a', 'hex'), 'image/png')).status, 200);
  const png = await alice.get(P('/media/fine.png'));
  assert.equal(png.headers.get('content-security-policy'), "frame-ancestors 'self'", 'a raster picture is not a document: unchanged');
  const json = await alice.get(P('/media'));
  assert.equal(json.headers.get('content-security-policy'), "frame-ancestors 'self'", 'JSON answers: unchanged');
});

test('A1b: the application policy allows no eval (WebAssembly compilation only)', async () => {
  const page = await fetch(`${h.base}/login`);
  const scriptSrc = (page.headers.get('content-security-policy') || '').split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src')) || '';
  assert.ok(scriptSrc, 'a script-src directive exists');
  assert.doesNotMatch(scriptSrc, /'unsafe-eval'/, scriptSrc);
  assert.doesNotMatch(scriptSrc, /'unsafe-inline'/, scriptSrc);
});

test('A6: /api/version gives the source revision to a signed-in caller only', async () => {
  const anon = await (await fetch(`${h.base}/api/version`)).json();
  assert.equal(typeof anon.version, 'string');
  assert.ok(anon.schema && typeof anon.schema.compatible === 'boolean', 'the handshake fields stay');
  assert.equal(typeof anon.build.packaged, 'boolean', 'the installer check reads build.packaged');
  assert.ok(!('commit' in anon.build) && !('builtAt' in anon.build), JSON.stringify(anon.build));
  const mine = (await alice.get('/api/version')).json;
  assert.ok('commit' in mine.build && 'builtAt' in mine.build, JSON.stringify(mine.build));
});
