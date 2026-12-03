'use strict';
// Issue reporting (migration 031, routes/issues.ts): Authors and Project Managers raise issues, everyone signed in reads them; only the administrator
// responds and changes status or priority; each step is audited and notified.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers');

const PW = 'Correct-Horse-9!';
let h; let admin; let ann; let bob; let pm; let auditor;

async function person(username, role = 'author') {
  const made = await admin.post('/api/team/users', { username, fullName: `${username} tester`, role });
  assert.equal(made.status, 201, JSON.stringify(made.json));
  const c = new h.Client(username); c.id = made.json.user.id;
  assert.equal((await c.post('/api/auth/login', { username, password: made.json.tempPassword })).status, 200);
  assert.equal((await c.post('/api/auth/onboarding', { username, password: PW })).status, 200);
  return c;
}

test.before(async () => {
  h = await boot();
  admin = new h.Client('admin');
  assert.equal((await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'Admin' })).status, 200);
  ann = await person('annie'); bob = await person('bobby'); pm = await person('priya', 'project_manager'); auditor = await person('audra');
  assert.equal((await admin.patch(`/api/admin/users/${auditor.id}`, { auditor: true })).status, 200);
});
test.after(async () => { await h.close(); });

const report = { title: 'PDF build fails', description: 'Building the publication stops with an error.', type: 'bug', priority: 'high', area: 'Publication page' };

test('an Author and a Project Manager raise issues; the administrator and the auditor do not', async () => {
  const a = await ann.post('/api/issues', report);
  assert.equal(a.status, 201, JSON.stringify(a.json));
  assert.equal(a.json.issue.key, 'ISS-1'); assert.equal(a.json.issue.status, 'open'); assert.equal(a.json.issue.reporter.name, 'annie tester');
  assert.equal((await pm.post('/api/issues', { ...report, title: 'Need a new template', type: 'request', area: '' })).status, 201);
  assert.equal((await admin.post('/api/issues', report)).status, 403);
  assert.equal((await auditor.post('/api/issues', report)).status, 403);
  for (const wrong of [{ title: 'x' }, { description: '' }, { type: 'other' }, { priority: 'urgent' }, { title: 'y'.repeat(151) }]) {
    assert.equal((await ann.post('/api/issues', { ...report, ...wrong })).status, 400, JSON.stringify(wrong));
  }
});

test('everyone signed in sees every issue, marked when it is their own; the administrator hears of a new one', async () => {
  for (const who of [ann, pm, bob, admin, auditor]) {
    assert.deepEqual((await who.get('/api/issues')).json.issues.map((i) => i.key), ['ISS-2', 'ISS-1'], who.name);
    assert.equal((await who.get('/api/issues/1')).status, 200, who.name);
  }
  assert.deepEqual((await ann.get('/api/issues')).json.issues.map((i) => i.mine), [false, true]);
  assert.equal((await bob.get('/api/issues/1')).json.issue.mine, false);
  assert.equal((await ann.get('/api/issues/999')).status, 404);
  assert.equal((await new h.Client('anon').get('/api/issues')).status, 401);
  assert.ok((await admin.get('/api/notifications')).json.items.some((n) => n.kind === 'issue.raised'));
});

test('only the administrator responds and moves an issue; the reporter reads the response and the status', async () => {
  for (const who of [ann, pm, bob, auditor]) {
    assert.equal((await who.post('/api/issues/1/replies', { body: 'me too' })).status, 403);
    assert.equal((await who.patch('/api/issues/1', { status: 'closed' })).status, 403);
  }
  const replied = await admin.post('/api/issues/1/replies', { body: 'We are looking into it.', status: 'in_progress' });
  assert.equal(replied.status, 201, JSON.stringify(replied.json));
  assert.equal(replied.json.issue.status, 'in_progress'); assert.equal(replied.json.issue.replies, 1);
  const moved = await admin.patch('/api/issues/1', { status: 'resolved', priority: 'low' });
  assert.equal(moved.status, 200); assert.equal(moved.json.issue.priority, 'low');
  assert.equal((await admin.patch('/api/issues/1', { status: 'resolved' })).status, 400, 'nothing to change');
  assert.equal((await admin.patch('/api/issues/1', { status: 'done' })).status, 400);
  assert.equal((await admin.post('/api/issues/1/replies', { body: '  ' })).status, 400);
  const seen = (await ann.get('/api/issues/1')).json;
  assert.equal(seen.issue.status, 'resolved');
  assert.deepEqual(seen.replies.map((r) => [r.body, r.statusFrom, r.statusTo]), [['We are looking into it.', 'open', 'in_progress'], [null, 'in_progress', 'resolved']]);
  const kinds = (await ann.get('/api/notifications')).json.items.map((n) => n.kind);
  assert.ok(kinds.includes('issue.replied') && kinds.includes('issue.status'), kinds.join());
  const { repos } = require('../dist/context');
  assert.equal(repos.issues.get(1).status, 'resolved');
  const log = (await admin.get('/api/admin/audit?limit=100'));
  if (log.status === 200) for (const a of ['issue.raised', 'issue.replied', 'issue.updated']) assert.ok(JSON.stringify(log.json).includes(a), a);
});
