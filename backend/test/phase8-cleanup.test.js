'use strict';
// Phase 8 (docs/phase3/cleanup-backend.md): the performance follow-ups must give the same answers as the slow paths they replace.
//   * storage/atomicWrite.ts writeFilesAtomic: every file written; a failure before the renames changes no target and leaves no temporary
//     file; a failure among the renames names the files already renamed;
//   * the package import's grouped module writes (csdb.createDms): every module, its revision and its document identity, as before; a
//     duplicate inside one group rolls the import back;
//   * deleteDm marks the one document missing, exactly as a full sync of the project would;
//   * BREX and applicability incremental: a validation after an edit equals a validation with every cache emptied.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

process.env.AGASTYA_JOBS = 'inline';
const { boot } = require('./helpers');

const PW = 'Correct-Horse-9!';
const DM_DESC = 'DMC-S1KSTUDIO-A-29-10-00-00A-040A-D_001-00_EN-US.XML';
const DM_PROC = 'DMC-S1KSTUDIO-A-29-10-00-00A-520A-A_001-00_EN-US.XML';
const DM_IPD = 'DMC-S1KSTUDIO-A-29-10-00-00A-421A-A_001-00_EN-US.XML';
let h; let author; let pid; let dir; let csdbDir; let csdbRelPath;

test.before(async () => {
  h = await boot();
  const admin = new h.Client('admin');
  assert.equal((await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'Admin' })).status, 200);
  const made = await admin.post('/api/team/users', { username: 'phase8', fullName: 'Phase Eight', role: 'author' });
  assert.equal(made.status, 201, JSON.stringify(made.json));
  author = new h.Client('phase8');
  assert.equal((await author.post('/api/auth/login', { username: 'phase8', password: made.json.tempPassword })).status, 200);
  assert.equal((await author.post('/api/auth/onboarding', { username: 'phase8', password: PW })).status, 200);
  const p = await author.post('/api/projects', { name: 'Phase eight', pipeline: 's1000dtofo' });
  assert.equal(p.status, 201, JSON.stringify(p.json));
  pid = p.json.project.id;
  dir = path.join(h.ws, 'projects', pid);
  const pj = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  csdbRelPath = pj.csdbDir || 'csdb';
  csdbDir = path.join(dir, csdbRelPath);
  assert.equal((await author.post(`/api/projects/${pid}/dms`, { file: DM_DESC, xml: h.sample(DM_DESC) })).status, 201);
});
test.after(async () => { if (h) await h.close(); });

const temps = (d) => fs.readdirSync(d).filter((f) => /\.tmp-\d+-[0-9a-f]{12}$/.test(f));

test('writeFilesAtomic: all written; a failure before the renames changes nothing; a failure among them names what was renamed', async () => {
  const { writeFilesAtomic, BatchWriteError, atomicFaults } = require('../dist/storage/atomicWrite');
  const d = path.join(h.ws, 'batch-write'); fs.mkdirSync(d, { recursive: true });
  const t = (n) => path.join(d, `f${n}.xml`);
  fs.writeFileSync(t(1), 'old 1'); fs.writeFileSync(t(2), 'old 2');
  await writeFilesAtomic([1, 2, 3, 4].map((n) => ({ target: t(n), data: `new ${n}` })));
  for (const n of [1, 2, 3, 4]) assert.equal(fs.readFileSync(t(n), 'utf8'), `new ${n}`);
  assert.deepEqual(temps(d), []);
  // precommit refuses: no target changes, no temporary file stays
  await assert.rejects(writeFilesAtomic([1, 5].map((n) => ({ target: t(n), data: `newer ${n}` })), () => { throw new Error('refused'); }), /refused/);
  assert.equal(fs.readFileSync(t(1), 'utf8'), 'new 1'); assert.ok(!fs.existsSync(t(5))); assert.deepEqual(temps(d), []);
  // a fault at the second rename: the first is renamed (and named), the rest untouched, no temporary file stays
  let n = 0;
  atomicFaults.beforeRename = () => { if (++n === 2) throw new Error('disk gone'); };
  try {
    const err = await writeFilesAtomic([1, 2, 3].map((k) => ({ target: t(k), data: `third ${k}` }))).then(() => null, (e) => e);
    assert.ok(err instanceof BatchWriteError, String(err));
    assert.deepEqual(err.renamed, [t(1)]);
  } finally { atomicFaults.beforeRename = null; }
  assert.equal(fs.readFileSync(t(1), 'utf8'), 'third 1'); assert.equal(fs.readFileSync(t(2), 'utf8'), 'new 2'); assert.equal(fs.readFileSync(t(3), 'utf8'), 'new 3');
  assert.deepEqual(temps(d), []);
  await assert.rejects(writeFilesAtomic([{ target: t(1), data: 'a' }, { target: t(1), data: 'b' }]), /named twice/);
});

test('grouped module creates: every module with its revision and identity; a duplicate in one group writes nothing', async () => {
  const csdb = require('../dist/services/csdb');
  const { docIndex } = require('../dist/context');
  const actor = { id: 'phase8-test', username: 'phase8' };
  const files = [DM_PROC, DM_IPD];
  // the same identity twice inside one group: refused before anything is written
  const other = 'DMC-S1KSTUDIO-A-29-10-00-00A-520A-B_001-00_EN-US.XML';
  await assert.rejects(csdb.createDms(pid, [{ file: DM_PROC, xml: h.sample(DM_PROC) }, { file: other, xml: h.sample(DM_PROC) }], actor, true), (e) => e.code === 'DUPLICATE_DMC');
  assert.ok(!fs.existsSync(path.join(csdbDir, DM_PROC)) && !fs.existsSync(path.join(csdbDir, other)));
  await csdb.createDms(pid, files.map((f) => ({ file: f, xml: h.sample(f) })), actor, false);
  for (const f of files) {
    assert.equal(fs.readFileSync(path.join(csdbDir, f), 'utf8'), h.sample(f));
    const doc = docIndex.resolve(pid, `${csdbRelPath}/${f}`); assert.ok(doc, `${f} has its identity`);
    const hist = csdb.history(pid, f); assert.equal(hist.length, 1); assert.equal(hist[0].reason, 'create');
  }
  assert.deepEqual(csdb.listDms(pid).map((d) => d.file).sort(), [DM_DESC, ...files].sort());
  assert.deepEqual(temps(csdbDir), []);
  // the identity of a module the project holds, under another name; and the existing name itself: refused, nothing changed
  await assert.rejects(csdb.createDms(pid, [{ file: other, xml: h.sample(DM_PROC) }], actor, true), (e) => e.code === 'DUPLICATE_DMC');
  await assert.rejects(csdb.createDms(pid, [{ file: DM_PROC, xml: h.sample(DM_PROC) }], actor, true), (e) => e.code === 'ALREADY_EXISTS');
  assert.ok(!fs.existsSync(path.join(csdbDir, other)));
  assert.deepEqual(temps(csdbDir), []);
  for (const f of files) await csdb.deleteDm(pid, f, { ...actor, role: 'admin' }, 'owner');
});

test('deleteDm marks the one document missing, as a full sync of the project would', async () => {
  const { docIndex, projectDirFor } = require('../dist/context');
  assert.equal((await author.post(`/api/projects/${pid}/dms`, { file: DM_PROC, xml: h.sample(DM_PROC) })).status, 201);
  const rel = `${csdbRelPath}/${DM_PROC}`;
  // (a module created again under a name deleted earlier keeps its row's missing mark until the next full sync, as before phase 8)
  await docIndex.syncProject(pid, projectDirFor(pid), new Date().toISOString());
  const before = docIndex.resolve(pid, rel); assert.ok(before && !before.missing_at);
  assert.equal((await author.del(`/api/projects/${pid}/dms/${DM_PROC}`)).status, 200);
  const after = docIndex.resolve(pid, rel);
  assert.equal(after.id, before.id, 'identity kept'); assert.ok(after.missing_at, 'marked missing');
  const rows = JSON.stringify(docIndex.listForProject(pid));
  await docIndex.syncProject(pid, projectDirFor(pid), new Date().toISOString());
  assert.equal(JSON.stringify(docIndex.listForProject(pid)), rows, 'a full sync changes nothing more');
  // created again: the same identity comes back
  assert.equal((await author.post(`/api/projects/${pid}/dms`, { file: DM_PROC, xml: h.sample(DM_PROC) })).status, 201);
  const again = docIndex.resolve(pid, rel); assert.equal(again.id, before.id);
});

test('BREX and applicability incremental: a validation after an edit equals one with every cache emptied', async () => {
  const validation = require('../dist/services/validation');
  const brex = require('../dist/services/brex');
  const applic = require('../dist/services/applicability');
  const strip = (r) => JSON.stringify({ issues: r.issues.map(({ id: _id, ...i }) => i), summary: r.summary, notes: r.notes, brexChecked: r.brexChecked });
  await validation.runValidation(pid, { brex: true });
  await validation.runValidation(pid, { brex: true });
  const f = path.join(csdbDir, DM_DESC);
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/<techName>[^<]*<\/techName>/, '<techName>Edited for phase 8</techName>').replace('<description>', '<description><para applicRefId="nowhere">x</para>'));
  const incremental = await validation.runValidation(pid, { brex: true });
  brex.clearBrexResults(); brex.clearBrexModuleFacts(); applic.clearApplicKept();
  const full = await validation.runValidation(pid, { brex: true });
  assert.equal(strip(incremental), strip(full));
  assert.ok(incremental.issues.some((i) => /applicRefId="nowhere"/.test(i.detail ?? '')), 'the edit is seen by the applicability check');
});
