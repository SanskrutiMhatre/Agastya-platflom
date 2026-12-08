'use strict';
// SNS structures that belong to people, and ICNs numbered without writing them (owner's request of 2026-12-04): an author sees the shared
// structures and their own; a Project Manager and an administrator see all; a module numbered from someone's private structure shows its titles
// only; numbers are reserved in quantity, never twice, take their pictures later; an upload numbers every picture; symbols stay symbols.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const { boot } = require('./helpers');

const PW = 'Correct-Horse-9!';
let h; let admin; let paula; let anna; let ben; let pid; let dms; let annaSet; let sharedSet;
const base = () => `/api/projects/${pid}`;
const svg = (n) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}"/>`);
const names = async (who) => (await who.get(`${base()}/dm-manager`)).json.snsSets.map((s) => s.name);

async function user(username, role) {
  const m = await admin.post('/api/team/users', { username, fullName: `${username} Person`, role }); assert.equal(m.status, 201, JSON.stringify(m.json));
  const c = new h.Client(username);
  await c.post('/api/auth/login', { username, password: m.json.tempPassword }); await c.post('/api/auth/onboarding', { username, password: PW });
  return c;
}
const upload = (who, url, fields, files, key = 'files') => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  for (const [n, bytes] of files) f.append(key, new Blob([bytes], { type: 'image/svg+xml' }), n);
  return who.req('POST', url, f);
};
const PARTS = { method: 'mic', mic: 'S1KSTUDIO', sdc: 'A', system: '29', subSystem: '1', subSubSystem: '0', assy: '00', rpc: 'A', originator: 'F6117', variant: 'A', issue: '001', security: '01' };

test.before(async () => {
  h = await boot(); admin = new h.Client('admin');
  await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'Admin' });
  paula = await user('paula', 'project_manager'); anna = await user('anna', 'author'); ben = await user('ben', 'author');
  pid = (await paula.post('/api/projects/sample')).json.project.id;
  for (const u of ['anna', 'ben']) assert.equal((await paula.post(`${base()}/assign`, { username: u, role: 'editor' })).status, 200);
  dms = (await paula.get(`${base()}/dm-manager`)).json.dms;
});
test.after(async () => { if (h) await h.close(); });

test("an author's structure is theirs: seen by them, the Project Manager and the administrator, not by another author", async () => {
  const made = await anna.post(`${base()}/sns-sets`, { name: 'Anna numbering', format: 'csv', text: 'system,subsystem,assembly,title\n29,,,Anna hydraulics\n29,10,,Anna main line' });
  assert.equal(made.status, 201, JSON.stringify(made.json)); annaSet = made.json.set.id;
  const shared = await paula.post(`${base()}/sns-sets`, { name: 'Programme numbering', format: 'csv', text: 'system,subsystem,assembly,title\n72,,,Engine' });
  assert.equal(shared.status, 201); sharedSet = shared.json.set.id;
  assert.deepEqual(await names(anna), ['Project SNS', 'Anna numbering', 'Programme numbering']);
  assert.deepEqual(await names(ben), ['Project SNS', 'Programme numbering']);
  for (const who of [paula, admin]) assert.deepEqual(await names(who), ['Project SNS', 'Anna numbering', 'Programme numbering']);
  const bundle = (await ben.get(`${base()}/s1000d`)).json;
  assert.deepEqual(bundle.snsSets.map((s) => s.name), ['Programme numbering'], 'the New data module wizard offers no hidden structure');

  // another author can neither change, delete, copy nor use it: for them it does not exist
  assert.equal((await ben.patch(`${base()}/sns-sets/${annaSet}`, { name: 'Taken' })).status, 404);
  assert.equal((await ben.del(`${base()}/sns-sets/${annaSet}`)).status, 404);
  assert.equal((await ben.post(`${base()}/sns-sets`, { name: 'Copy', copyOf: annaSet })).status, 404);
  assert.equal((await ben.post(`${base()}/dm-assign`, { dmcs: [dms[0].dmc], snsSet: annaSet })).status, 400);
  // a shared structure is read, not changed, by an author; nor is a name of a hidden structure given away
  assert.equal((await anna.patch(`${base()}/sns-sets/${sharedSet}`, { name: 'Mine now' })).status, 403);
  assert.equal((await ben.post(`${base()}/sns-sets`, { name: 'Anna numbering' })).status, 201);
  assert.equal((await anna.patch(`${base()}/sns-sets/${annaSet}`, { description: 'mine' })).status, 200);
  assert.equal((await anna.patch(`${base()}/sns-sets/${annaSet}`, { shared: true })).status, 403, 'sharing is the Project Manager’s call');
});

test('a module numbered from a private structure shows its titles, read only; shared, the structure is seen', async () => {
  assert.equal((await anna.post(`${base()}/dm-assign`, { dmcs: [dms[0].dmc], snsSet: annaSet })).status, 200);
  const row = (await ben.get(`${base()}/dm-manager`)).json.dms.find((d) => d.dmc === dms[0].dmc);
  assert.deepEqual(row.snsPrivate, { name: 'Anna numbering', owner: 'anna Person' });
  assert.match(row.snsTitle, /Anna hydraulics/);
  assert.equal((await anna.get(`${base()}/dm-manager`)).json.dms.find((d) => d.dmc === dms[0].dmc).snsPrivate, null);
  assert.equal((await paula.patch(`${base()}/sns-sets/${annaSet}`, { shared: true })).status, 200);
  assert.ok((await names(ben)).filter((n) => n === 'Anna numbering').length === 2, 'his own of that name and hers, now shared');
  assert.equal((await paula.patch(`${base()}/sns-sets/${annaSet}`, { shared: false })).status, 200);
});

test('ICNs in quantity: reserved without a picture, never given twice, valid in both codings, given pictures later', async () => {
  for (const quantity of [0, 101, 1.5, 'many']) assert.equal((await anna.post(`${base()}/icn/reserve`, { parts: PARTS, quantity })).status, 400, `quantity ${quantity}`);
  assert.equal((await ben.post(`${base()}/icn/reserve`, { parts: PARTS, quantity: 1, setId: annaSet })).status, 400, 'not from a structure he cannot see');
  const first = await anna.post(`${base()}/icn/reserve`, { parts: PARTS, quantity: 5, setId: annaSet, path: '29/10', note: 'pump views', titles: ['Pump front view', '', '  Pump side view  '] });
  assert.equal(first.status, 201, JSON.stringify(first.json));
  const icns = first.json.reserved.map((r) => r.icn);
  assert.equal(new Set(icns).size, 5);
  // a title per number, in order: kept trimmed, absent where none was given
  assert.deepEqual(first.json.reserved.map((r) => r.title), ['Pump front view', undefined, 'Pump side view', undefined, undefined]);
  const cage = await ben.post(`${base()}/icn/reserve`, { parts: { ...PARTS, method: 'cage' }, quantity: 100 });
  assert.equal(cage.status, 201);
  const all = [...icns, ...cage.json.reserved.map((r) => r.icn)];
  assert.equal(new Set(all).size, 105);
  for (const icn of all) {
    const c = (await anna.get(`${base()}/icn/check?icn=${icn}`)).json;
    assert.equal(c.problem, null, `${icn}: ${c.problem}`); assert.equal(c.reserved, true); assert.equal(c.usedBy, null);
  }
  const next = (await anna.get(`${base()}/icn/next?${new URLSearchParams(PARTS)}`)).json.icn;
  assert.ok(!all.includes(next), 'the next number is none of the reserved ones');

  // its picture arrives under the reserved number, and the reservation ends
  const placed = await upload(anna, `${base()}/icn`, { icn: icns[0] }, [['view.svg', svg(10)]], 'file');
  assert.equal(placed.status, 201, JSON.stringify(placed.json));
  let list = (await anna.get(`${base()}/icn/reserved`)).json.reserved;
  assert.equal(list.length, 104);
  assert.ok(!list.some((r) => r.icn === icns[0]));
  assert.equal(list.find((r) => r.icn === icns[1]).releasable, true);
  assert.equal(list.find((r) => r.byName === 'ben Person').releasable, false);
  // a title can be added later by the one who reserved the number or the Project Manager, and taken away again
  assert.equal((await ben.post(`${base()}/icn/title`, { icn: icns[1], title: 'Not mine' })).status, 403);
  assert.equal((await anna.post(`${base()}/icn/title`, { icn: icns[1], title: '  Pump rear view  ' })).json.title, 'Pump rear view');
  assert.equal((await paula.post(`${base()}/icn/title`, { icn: icns[1], title: 'Pump rear' })).json.title, 'Pump rear');
  assert.equal((await anna.post(`${base()}/icn/title`, { icn: 'ICN-NO-SUCH', title: 'x' })).status, 404);
  list = (await anna.get(`${base()}/icn/reserved`)).json.reserved;
  assert.equal(list.find((r) => r.icn === icns[1]).title, 'Pump rear');
  assert.equal((await anna.post(`${base()}/icn/title`, { icn: icns[1], title: '' })).json.title, '');
  // released by the one who reserved it, or the Project Manager
  assert.equal((await ben.post(`${base()}/icn/release`, { icns: [icns[1]] })).status, 403);
  assert.equal((await anna.post(`${base()}/icn/release`, { icns: [icns[1]] })).status, 200);
  assert.equal((await paula.post(`${base()}/icn/release`, { icns: cage.json.reserved.map((r) => r.icn) })).status, 200);
  list = (await anna.get(`${base()}/icn/reserved`)).json.reserved;
  assert.deepEqual(list.map((r) => r.icn).sort(), icns.slice(2).sort());
});

test('an upload numbers every picture; symbols stay symbols; one bad file and nothing is added', async () => {
  const before = fs.readdirSync(path.join(h.ws, 'projects', pid, 'csdb')).length;
  const bad = await upload(anna, `${base()}/icn/batch`, PARTS, [['good.svg', svg(1)], ['ICN-WRONG.svg', svg(2)]]);
  assert.equal(bad.status, 400, JSON.stringify(bad.json)); assert.equal(bad.json.code, 'GRAPHICS_REFUSED');
  assert.equal(fs.readdirSync(path.join(h.ws, 'projects', pid, 'csdb')).length, before, 'nothing half added');
  const out = await upload(anna, `${base()}/icn/batch`, { ...PARTS, symbol: 'true', titles: JSON.stringify(['Warning sign', '']) }, [['warning.svg', svg(3)], ['lock.svg', svg(4)]]);
  assert.equal(out.status, 201, JSON.stringify(out.json));
  const [a, b] = out.json.added;
  assert.notEqual(a.icn, b.icn);
  for (const x of out.json.added) assert.match(x.icn, /^ICN-S1KSTUDIO-A-291000-A-F6117-\d{5}-A-001-01$/);
  const reserved = (await anna.get(`${base()}/icn/reserved`)).json.reserved.map((r) => r.icn);
  assert.ok(!reserved.includes(a.icn) && !reserved.includes(b.icn));
  const graphics = (await anna.get(`${base()}/graphics`)).json.graphics;
  assert.equal(graphics.find((g) => g.name === a.name).kind, 'symbol');
  // the title typed with a picture is kept with it; a picture without one can be given one later, and it can be taken away
  assert.equal(graphics.find((g) => g.name === a.name).title, 'Warning sign');
  assert.equal(graphics.find((g) => g.name === b.name).title, undefined);
  assert.equal((await anna.post(`${base()}/icn/title`, { icn: b.icn, title: 'Padlock' })).json.title, 'Padlock');
  assert.equal((await anna.get(`${base()}/graphics`)).json.graphics.find((g) => g.name === b.name).title, 'Padlock');
  assert.equal((await anna.post(`${base()}/icn/title`, { icn: b.icn, title: '' })).json.title, '');
  assert.equal((await anna.get(`${base()}/graphics`)).json.graphics.find((g) => g.name === b.name).title, undefined);
  // the same file under the number it was given is refused: one number, one picture
  const again = await upload(anna, `${base()}/icn/batch`, PARTS, [[a.name, svg(5)]]);
  assert.equal(again.status, 400);
});

test('a new data module is numbered from a structure its author may use, and only that one', async () => {
  const template = h.sample('DMC-S1KSTUDIO-A-29-10-00-00A-040A-D_001-00_EN-US.XML');
  const xml = template.replace('systemCode="29" subSystemCode="1"', 'systemCode="72" subSystemCode="0"');
  const file = 'DMC-S1KSTUDIO-A-72-00-00-00A-040A-D_001-00_EN-US.XML';
  assert.equal((await ben.post(`${base()}/dms`, { file, xml, snsSet: annaSet })).status, 400, 'a hidden structure is refused before anything is written');
  const made = await ben.post(`${base()}/dms`, { file, xml, snsSet: sharedSet });
  assert.equal(made.status, 201, JSON.stringify(made.json));
  assert.equal((await ben.get(`${base()}/dm-manager`)).json.dms.find((d) => d.file === made.json.file).snsSet, sharedSet);
});
