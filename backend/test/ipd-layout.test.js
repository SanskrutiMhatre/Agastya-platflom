'use strict';
// The illustrated parts list in the published PDF (owner's request of 2026-12-04): each figure followed by its own parts table, whose title and
// column headings repeat on every page it runs onto; rows that name no figure listed afterwards.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const { boot, DM21 } = require('./helpers');
const { readPdf } = require('./pdftools');

const PW = 'Correct-Horse-9!';
const FIX = path.join(DM21, '5-0');
let h; let w;

test.before(async () => {
  h = await boot(); const admin = new h.Client('admin');
  await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'A' });
  const m = await admin.post('/api/team/users', { username: 'ines', fullName: 'Ines Parts', role: 'author' });
  w = new h.Client('ines'); await w.post('/api/auth/login', { username: 'ines', password: m.json.tempPassword }); await w.post('/api/auth/onboarding', { username: 'ines', password: PW });
});
test.after(async () => { await h.close(); });

const row = (fig, item, part, name) => `<catalogSeqNumber figureNumber="${fig}" item="${item}" indenture="1"><itemSeqNumber itemSeqNumberValue="00A"><quantityPerNextHigherAssy>1</quantityPerNextHigherAssy><partRef manufacturerCodeValue="00000" partNumberValue="${part}"/><partSegment><itemIdentData><descrForPart>${name}</descrForPart></itemIdentData></partSegment></itemSeqNumber></catalogSeqNumber>`;
const icn = (n) => `ICN-EXAMPLE-A-000000-A-00000-0000${n}-A-001-01`;

test('each illustration is printed with its own parts table, continued with its headings; other rows follow', { timeout: 600000 }, async () => {
  const pr = await w.post('/api/projects', { name: 'Parts layout', pipeline: 's1000dtofo', s1000d: { mic: 'EXAMPLE', issue: '5.0', responsiblePartner: { code: '00000', name: 'Example Company' } } });
  const U = `/api/projects/${pr.json.project.id}`; const dir = path.join(h.ws, 'projects', pr.json.project.id);
  for (const n of [1, 2]) fs.writeFileSync(path.join(dir, 'csdb', `${icn(n)}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="120mm" height="90mm" viewBox="0 0 120 90"><rect x="${n * 5}" y="5" width="60" height="60" fill="none" stroke="black"/></svg>`);
  const file = fs.readdirSync(FIX).find((f) => /-941A-D_/.test(f));
  let xml = fs.readFileSync(path.join(FIX, file), 'utf8');
  const doctype = `<!DOCTYPE dmodule [<!NOTATION svg SYSTEM "svg">${[1, 2].map((n) => `<!ENTITY ${icn(n)} SYSTEM "${icn(n)}.svg" NDATA svg>`).join('')}]>`;
  xml = xml.replace(/<!DOCTYPE[^[>]*(\[[\s\S]*?\]\s*)?>/, '').replace(/<dmodule/, `${doctype}\n<dmodule`);
  const first = Array.from({ length: 90 }, (_, i) => row('01', String(i + 1).padStart(3, '0'), `ALPHA-${i + 1}`, `Alpha part ${i + 1}`)).join('');
  xml = xml.replace(/<illustratedPartsCatalog>[\s\S]*<\/illustratedPartsCatalog>/, `<illustratedPartsCatalog>
<figure id="fig-0001"><title>Pump unit</title><graphic infoEntityIdent="${icn(1)}"/></figure>
<figure id="fig-0002"><title>Motor unit</title><graphic infoEntityIdent="${icn(2)}"/></figure>
${first}${row('02', '001', 'BRAVO-1', 'Bravo rotor')}${row('07', '001', 'STRAY-1', 'Stray washer')}
</illustratedPartsCatalog>`);
  const made = await w.post(`${U}/dms`, { file, xml }); assert.equal(made.status, 201, JSON.stringify(made.json));
  const ref = `<dmRef><dmRefIdent>${/<dmCode [^>]*\/>/.exec(xml.slice(xml.indexOf('<dmIdent>')))[0]}</dmRefIdent></dmRef>`;
  const pmFile = path.join(dir, 'publication.xml'); const pm = fs.readFileSync(pmFile, 'utf8');
  fs.writeFileSync(pmFile, pm.replace(/<content[\s\S]*<\/content>|<content\s*\/>/, `<content><pmEntry><pmEntryTitle>Parts</pmEntryTitle>${ref}</pmEntry></content>`));
  const built = await w.post(`${U}/publish`, {});
  assert.equal(built.status, 200, JSON.stringify(built.json).slice(0, 600));

  const pdf = await readPdf(path.join(dir, 'jss-output.pdf'));
  const pages = Array.from({ length: pdf.pageCount }, (_, i) => pdf.text({ first: i + 1, last: i + 1, mode: 'plain' }).replace(/\s+/g, ' '));
  const all = pages.join(' | ');
  const at = (s) => { const i = all.indexOf(s); assert.ok(i >= 0, `${s} is printed`); return i; };
  // figure 1, its table, figure 2, its table, then the row that names no figure here
  const order = [at('Parts of Figure 1 - Pump unit'), at('ALPHA-1 '), at('ALPHA-90'), at('Parts of Figure 2 - Motor unit'), at('BRAVO-1'), at('STRAY-1')];
  assert.deepEqual([...order].sort((x, y) => x - y), order, order.join(' '));
  const continued = pages.filter((p) => p.includes('Parts of Figure 1 - Pump unit') && /ALPHA-\d+/.test(p));
  assert.ok(continued.length >= 2, `the table of figure 1 runs onto more pages, each with its title (${continued.length})`);
  for (const p of continued) for (const head of ['Var.', 'Part No.', 'Indenture', 'Nomenclature', 'Model', 'ICY']) assert.ok(p.includes(head), `and its column heading ${head}`);
  // each table holds only its own rows
  const second = pages.find((p) => p.includes('BRAVO-1') && p.includes('Parts of Figure 2'));
  assert.ok(second && !second.includes('ALPHA-1 ') && !second.includes('STRAY-1'));
  assert.equal(all.split('STRAY-1').length - 1, 1);
});
