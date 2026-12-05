'use strict';
// The watermark choice (owner's request of 2026-12-04): Automatic, Not Released, Draft and No watermark, as the project's setting and for a single
// build, for S1000D, JSS and JSG, on every page layout of the PDF.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const { boot } = require('./helpers');
const { readPdf } = require('./pdftools');

const PW = 'Correct-Horse-9!';
let h; let admin; let w;

test.before(async () => {
  h = await boot(); admin = new h.Client('admin');
  await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'A' });
  const m = await admin.post('/api/team/users', { username: 'wmboss', fullName: 'Watermark Boss', role: 'project_manager' });
  w = new h.Client('wmboss'); await w.post('/api/auth/login', { username: 'wmboss', password: m.json.tempPassword }); await w.post('/api/auth/onboarding', { username: 'wmboss', password: PW });
});
test.after(async () => { if (h) await h.close(); });

const dirOf = (id) => path.join(h.ws, 'projects', id);
/** [layout name, carries the watermark] of every page layout of an XSL-FO file. */
const layouts = (fo) => [...fo.matchAll(/<fo:simple-page-master\b([^>]*)>([\s\S]*?)<\/fo:simple-page-master>/g)]
  .map((m) => [/master-name="([^"]+)"/.exec(m[1])[1], /<fo:region-body\b[^>]*background-image="[^"]*_watermark/.test(m[2])]);
const svgOf = (id) => { const f = path.join(dirOf(id), '_watermark.svg'); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; };

function check(id, foName, words) {
  const l = layouts(fs.readFileSync(path.join(dirOf(id), foName), 'utf8'));
  assert.ok(l.length > 1, 'the layouts were read');
  if (!words) {
    assert.equal(svgOf(id), null, 'no watermark picture');
    assert.deepEqual(l.filter((x) => x[1]), [], 'no layout is marked');
    return;
  }
  assert.match(svgOf(id), new RegExp(`>${words}<`));
  assert.deepEqual(l.filter((x) => !x[1]).map((x) => x[0]), [], 'every layout is marked, covers and blank pages too');
}

/** How many pages of the project's PDF carry the watermark's words (FOP keeps the text of an SVG picture as text). */
async function stampedPages(id, words) {
  const pdf = await readPdf(path.join(dirOf(id), 'jss-output.pdf'));
  let stamped = 0;
  for (let n = 1; n <= pdf.pageCount; n++) if (pdf.text({ first: n, last: n, mode: 'plain' }).replace(/\s+/g, ' ').includes(words)) stamped++;
  return { pages: pdf.pageCount, stamped };
}

let s1000d;

test('S1000D: each choice for one build is printed on every page layout; the default stays NOT RELEASED', { timeout: 600000 }, async () => {
  const made = await w.post('/api/projects/sample'); assert.equal(made.status, 201, JSON.stringify(made.json)); s1000d = made.json.project.id;
  const U = `/api/projects/${s1000d}`;
  const first = await w.post(`${U}/publish`, {}); assert.equal(first.status, 200, JSON.stringify(first.json).slice(0, 500));
  assert.equal(first.json.mark, 'auto'); assert.equal(first.json.watermark, 'NOT RELEASED'); check(s1000d, 'jss-output.fo', 'NOT RELEASED');
  const draft = await w.post(`${U}/publish`, { watermark: 'draft' }); assert.equal(draft.status, 200, JSON.stringify(draft.json).slice(0, 500));
  assert.equal(draft.json.upToDate, false, 'another choice is another build'); assert.equal(draft.json.watermark, 'DRAFT'); check(s1000d, 'jss-output.fo', 'DRAFT');
  const none = await w.post(`${U}/publish`, { watermark: 'none' }); assert.equal(none.status, 200);
  assert.equal(none.json.watermark, ''); check(s1000d, 'jss-output.fo', null);
  assert.equal((await stampedPages(s1000d, 'DRAFT')).stamped, 0, 'no page of the unmarked PDF says DRAFT');
  const nr = await w.post(`${U}/publish`, { watermark: 'not-released' }); assert.equal(nr.status, 200);
  const count = await stampedPages(s1000d, 'NOT RELEASED');
  assert.ok(count.pages > 0); assert.equal(count.stamped, count.pages, 'every page of the PDF carries the words');
  assert.equal((await w.post(`${U}/publish`, { watermark: 'none' })).status, 200);
  const again = await w.post(`${U}/publish`, { watermark: 'none' }); assert.equal(again.json.upToDate, true, 'the same choice with nothing changed');
  assert.equal(again.json.watermark, '');
  const bad = await w.post(`${U}/publish`, { watermark: 'secret' }); assert.equal(bad.status, 400); assert.equal(bad.json.code, 'BAD_WATERMARK');
});

test('the project setting: saved, used by builds that name no choice, kept by a client that does not send it', { timeout: 600000 }, async () => {
  const U = `/api/projects/${s1000d}`;
  assert.equal((await w.get(`${U}/watermark`)).json.watermark.mark, 'auto');
  assert.equal((await w.put(`${U}/watermark`, { enabled: false, text: '', style: 'diagonal', mark: 'draft' })).status, 200);
  assert.equal((await w.put(`${U}/watermark`, { enabled: true, text: 'COPY', style: 'tiled' })).json.watermark.mark, 'draft');
  assert.equal((await w.put(`${U}/watermark`, { enabled: false, text: '', style: 'diagonal', mark: 'loud' })).status, 400);
  const b = await w.post(`${U}/publish`, {}); assert.equal(b.status, 200); assert.equal(b.json.watermark, 'DRAFT'); check(s1000d, 'jss-output.fo', 'DRAFT');
  // the download is built with the choice it is asked for, else the setting
  assert.equal((await w.get(`${U}/publish/download?watermark=none`)).status, 200); check(s1000d, 'jss-output.fo', null);
  assert.equal((await w.get(`${U}/publish/download`)).status, 200); check(s1000d, 'jss-output.fo', 'DRAFT');
  const file = (await w.get(`${U}/dm-manager`)).json.dms[0].file;
  const p = await w.post(`${U}/publish/preview/${encodeURIComponent(file)}`, { watermark: 'not-released' }); assert.equal(p.status, 200);
  check(s1000d, 'jss-preview.fo', 'NOT RELEASED');
  const audit = (await admin.get('/api/admin/audit?limit=200')).json;
  assert.match(JSON.stringify(audit), /publish\.built[\s\S]*?DRAFT|DRAFT[\s\S]*?publish\.built/);
});

for (const [format, extra, route, fo] of [['jsg', { domain: 'land', manualType: 'uhb' }, 'jsg/build', 'jsg-output.fo'], ['jss', { domain: 'land', manualType: 'uhb' }, 'publish', 'jss-output.fo']]) {
  test(`${format.toUpperCase()}: Draft, Not Released and No watermark reach every page layout`, { timeout: 600000 }, async () => {
    const r = await w.post('/api/projects', { name: `Watermark ${format}`, format, ...extra }); assert.equal(r.status, 201, JSON.stringify(r.json)); const id = r.json.project.id;
    for (const [mark, words] of [['draft', 'DRAFT'], ['none', null], ['not-released', 'NOT RELEASED']]) {
      const b = await w.post(`/api/projects/${id}/${route}`, { watermark: mark }); assert.equal(b.status, 200, JSON.stringify(b.json).slice(0, 600));
      assert.equal(b.json.watermark, words ?? ''); check(id, fo, words);
    }
  });
}
