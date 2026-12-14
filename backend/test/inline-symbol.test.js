'use strict';
// Symbols in the text, and so in table cells, of all three formats (owner request of 2026-12-03): a character, or a picture of the project set in the
// line. Saved, checked, listed as used, written back by live editing byte for byte, and printed in the PDF.
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, tmp } = require('./helpers');
const fs = require('node:fs'); const path = require('node:path');
const { pdfText, pdfImageCount } = require('./pdftools');

const PW = 'Correct-Horse-9!';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const CELLS = (cell) => `<cell>Check <symbol src="Media/lamp.png" height="6mm"/> lamp ${cell} Ω ✓</cell><cell><symbol src="Media/lamp.png"/></cell>`;

let h; let w;
test.before(async () => {
  h = await boot(); const admin = new h.Client('admin');
  await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'A' });
  const m = await admin.post('/api/team/users', { username: 'sym', fullName: 'Sym', role: 'author' });
  w = new h.Client('sym'); await w.post('/api/auth/login', { username: 'sym', password: m.json.tempPassword }); await w.post('/api/auth/onboarding', { username: 'sym', password: PW });
});
test.after(async () => { await h.close(); });

const create = async (name, format) => {
  const r = await w.post('/api/projects', { name, format, domain: 'land', manualType: 'uhb' });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const U = `/api/projects/${r.json.project.id}`;
  const form = new FormData(); form.append('kind', 'symbol'); form.append('files', new Blob([PNG], { type: 'image/png' }), 'lamp.png');
  const up = await w.req('POST', `${U}/graphics`, form); assert.ok(up.status < 300, JSON.stringify(up.json));
  return { id: r.json.project.id, U, dir: path.join(h.ws, 'projects', r.json.project.id) };
};
const imagesOf = async (buf) => { const f = path.join(tmp('sym-'), 'x.pdf'); fs.writeFileSync(f, buf); return { n: await pdfImageCount(f), text: await pdfText(f) }; };
const usedBy = async (U) => (await w.get(`${U}/graphics`)).json.graphics.find((g) => g.name === 'lamp.png').usedBy;

test('JSS: a symbol in a table cell is valid, counted as used, written back unchanged by the shared model, and printed', async () => {
  const p = await create('Sym JSS', 'jss');
  const d = (await w.get(`${p.U}/jss`)).json;
  const at = d.xml.indexOf('</title>', d.xml.indexOf('<section'));
  const xml = `${d.xml.slice(0, at + 8)}<table id="symt"><title>Lamps</title><tbody><row>${CELLS('one')}</row></tbody></table>${d.xml.slice(at + 8)}`;
  const saved = await w.put(`${p.U}/jss`, { xml, baseHash: d.hash });
  assert.equal(saved.status, 200, JSON.stringify(saved.json)); assert.equal(saved.json.report.errors, 0, JSON.stringify(saved.json.report.findings));
  assert.equal((await usedBy(p.U)).length, 1);
  const missing = (await w.post(`${p.U}/jss/validate`, { xml: xml.replace('Media/lamp.png" height', 'Media/none.png" height') })).json;
  assert.ok(missing.findings.some((f) => f.rule === 'JSS-GRAPHIC-MISSING'), JSON.stringify(missing.findings));
  const { parseJss, serializeJss } = require('../dist/shared/jss/xml');
  const yj = require('../dist/shared/jss/yjss'); const Y = require('yjs');
  const { DOMParser } = require('@xmldom/xmldom');
  const model = parseJss(xml, new DOMParser({ onError: () => undefined })); const text = serializeJss(model);
  assert.match(text, /<symbol src="Media\/lamp\.png" height="6mm"\/>/);
  const y = new Y.Doc(); yj.loadDoc(y, model);
  assert.equal(serializeJss(yj.readDoc(y)), text, 'the live write-back is the normal save');
  const before = await w.post(`${p.U}/publish`, {}); assert.equal(before.status, 200, JSON.stringify(before.json).slice(0, 600));
  const pdf = await imagesOf((await w.get(`${p.U}/publish/pdf`)).buf);
  assert.ok(pdf.n >= 1); assert.match(pdf.text, /Ω/);
  const fo = fs.readdirSync(p.dir).filter((f) => f.endsWith('.fo')).map((f) => fs.readFileSync(path.join(p.dir, f), 'utf8')).join('');
  assert.match(fo, /external-graphic[^>]*lamp\.png[^>]*content-height="6mm"|content-height="6mm"[^>]*lamp\.png/);
  // alone in its cell: fitted to the cell (never wider than it)
  assert.match(fo, /<fo:external-graphic[^>]*lamp\.png[^>]*width="100%"[^>]*height="5mm"/);
});

test('JSG: a symbol in a table cell is valid, counted as used, kept by the serializer, and printed', async () => {
  const p = await create('Sym JSG', 'jsg');
  const d = (await w.get(`${p.U}/jsg`)).json;
  const cells = CELLS('two').replace(/<cell>([\s\S]*?)<\/cell>/g, '<cell><text>$1</text></cell>');
  const xml = d.xml.replace('<clause id="k1" title="General"><figure title="FIGURE NAME"/></clause>', `<clause id="k1" title="General"><table title="Lamps"><body><row>${cells}</row></body></table></clause>`);
  assert.notEqual(xml, d.xml);
  const saved = await w.put(`${p.U}/jsg`, { xml, baseHash: d.hash });
  assert.equal(saved.status, 200, JSON.stringify(saved.json)); assert.equal(saved.json.report.errors, 0, JSON.stringify(saved.json.report.findings));
  assert.equal((await usedBy(p.U)).length, 1);
  const { readJsg, serializeJsg } = require('../dist/shared/jsg/xml');
  const { DOMParser } = require('@xmldom/xmldom');
  const root = new DOMParser({ onError: () => undefined }).parseFromString(xml, 'application/xml').documentElement;
  assert.match(serializeJsg(readJsg(root)), /<symbol src="Media\/lamp\.png" height="6mm"\/>/);
  const b = await w.post(`${p.U}/jsg/build`, {}); assert.equal(b.status, 200, JSON.stringify(b.json).slice(0, 600));
  const pdf = await imagesOf((await w.get(`${p.U}/jsg/pdf`)).buf);
  assert.ok(pdf.n >= 1); assert.match(pdf.text, /Ω/);
  assert.match(fs.readFileSync(path.join(p.dir, 'jsg-output.fo'), 'utf8'), /lamp\.png[^>]*content-height="6mm"/);
});

test('S1000D: a symbol in a table entry prints in both engines, and one wider than its cell is fitted to it', { timeout: 600000 }, async () => {
  const m = new h.Client('admin'); await m.post('/api/auth/login', { username: 'admin', password: PW });
  const made = await m.post('/api/team/users', { username: 'symp', fullName: 'Sym PM', role: 'project_manager' });
  const p = new h.Client('symp'); await p.post('/api/auth/login', { username: 'symp', password: made.json.tempPassword }); await p.post('/api/auth/onboarding', { username: 'symp', password: PW });
  const pid = (await p.post('/api/projects/sample')).json.project.id; const U = `/api/projects/${pid}`;
  const ICN = 'ICN-SYM-A-000000-A-00001-00001-A-001-01';
  const form = new FormData(); form.append('kind', 'icn'); form.append('files', new Blob([PNG], { type: 'image/png' }), `${ICN}.png`);
  assert.equal((await p.req('POST', `${U}/graphics`, form)).status, 201);
  const file = 'DMC-S1KSTUDIO-A-29-10-00-00A-040A-D_001-00_EN-US.XML';
  const d = (await p.get(`${U}/dms/${file}`)).json;
  const sym = (mm) => `<symbol infoEntityIdent="${ICN}" reproductionHeight="${mm}mm"/>`;
  const table = `<table><tgroup cols="3"><tbody><row><entry><para>Lampcell ${sym(7)}</para></entry><entry><para>${sym(100)}</para></entry><entry><para><symbol infoEntityIdent="${ICN}" reproductionScale="60"/></para></entry></row></tbody></tgroup></table>`;
  const at = d.xml.lastIndexOf('</levelledPara>');
  let xml = d.xml.slice(0, at) + table + d.xml.slice(at);
  xml = xml.replace(/(<!DOCTYPE dmodule \[)/, `$1\n<!NOTATION png SYSTEM "png">\n<!ENTITY ${ICN} SYSTEM "${ICN}.png" NDATA png>`);
  if (!xml.includes(`<!ENTITY ${ICN}`)) xml = xml.replace(/(<dmodule[\s>])/, `<!DOCTYPE dmodule [\n<!NOTATION png SYSTEM "png">\n<!ENTITY ${ICN} SYSTEM "${ICN}.png" NDATA png>\n]>\n$1`);
  const saved = await p.put(`${U}/dms/${file}`, { xml, baseHash: d.hash });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  const dir = require('../dist/context').projectDirFor(pid);
  const walk = (x) => fs.readdirSync(x, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(x, e.name)) : e.name.endsWith('.fo') ? [path.join(x, e.name)] : []));
  for (const pipeline of ['s1000dtofo', 's1000dtojss']) {
    assert.equal((await p.patch(U, { pipeline })).status, 200);
    const built = await p.post(`${U}/publish`, {}); assert.equal(built.status, 200, `${pipeline}: ${JSON.stringify(built.json).slice(0, 600)}`);
    const newest = walk(dir).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
    const graphics = fs.readFileSync(newest, 'utf8').match(/<fo:external-graphic[^>]*ICN-SYM[^>]*>/g) ?? [];
    const big = graphics.find((g) => /content-height="100mm"/.test(g));
    assert.ok(big, `${pipeline}: ${graphics.join('\n')}`);
    assert.match(big, /width="100%"/, `${pipeline}: fitted to the cell`); assert.match(big, /content-width="scale-down-to-fit"/);
    // A symbol sized by @reproductionScale and alone in its cell is fitted to the cell too (direct engine): with no viewport width a wide picture
    // kept its natural width at the icon height and printed across the cell border over the next column (CIWS handbook, date/time strip).
    if (pipeline === 's1000dtofo') {
      const scaled = graphics.find((g) => /content-height="10mm \* 0\.6"/.test(g));
      assert.ok(scaled, `${pipeline}: ${graphics.join('\n')}`);
      assert.match(scaled, /width="100%"/, `${pipeline}: a scaled symbol is fitted to the cell`); assert.match(scaled, /content-width="scale-down-to-fit"/);
    }
  }
});
