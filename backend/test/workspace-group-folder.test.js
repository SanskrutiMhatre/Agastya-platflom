'use strict';
// 2026-12-08: a project a person reaches through a GROUP grant (WP-27) is listed on the Projects page, but the Workspace page hid it when the
// project sits in a folder the person has no folder grant for: the folder rule counted direct memberships only. The Workspace must show every
// project the person can open, in its folder; a folder with nothing of theirs stays hidden.

const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers');

const PW = 'Correct-Horse-9!';
let h; let admin; let owner; let gail;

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
  owner = await person('ownen'); gail = await person('gail');
});
test.after(async () => { if (h) await h.close(); });

test('a project shared with a group shows on the Workspace of its members, in its folder; other folders stay hidden', async () => {
  const shared = await owner.post('/api/projects', { name: 'Group Pump', folder: 'Hydraulics', pipeline: 's1000dtofo' });
  assert.equal(shared.status, 201, JSON.stringify(shared.json));
  const other = await owner.post('/api/projects', { name: 'Private Pump', folder: 'Secret Folder', pipeline: 's1000dtofo' });
  assert.equal(other.status, 201, JSON.stringify(other.json));
  const pid = shared.json.project.id;

  const g = await admin.post('/api/admin/groups', { name: 'Pump team' });
  assert.equal(g.status, 201, JSON.stringify(g.json));
  assert.equal((await admin.post(`/api/admin/groups/${g.json.group.id}/members`, { username: 'gail' })).status, 201);
  assert.equal((await owner.put(`/api/projects/${pid}/access/groups/${g.json.group.id}`, { role: 'editor' })).status, 200);

  const listed = (await gail.get('/api/projects')).json.projects.map((p) => p.id);
  assert.deepEqual(listed, [pid], 'the Projects page lists it (and only it)');

  const ws = (await gail.get('/api/workspace')).json;
  const inWs = [...ws.ungrouped, ...ws.folders.flatMap((f) => f.projects)].map((p) => p.id);
  assert.deepEqual(inWs, [pid], 'the Workspace shows it too');
  assert.deepEqual(ws.folders.map((f) => f.name), ['Hydraulics'], 'in its own folder; a folder with nothing of hers is not shown');
});
