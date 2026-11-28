'use strict';
// Final verification (2-hour soak, 20 authors, 145,000 requests): two saves answered 500 with "EPERM: operation not permitted, rename" because
// Windows does not replace a file that another program (a virus scan, the indexer, a backup tool) holds open without FILE_SHARE_DELETE, and
// the old retry (8 tries, ~540 ms, blocking pauses) gave up. This test holds the target open the way such a program does, from a separate
// PowerShell process ([System.IO.File]::Open(path, 'Open', 'Read', 'Read'): read sharing only, no delete sharing), and checks:
//   * the lock is real (a plain rename over the file fails with EPERM); a handle open in this process blocks a replace too (measured: libuv's
//     FILE_SHARE_DELETE is not enough for MoveFileExW to replace an open file) and is waited for; a watched folder (fs.watch) blocks nothing;
//   * the zip writer (backup, archive export) holds a small file only for one synchronous read, so it can never overlap a save;
//   * a save meeting a 1.5 s lock succeeds once the lock goes, and the server's event loop stays responsive meanwhile (timer lateness);
//   * a lock longer than the retry window answers 503 FILE_BUSY with Retry-After, the file is unchanged, no temporary file stays, and the
//     refusal is audited; the sync writer gives up within its short budget with FileBusyError;
//   * the grouped writer (package import) waits the same way;
//   * the live co-editing write-back keeps the changes and writes them by itself once the lock goes.

process.env.AGASTYA_COLLAB_WRITEBACK_MS = '1500';
process.env.AGASTYA_COLLAB_PERSIST_MS = '20';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { boot, tmp } = require('./helpers');

const SKIP = process.platform !== 'win32' && 'Windows sharing violations (a file held open without FILE_SHARE_DELETE) do not exist on this platform';
const PW = 'Correct-Horse-9!';
const DM = 'DMC-S1KSTUDIO-A-29-10-00-00A-040A-D_001-00_EN-US.XML';
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Hold `file` open from another process without delete sharing for `ms` (from the moment it is open). Resolves once it IS open; `.released` when it let go. */
function holdLock(file, ms) {
  const ps = `$ErrorActionPreference='Stop'; $f=[System.IO.File]::Open('${file.replace(/'/g, "''")}','Open','Read','Read'); [Console]::Out.WriteLine('locked'); [Console]::Out.Flush(); Start-Sleep -Milliseconds ${ms}; $f.Close(); [Console]::Out.WriteLine('released')`;
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let out = ''; let err = '';
  const released = new Promise((resolve) => p.on('exit', (code) => resolve({ code, out, err })));
  return new Promise((resolve, reject) => {
    p.stderr.on('data', (d) => { err += d; });
    p.stdout.on('data', (d) => { out += d; if (/locked/.test(out)) resolve({ released, at: Date.now() }); });
    p.on('exit', (code) => { if (!/locked/.test(out)) reject(new Error(`the lock helper ended (${code}) before it held the file: ${err}`)); });
  });
}

/** Measure how late a 10 ms timer fires while `fn` runs: the event loop's responsiveness. */
async function lateness(fn) {
  let worst = 0; let expected = Date.now() + 10;
  const t = setInterval(() => { const now = Date.now(); worst = Math.max(worst, now - expected); expected = now + 10; }, 10);
  try { const result = await fn(); return { result, worst }; } finally { clearInterval(t); }
}

const temps = (dir) => fs.readdirSync(dir).filter((n) => /\.tmp-\d+-[0-9a-f]{12}$/.test(n));

let h; let admin; let owner; let pid; let csdbDir; let dmPath;

async function person(username) {
  const made = await admin.post('/api/team/users', { username, fullName: username, role: 'author' });
  assert.equal(made.status, 201, JSON.stringify(made.json));
  const c = new h.Client(username);
  assert.equal((await c.post('/api/auth/login', { username, password: made.json.tempPassword })).status, 200);
  assert.equal((await c.post('/api/auth/onboarding', { username, password: PW })).status, 200);
  return c;
}

test.before(async () => {
  if (SKIP) return;
  h = await boot({ ws: true });
  require('../dist/services/collab/rooms').start();
  admin = new h.Client('admin');
  assert.equal((await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'Admin' })).status, 200);
  owner = await person('busyolga');
  pid = (await owner.post('/api/projects', { name: 'File busy' })).json.project.id;
  assert.equal((await owner.post(`/api/projects/${pid}/dms`, { file: DM, xml: h.sample(DM) })).status, 201);
  const { content } = require('../dist/context');
  const { csdbRel, readProjectJson } = require('../dist/services/projects');
  csdbDir = content.pathOf(pid, csdbRel(readProjectJson(pid)));
  dmPath = path.join(csdbDir, DM);
});
test.after(async () => { if (SKIP) return; try { await require('../dist/services/collab/rooms').stop(); } catch { /* */ } if (h) await h.close(); });

test('the lock is real (a plain rename fails with EPERM); an open handle in this process blocks it too and is waited for; a watched folder does not', { skip: SKIP, timeout: 60_000 }, async () => {
  const { writeFileAtomic, writeFileAtomicAsync } = require('../dist/storage/atomicWrite');
  const dir = tmp('busy-real-'); const f = path.join(dir, 'doc.xml'); const other = path.join(dir, 'other.xml');
  fs.writeFileSync(f, 'old'); fs.writeFileSync(other, 'new');
  const lock = await holdLock(f, 1500);
  assert.throws(() => fs.renameSync(other, f), (e) => ['EPERM', 'EACCES', 'EBUSY'].includes(e.code), 'Windows refuses to replace a file held open without delete sharing');
  await lock.released;
  // Measured here (Windows Server 2025, Node 22): libuv opens with FILE_SHARE_DELETE, but a rename that REPLACES an open file still fails
  // (MoveFileExW without POSIX semantics), so an async reader in this process (a zip stream, a sendFile) blocks it as well: the async writer waits
  const fd = fs.openSync(f, 'r');
  assert.throws(() => fs.renameSync(other, f), (e) => e.code === 'EPERM', 'a Node handle blocks a replace too');
  setTimeout(() => fs.closeSync(fd), 300);
  await writeFileAtomicAsync(f, 'written once the reader closed');
  assert.equal(fs.readFileSync(f, 'utf8'), 'written once the reader closed');
  // the CSDB watcher holds the folder (fs.watch), not the files: no wait at all
  const w = fs.watch(dir, { persistent: false }, () => undefined);
  try { writeFileAtomic(f, 'written under a watcher'); } finally { w.close(); }
  assert.equal(fs.readFileSync(f, 'utf8'), 'written under a watcher');
  fs.unlinkSync(other);
  assert.deepEqual(temps(dir), []);
});

test('the zip writer (backup, archive export) does not hold a small file open while its output is backed up', { skip: SKIP, timeout: 60_000 }, async () => {
  const { writeFileAtomic } = require('../dist/storage/atomicWrite');
  const { ZipStreamWriter } = require('../dist/services/zipio');
  const { Writable } = require('node:stream');
  const dir = tmp('busy-zip-'); const f = path.join(dir, 'DMC-X.XML');
  fs.writeFileSync(f, 'x'.repeat(2 * 1024 * 1024));                 // 2 MB: more than the stream's buffers, so a stream would stay open
  let release; const gate = new Promise((r) => { release = r; });
  const slow = new Writable({ highWaterMark: 16, write(_c, _e, cb) { void gate.then(() => cb()); } });   // a download that does not drain
  const zip = new ZipStreamWriter(slow);
  const adding = zip.addFile('DMC-X.XML', f);
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
  const t0 = Date.now();
  writeFileAtomic(f, 'saved while the zip waited');                 // the sync writer: would fail with FileBusyError if the file were still open
  assert.ok(Date.now() - t0 < 200, 'no wait: the zip writer had already closed the file');
  release(); await adding;
  assert.equal(fs.readFileSync(f, 'utf8'), 'saved while the zip waited');
});

test('a save meeting a 1.5 s lock succeeds once the lock goes, and the event loop stays responsive while it waits', { skip: SKIP, timeout: 60_000 }, async () => {
  const got = (await owner.get(`/api/projects/${pid}/dms/${DM}`)).json;
  const xml = got.xml.replace(/<\/dmAddressItems>/, '</dmAddressItems><!-- saved through a lock -->');
  assert.notEqual(xml, got.xml);
  const lock = await holdLock(dmPath, 1500);
  const t0 = Date.now();
  const { result: res, worst } = await lateness(() => owner.put(`/api/projects/${pid}/dms/${DM}`, { xml, baseHash: got.hash }));
  const took = Date.now() - t0;
  const rel = await lock.released;
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.ok(took >= 900, `the save waited for the lock (${took} ms)`);
  assert.ok(worst < 100, `a 10 ms timer was at most ${worst} ms late while the save waited (the wait does not block the server)`);
  assert.equal(rel.code, 0, rel.err);
  assert.equal(fs.readFileSync(dmPath, 'utf8'), xml, 'the new file is in place');
  assert.equal(res.json.hash, sha(xml));
  assert.deepEqual(temps(csdbDir), [], 'no temporary file stays');
  console.log(`# save through a 1.5 s lock: ${took} ms, worst timer lateness ${worst} ms`);
});

test('a lock longer than the retry window: 503 FILE_BUSY with Retry-After, the file unchanged, no temporary file, audited', { skip: SKIP, timeout: 60_000 }, async () => {
  const before = fs.readFileSync(dmPath, 'utf8');
  const got = (await owner.get(`/api/projects/${pid}/dms/${DM}`)).json;
  assert.equal(got.xml, before);
  const xml = before.replace(/<\/dmAddressItems>/, '</dmAddressItems><!-- never lands -->');
  const lock = await holdLock(dmPath, 7000);
  const t0 = Date.now();
  const { result: res, worst } = await lateness(() => owner.req('PUT', `/api/projects/${pid}/dms/${DM}`, { xml, baseHash: got.hash }));
  const took = Date.now() - t0;
  assert.equal(res.status, 503, JSON.stringify(res.json));
  assert.equal(res.json.code, 'FILE_BUSY');
  assert.match(res.json.error, /in use by another program/);
  assert.ok(!JSON.stringify(res.json).includes(csdbDir), 'the answer does not name server paths');
  assert.equal(res.headers.get('retry-after'), '5');
  assert.ok(took >= 4500 && took < 7000, `gave up after the 5 s window (${took} ms)`);
  assert.ok(worst < 100, `event loop responsive while waiting (worst ${worst} ms)`);
  assert.equal(fs.readFileSync(dmPath, 'utf8'), before, 'the file is the whole old one (readable even while locked)');
  assert.deepEqual(temps(csdbDir), [], 'no temporary file stays');
  await lock.released;
  const rows = (await admin.get('/api/admin/audit?action=file.busy')).json.entries;
  const row = rows.find((e) => e.action === 'file.busy');
  assert.ok(row, 'the refusal is audited');
  assert.match(JSON.stringify(row.meta ?? row), /DMC-S1KSTUDIO-A-29-10-00-00A-040A-D_001-00_EN-US\.XML/, 'naming the file');
  // the lock is gone: the same save, sent again, goes through (the version check still holds: the file never changed)
  const again = await owner.put(`/api/projects/${pid}/dms/${DM}`, { xml, baseHash: got.hash });
  assert.equal(again.status, 200, JSON.stringify(again.json));
  assert.equal(fs.readFileSync(dmPath, 'utf8'), xml);
  console.log(`# 7 s lock: answered 503 FILE_BUSY after ${took} ms, worst timer lateness ${worst} ms`);
});

test('the sync writer gives up within its short budget (FileBusyError); the grouped writer waits without blocking', { skip: SKIP, timeout: 60_000 }, async () => {
  const { writeFileAtomic, writeFilesAtomic, FileBusyError, atomicTuning } = require('../dist/storage/atomicWrite');
  const dir = tmp('busy-sync-'); const f = path.join(dir, 'a.xml'); const g = path.join(dir, 'b.xml');
  fs.writeFileSync(f, 'old a'); fs.writeFileSync(g, 'old b');
  let lock = await holdLock(f, 3000);
  const t0 = Date.now();
  assert.throws(() => writeFileAtomic(f, 'new a'), (e) => e instanceof FileBusyError && e.code === 'FILE_BUSY' && e.file === f);
  const took = Date.now() - t0;
  assert.ok(took >= atomicTuning.syncBudgetMs - 50 && took < atomicTuning.syncBudgetMs + 400, `sync budget kept (${took} ms)`);
  assert.equal(fs.readFileSync(f, 'utf8'), 'old a'); assert.deepEqual(temps(dir), []);
  await lock.released;
  // the grouped writer (package import): the second file is locked for 1.5 s; both land, the loop stays free
  lock = await holdLock(g, 1500);
  const { worst } = await lateness(() => writeFilesAtomic([{ target: f, data: 'new a' }, { target: g, data: 'new b' }]));
  await lock.released;
  assert.equal(fs.readFileSync(f, 'utf8'), 'new a'); assert.equal(fs.readFileSync(g, 'utf8'), 'new b');
  assert.ok(worst < 100, `grouped write waited without blocking (worst ${worst} ms)`);
  assert.deepEqual(temps(dir), []);
});

test('live co-editing: a write-back that meets a long lock keeps the changes and writes them by itself once the lock goes', { skip: SKIP, timeout: 90_000 }, async () => {
  const { CollabClient, findEl, firstText, until } = require('./helpers-collab');
  const c = new CollabClient(h.base, owner.cookie); await c.open();
  try {
    const room = `${pid}/dm/${DM}`;
    const j = await c.join(room); assert.ok(!j.error, JSON.stringify(j.error));
    const para = findEl(j.room.doc.getXmlFragment('xml'), 'para'); const t = firstText(para);
    assert.ok(t, 'the module has a paragraph');
    const lock = await holdLock(dmPath, 7000);
    t.insert(0, 'LIVE-THROUGH-LOCK ');
    assert.ok(await c.settled(room), 'the change is acknowledged (it is in the co-editing log)');
    const fl = await c.flush(room, true);                      // Save while the file is locked: waits the window, then is told
    assert.ok(fl, 'FLUSHED');
    const warned = c.frames.find((m) => m.room === room && m.type === c.proto.MSG.ERROR && m.error?.code === 'WRITE_BACK_REFUSED');
    assert.ok(warned && /in use by another program/.test(warned.error.message), 'the room says the file is busy and will be written again');
    assert.doesNotMatch(fs.readFileSync(dmPath, 'utf8'), /LIVE-THROUGH-LOCK/, 'not written while locked');
    await lock.released;
    // nobody types again: the retry scheduled by the failed write-back writes the file
    assert.ok(await until(() => /LIVE-THROUGH-LOCK/.test(fs.readFileSync(dmPath, 'utf8')), 15_000), 'written by the retry once the lock went');
    assert.deepEqual(temps(csdbDir), []);
    const hist = (await owner.get(`/api/projects/${pid}/dms/${DM}/history`)).json.revisions;
    assert.equal(hist[0].reason, 'collab', 'the Save\'s revision is kept');
  } finally { c.close(); }
});
