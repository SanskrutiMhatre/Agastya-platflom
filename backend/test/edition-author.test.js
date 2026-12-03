'use strict';
// A build handed to authors for testing (owner's request of 2026-12-01): a standalone edition whose only account is the Author. No administrator is
// created, offered or creatable, and the author can make and publish a project of every format on their own.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');

process.env.AGASTYA_DEPLOYMENT = 'standalone';
process.env.AGASTYA_DEFAULT_ACCOUNTS = 'author';
delete process.env.AGASTYA_MODE;
const { boot, tmp } = require('./helpers');

const NEW_PW = 'Quiet-harbour-42';
let h; let w;

test.before(async () => {
  h = await boot();
  const { store, audit } = require('../dist/context');
  const { config } = require('../dist/config');
  await require('../dist/services/firstRun').initialiseAccounts({ store, audit, deployment: config.deployment, only: config.defaultAccounts, log: () => undefined });
});
test.after(async () => { await h.close(); });

test('the edition file fills in only what the environment leaves unset, and refuses an unknown account', () => {
  const { withEdition, buildConfig, adminlessEdition } = require('../dist/config');
  const dir = tmp('agastya-edition-'); const file = path.join(dir, 'edition.json');
  assert.deepEqual(withEdition({ A: '1' }, file), { A: '1' }, 'no file: nothing changes');
  fs.writeFileSync(file, JSON.stringify({ deployment: 'standalone', accounts: ['author'] }));
  assert.deepEqual(withEdition({}, file), { AGASTYA_DEPLOYMENT: 'standalone', AGASTYA_DEFAULT_ACCOUNTS: 'author' });
  assert.equal(withEdition({ AGASTYA_DEPLOYMENT: 'server' }, file).AGASTYA_DEPLOYMENT, 'server');
  assert.equal(adminlessEdition(buildConfig(withEdition({}, file))), true);
  assert.equal(adminlessEdition(buildConfig({ AGASTYA_DEPLOYMENT: 'standalone' })), false, 'an ordinary installation has its administrator');
  assert.equal(adminlessEdition(buildConfig({ AGASTYA_DEFAULT_ACCOUNTS: 'author' })), false, 'a common server still sets one up');
  assert.throws(() => buildConfig({ AGASTYA_DEFAULT_ACCOUNTS: 'root' }), /not a default account/);
});

test('only the Author exists, its credentials are the ones shown, and no administrator can be set up', async () => {
  const anyone = new h.Client('anyone');
  const s = (await anyone.get('/api/auth/setup')).json;
  assert.equal(s.setupRequired, false);
  assert.deepEqual(s.defaultCredentials.map((c) => c.username), ['author']);
  const made = await anyone.post('/api/auth/setup', { username: 'boss', password: NEW_PW, fullName: 'Boss' });
  assert.equal(made.status, 403); assert.equal(made.json.code, 'NO_ADMIN_SETUP');
  const { store } = require('../dist/context');
  assert.equal(store.countUsers(), 1); assert.equal(store.countAdmins(), 0);
});

test('the author changes the default password, then makes and publishes a project of each format', { timeout: 600000 }, async () => {
  w = new h.Client('author');
  assert.equal((await w.post('/api/auth/login', { username: 'author', password: 'Author@123' })).status, 200);
  assert.equal((await w.get('/api/projects')).status, 403, 'nothing before the password is changed');
  const changed = await w.post('/api/auth/change-password', { currentPassword: 'Author@123', newPassword: NEW_PW });
  assert.equal(changed.status, 200, JSON.stringify(changed.json));
  if ((await w.get('/api/projects')).status === 401) assert.equal((await w.post('/api/auth/login', { username: 'author', password: NEW_PW })).status, 200);

  const s1000d = await w.post('/api/projects/sample'); assert.equal(s1000d.status, 201, JSON.stringify(s1000d.json));
  const b1 = await w.post(`/api/projects/${s1000d.json.project.id}/publish`); assert.equal(b1.status, 200, JSON.stringify(b1.json).slice(0, 400));
  const own = await w.post('/api/projects', { name: 'My S1000D' }); assert.equal(own.status, 201, JSON.stringify(own.json));
  const jss = await w.post('/api/projects/sample-jss', { domain: 'land' }); assert.equal(jss.status, 201, JSON.stringify(jss.json));
  const b2 = await w.post(`/api/projects/${jss.json.project.id}/publish`); assert.equal(b2.status, 200, JSON.stringify(b2.json).slice(0, 400));
  for (const manualType of ['uhb', 'ispl']) {
    const p = await w.post('/api/projects', { name: `My JSG ${manualType}`, format: 'jsg', domain: 'land', manualType }); assert.equal(p.status, 201, JSON.stringify(p.json));
    const b = await w.post(`/api/projects/${p.json.project.id}/jsg/build`); assert.equal(b.status, 200, JSON.stringify(b.json).slice(0, 400));
  }
});
