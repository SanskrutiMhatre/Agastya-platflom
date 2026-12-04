'use strict';
// SNS Management of an S1000D project (the former Data Module Manager; owner requests of 2026-12-03 and 2026-12-04): labels on reusable data modules, additional SNS
// structures, ICN numbers from the hierarchy, the project's procedural template, and publications besides the main one.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const { boot } = require('./helpers');

const PW = 'Correct-Horse-9!';
let h; let admin; let boss; let pid; let dms; let labelId; let pubId;
const base = () => `/api/projects/${pid}`;

test.before(async () => {
  h = await boot();
  boss = new h.Client('admin');
  assert.equal((await boss.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'Admin' })).status, 200);
  // the tests act as the Project Manager who owns the project (an administrator creates no projects)
  const made = await boss.post('/api/team/users', { username: 'paula', fullName: 'Paula Manager', role: 'project_manager' });
  assert.equal(made.status, 201, JSON.stringify(made.json));
  admin = new h.Client('paula');
  assert.equal((await admin.post('/api/auth/login', { username: 'paula', password: made.json.tempPassword })).status, 200);
  assert.equal((await admin.post('/api/auth/onboarding', { username: 'paula', password: PW })).status, 200);
  const s = await admin.post('/api/projects/sample'); assert.equal(s.status, 201, JSON.stringify(s.json)); pid = s.json.project.id;
  dms = (await admin.get(`${base()}/dm-manager`)).json.dms;
  assert.equal(dms.length, 3);
});
test.after(async () => { await h.close(); });

test('labels: created once, assigned to several modules, changed and removed without touching a module', async () => {
  const made = await admin.post(`${base()}/dm-labels`, { name: 'Maintenance Manual', color: 'info' });
  assert.equal(made.status, 201, JSON.stringify(made.json)); labelId = made.json.label.id;
  assert.equal((await admin.post(`${base()}/dm-labels`, { name: 'maintenance manual' })).status, 409);
  const ipc = (await admin.post(`${base()}/dm-labels`, { name: 'IPC' })).json.label.id;
  assert.equal((await admin.post(`${base()}/dm-assign`, { dmcs: [dms[0].dmc, dms[1].dmc], add: [labelId, ipc] })).status, 200);
  assert.equal((await admin.post(`${base()}/dm-assign`, { dmcs: ['NOPE'], add: [labelId] })).status, 400);
  assert.equal((await admin.post(`${base()}/dm-assign`, { dmcs: [dms[1].dmc], remove: [ipc] })).status, 200);
  let o = (await admin.get(`${base()}/dm-manager`)).json;
  assert.deepEqual(o.labels.map((l) => [l.name, l.count]), [['Maintenance Manual', 2], ['IPC', 1]]);
  assert.equal((await admin.patch(`${base()}/dm-labels/${ipc}`, { name: 'Parts catalogue' })).status, 200);
  assert.equal((await admin.del(`${base()}/dm-labels/${ipc}`)).status, 200);
  o = (await admin.get(`${base()}/dm-manager`)).json;
  assert.deepEqual(o.dms.map((d) => d.labels.length).sort(), [0, 1, 1]);
});

test('additional SNS structures: created, imported, edited, chosen for a module, and accepted for new modules', async () => {
  const a = await admin.post(`${base()}/sns-sets`, { name: 'Engine variant', format: 'csv', text: 'system,subsystem,assembly,title\n72,,,Engine\n72,10,,Block' });
  assert.equal(a.status, 201, JSON.stringify(a.json));
  const b = await admin.post(`${base()}/sns-sets`, { name: 'Hydraulics' }); assert.equal(b.status, 201);
  assert.equal((await admin.post(`${base()}/sns-sets`, { name: 'hydraulics' })).status, 409);
  const set = b.json.set.id;
  assert.equal((await admin.patch(`${base()}/sns-sets/${set}`, { nodes: [{ path: '29/10', title: 'orphan' }] })).status, 400);
  assert.equal((await admin.patch(`${base()}/sns-sets/${set}`, { nodes: [{ path: '29', title: 'Hydraulic' }, { path: '29/10', title: 'Main' }] })).status, 200);
  assert.equal((await admin.post(`${base()}/dm-assign`, { dmcs: [dms[0].dmc], snsSet: set })).status, 200);
  const o = (await admin.get(`${base()}/dm-manager`)).json;
  assert.equal(o.snsSets.length, 3);
  assert.equal(o.dms.find((d) => d.dmc === dms[0].dmc).snsSet, set);
  const bundle = (await admin.get(`${base()}/s1000d`)).json;
  assert.deepEqual(bundle.snsSets.map((s) => s.name), ['Engine variant', 'Hydraulics']);
  const { newDmProblems } = require('../dist/services/projectConfig');
  const xml = h.sample('DMC-S1KSTUDIO-A-29-10-00-00A-040A-D_001-00_EN-US.XML').replace('systemCode="29" subSystemCode="1"', 'systemCode="72" subSystemCode="1"');
  assert.ok(!newDmProblems(pid, xml).some((p) => /SNS/.test(p)), 'a code of an additional structure fits');
  assert.ok(newDmProblems(pid, xml.replace('systemCode="72"', 'systemCode="99"')).some((p) => /SNS/.test(p)) || !bundle.config.snsEnforced);
  assert.equal((await admin.del(`${base()}/sns-sets/${set}`)).status, 200);
  assert.equal((await admin.get(`${base()}/dm-manager`)).json.dms.find((d) => d.dmc === dms[0].dmc).snsChosen, false);
});

test('ICN numbers are built from the hierarchy and never repeat', async () => {
  const parts = { mic: 'S1KSTUDIO', sdc: 'A', system: '29', subSystem: '1', subSubSystem: '0', assy: '00', rpc: 'A', originator: '00001', variant: 'A', issue: '001', security: '01' };
  const q = new URLSearchParams(parts).toString();
  const first = (await admin.get(`${base()}/icn/next?${q}`)).json;
  assert.equal(first.icn, 'ICN-S1KSTUDIO-A-291000-A-00001-00002-A-001-01');
  const form = new FormData();
  for (const [k, v] of Object.entries(parts)) form.append(k, v);
  form.append('file', new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'], { type: 'image/svg+xml' }), 'x.svg');
  const up = await admin.req('POST', `${base()}/icn`, form);
  assert.equal(up.status, 201, JSON.stringify(up.json)); assert.equal(up.json.name, `${first.icn}.svg`);
  assert.equal((await admin.get(`${base()}/icn/next?${q}`)).json.sequence, '00003');
  assert.equal((await admin.get(`${base()}/icn/next?${q.replace('system=29', 'system=%3F')}`)).status, 400);
});

test('SNS structures: started from a preset, checked before an import writes, and an entry in use stays', async () => {
  const presets = (await admin.get('/api/s1000d/presets')).json.presets;
  const from = await admin.post(`${base()}/sns-sets`, { name: 'From preset', presetId: presets[0].id });
  assert.equal(from.status, 201, JSON.stringify(from.json)); assert.ok(from.json.set.nodes.length > 0);
  const count = async () => (await admin.get(`${base()}/dm-manager`)).json.snsSets.length;
  const before = await count();
  const dry = await admin.post(`${base()}/sns-sets`, { name: 'Dry', format: 'csv', text: 'system,subsystem,assembly,title\n72,,,Engine', dryRun: true });
  assert.equal(dry.status, 200, JSON.stringify(dry.json)); assert.equal(dry.json.set.nodes.length, 1); assert.equal(await count(), before, 'a check writes nothing');
  assert.equal((await admin.post(`${base()}/sns-sets`, { name: 'Bad', format: 'csv', text: 'nonsense', dryRun: true })).status, 400);
  const mine = (await admin.post(`${base()}/sns-sets`, { name: 'In use', format: 'csv', text: 'system,subsystem,assembly,title\n29,,,Hydraulic\n29,10,,Main\n30,,,Ice' })).json.set.id;
  assert.equal((await admin.post(`${base()}/dm-assign`, { dmcs: [dms[0].dmc], snsSet: mine })).status, 200);
  const refused = await admin.patch(`${base()}/sns-sets/${mine}`, { nodes: [{ path: '29', title: 'Hydraulic' }, { path: '30', title: 'Ice' }] });
  assert.equal(refused.status, 409, JSON.stringify(refused.json)); assert.equal(refused.json.code, 'IN_USE');
  assert.equal((await admin.patch(`${base()}/sns-sets/${mine}`, { nodes: [{ path: '29', title: 'Hydraulic' }, { path: '29/10', title: 'Main' }] })).status, 200, 'an unused entry goes');
});

test('a new data module is associated with the SNS structure it was numbered from, and waits unassigned', async () => {
  const set = (await admin.get(`${base()}/dm-manager`)).json.snsSets.find((s) => s.name === 'In use').id;
  const file = 'DMC-S1KSTUDIO-A-29-10-00-01A-040A-D_001-00_EN-US.XML';
  const xml = h.sample('DMC-S1KSTUDIO-A-29-10-00-00A-040A-D_001-00_EN-US.XML').replace('disassyCode="00"', 'disassyCode="01"');
  assert.equal((await admin.post(`${base()}/dms`, { file, xml, snsSet: 'nope' })).status, 400);
  assert.ok(!(await admin.get(`${base()}/dm-manager`)).json.dms.some((d) => d.file === file), 'an unknown structure refuses the module before it is written');
  const made = await admin.post(`${base()}/dms`, { file, xml, snsSet: set });
  assert.equal(made.status, 201, JSON.stringify(made.json)); assert.equal(made.json.unassigned, true);
  const d = (await admin.get(`${base()}/dm-manager`)).json.dms.find((x) => x.file === file);
  assert.equal(d.snsSet, set); assert.deepEqual(d.publications, []);
  assert.equal((await admin.del(`${base()}/dms/${file}`)).status, 200);
});

test('ICN: both S1000D codings, a written one checked, and one ICN names one picture', async () => {
  const cage = (await admin.get(`${base()}/icn/next?method=cage&originator=00009&issue=001&security=01`)).json;
  assert.equal(cage.icn, 'ICN-00009-00001-001-01');
  const send = (fields, name = 'x.png') => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.append(k, v); f.append('file', new Blob([Buffer.from('x')], { type: 'image/png' }), name); return admin.req('POST', `${base()}/icn`, f); };
  const made = await send({ method: 'cage', originator: '00009', issue: '001', security: '01' });
  assert.equal(made.status, 201, JSON.stringify(made.json)); assert.equal(made.json.name, 'ICN-00009-00001-001-01.png');
  assert.equal((await admin.get(`${base()}/icn/next?method=cage&originator=00009&issue=001&security=01`)).json.sequence, '00002');
  const used = (await admin.get(`${base()}/icn/check?icn=icn-00009-00001-001-01`)).json;
  assert.equal(used.usedBy, 'ICN-00009-00001-001-01.png'); assert.equal(used.problem, null);
  assert.match((await admin.get(`${base()}/icn/check?icn=ICN-HELLO`)).json.problem, /Not a valid S1000D ICN/);
  assert.equal((await send({ icn: 'ICN-HELLO' })).json.code, 'BAD_ICN');
  const twice = await send({ icn: 'ICN-00009-00001-001-01' }, 'y.svg.png');
  assert.equal(twice.status, 409); assert.equal(twice.json.code, 'DUPLICATE');
  assert.equal((await send({ icn: 'ICN-S1KSTUDIO-A-291000-A-00001-09999-A-001-01' })).status, 201);
  // the plain upload: the same file name replaces its artwork, the same ICN as another file type is refused
  const upload = (name) => { const f = new FormData(); f.append('kind', 'icn'); f.append('files', new Blob([Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')]), name); return admin.req('POST', `${base()}/graphics`, f); };
  assert.equal((await upload('ICN-00009-00001-001-01.png')).status, 201);
  const twin = await upload('ICN-00009-00001-001-01.svg');
  assert.equal(twin.status, 400); assert.match(twin.json.problems[0], /already used/);
});

test('the procedural template is the project\'s own, checked, and can be reset', async () => {
  assert.equal((await admin.get(`${base()}/proced-template`)).json.template, null);
  const saved = await admin.put(`${base()}/proced-template`, { template: { requiredConditions: ['Power off', ''], supportEquipment: [{ name: 'Wrench', partNumber: 'W-1' }], steps: [{ title: 'Remove', substeps: ['Loosen'] }] } });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.deepEqual(saved.json.template.requiredConditions, ['Power off']); assert.equal(saved.json.template.supportEquipment[0].quantity, '1');
  assert.equal((await admin.get(`${base()}/s1000d`)).json.procedTemplate.steps[0].title, 'Remove');
  assert.equal((await admin.put(`${base()}/proced-template`, { template: { warnings: 'no' } })).status, 400);
  assert.equal((await admin.put(`${base()}/proced-template`, { template: null })).json.template, null);
});

test('publications: made from a label, edited, built, exported, imported, made main and deleted; the main one is untouched meanwhile', { timeout: 600000 }, async () => {
  const mainXml = () => fs.readFileSync(path.join(require('../dist/context').projectDirFor(pid), 'publication.xml'), 'utf8');
  const before = mainXml();
  const made = await admin.post(`${base()}/publications`, { title: 'Operator Manual', pmNumber: '00002', labelId });
  assert.equal(made.status, 201, JSON.stringify(made.json)); pubId = made.json.id;
  assert.equal((await admin.post(`${base()}/publications`, { title: 'Clash', pmNumber: '00002' })).status, 409);
  let one = (await admin.get(`${base()}/publications/${pubId}`)).json;
  assert.equal(one.meta.title, 'Operator Manual'); assert.equal(one.entries[0].type, 'folder'); assert.equal(one.entries[0].children.length, 2);
  const third = (await admin.get(`${base()}/dm-manager`)).json.dms.find((d) => !d.publications.includes(pubId));
  assert.equal((await admin.put(`${base()}/publications/${pubId}`, { baseHash: 'stale', meta: { title: 'x' } })).status, 409);
  const upd = await admin.put(`${base()}/publications/${pubId}`, { baseHash: one.hash, meta: { title: 'Operator Manual & Guide' }, addModules: [third.file], chapter: 0 });
  assert.equal(upd.status, 200, JSON.stringify(upd.json));
  const list = (await admin.get(`${base()}/publications`)).json.publications;
  assert.deepEqual(list.map((p) => [p.main, p.modules]), [[true, 3], [false, 3]]);
  const built = await admin.post(`${base()}/publications/${pubId}/build`);
  assert.equal(built.status, 201, JSON.stringify(built.json).slice(0, 600));
  const pdf = await admin.get(`${base()}/publications/${pubId}/pdf`);
  assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-');
  assert.equal(mainXml(), before, 'the main publication was not touched');
  const xml = (await admin.get(`${base()}/publications/${pubId}/xml`)).buf.toString();
  assert.match(xml, /Operator Manual &amp; Guide/);
  const form = new FormData(); form.append('file', new Blob([xml], { type: 'application/xml' }), 'pm.xml');
  const imp = await admin.req('POST', `${base()}/publications`, form); assert.equal(imp.status, 201, JSON.stringify(imp.json));
  const swap = await admin.post(`${base()}/publications/${pubId}/main`); assert.equal(swap.status, 200, JSON.stringify(swap.json));
  assert.match(mainXml(), /Operator Manual &amp; Guide/);
  assert.equal((await admin.get(`${base()}/publications/${swap.json.previous}`)).status, 200);
  assert.equal((await admin.del(`${base()}/publications/main`)).status, 400);
  assert.equal((await admin.del(`${base()}/publications/${imp.json.id}`)).status, 200);
  assert.equal((await admin.get(`${base()}/publications/..%2Fpublication`)).status, 404);
});
