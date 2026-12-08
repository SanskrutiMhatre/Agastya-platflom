'use strict';
// JSS landscape pages and cover wording (owner's request of 2026-12-08): the head 20 mm and the foot 18 mm from the page edge, both centred; a portrait
// sub-section under a landscape section goes back to portrait; heading numbers are not underlined; the cover's "Code No." wording is the author's.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const { boot } = require('./helpers');
const { readPdf } = require('./pdftools');

const PW = 'Correct-Horse-9!';
let h; let w;
test.before(async () => {
  h = await boot(); const admin = new h.Client('admin');
  await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'A' });
  const m = await admin.post('/api/team/users', { username: 'lands', fullName: 'Land', role: 'author' });
  w = new h.Client('lands'); await w.post('/api/auth/login', { username: 'lands', password: m.json.tempPassword }); await w.post('/api/auth/onboarding', { username: 'lands', password: PW });
});
test.after(async () => { await h.close(); });

test('landscape section with a portrait sub-section, centred head and foot, and the author\'s cover label', { timeout: 300000 }, async () => {
  const r = await w.post('/api/projects', { name: 'Landscape pages', format: 'jss', domain: 'land', manualType: 'uhb' }); assert.equal(r.status, 201);
  const id = r.json.project.id; const U = `/api/projects/${id}`; const g = (await w.get(`${U}/jss`)).json;
  const added = '<section id="zwide" orientation="landscape"><title>Wide section</title><para>WIDETEXT</para>'
    + '<section id="zback" orientation="portrait"><title>Back again</title><para>BACKTEXT</para></section></section>';
  const xml = g.xml.replace('</bookmeta>', '<codeNoLabel>Doc No.</codeNoLabel><codeNo>DN-77</codeNo></bookmeta>').replace('</chapter>', `${added}</chapter>`);
  const put = await w.put(`${U}/jss`, { xml, baseHash: g.hash }); assert.equal(put.status, 200, JSON.stringify(put.json).slice(0, 400));
  const b = await w.post(`${U}/publish`, {}); assert.equal(b.status, 200, JSON.stringify(b.json).slice(0, 300));
  const pdfBuf = (await w.get(`${U}/publish/pdf`)).buf;
  if (process.env.KEEP_PDF) fs.writeFileSync(process.env.KEEP_PDF, pdfBuf);
  const pdf = await readPdf(pdfBuf);
  const fo = fs.readFileSync(path.join(h.ws, 'projects', id, 'jss-output.fo'), 'utf8');

  const first = (await pdf.text({ first: 1, last: 1 })).replace(/\s+/g, ' ');
  assert.match(first, /Doc No\.: DN-77/); assert.ok(!/Code No/.test(first), 'the cover says what the author typed');

  const pageWith = async (word) => { for (let n = 1; n <= pdf.pageCount; n++) if ((await pdf.text({ first: n, last: n })).includes(word)) return n; return 0; };
  const wide = await pdf.pageSize(await pageWith('WIDETEXT')); const back = await pdf.pageSize(await pageWith('BACKTEXT'));
  assert.ok(wide.width > wide.height, 'the landscape section is on a landscape page');
  assert.ok(back.height > back.width, 'its portrait sub-section is on a portrait page');

  const master = /<fo:simple-page-master[^>]*master-name="body-landscape-odd"[^>]*>/.exec(fo)[0];
  assert.match(master, /margin-top="20mm"/); assert.match(master, /margin-bottom="18mm"/);
  assert.match(/<fo:simple-page-master[^>]*master-name="body-odd"[^>]*>/.exec(fo)[0], /margin-top="10mm"/, 'portrait pages are as before');

  // a heading's number is plain, its title underlined
  const heading = /<fo:list-item-label[^>]*>\s*(<fo:block[^>]*>)\s*1\.\d+\s*<\/fo:block>[\s\S]*?<fo:list-item-body[^>]*>\s*(<fo:block[^>]*>)/.exec(fo);
  assert.ok(heading, 'a numbered heading is in the FO');
  assert.ok(!heading[1].includes('underline'), 'number not underlined'); assert.ok(heading[2].includes('underline'), 'title underlined');
});

test('sub-headings in the contents are a project setting: List of Contents and the chapter\'s first page', { timeout: 300000 }, async () => {
  const r = await w.post('/api/projects', { name: 'Contents depth', format: 'jss', domain: 'land', manualType: 'uhb' }); assert.equal(r.status, 201);
  const U = `/api/projects/${r.json.project.id}`; const g = (await w.get(`${U}/jss`)).json;
  const added = '<section id="za"><title>Alpha</title><section id="zb"><title>Bravotopic</title><section id="zc"><title>Charlietopic</title></section></section></section>';
  assert.equal((await w.put(`${U}/jss`, { xml: g.xml.replace('</chapter>', `${added}</chapter>`), baseHash: g.hash })).status, 200);

  // how often a title is printed: once as its heading, plus once for each of the two lists that names it
  const counts = async (toc) => {
    const cur = (await w.get(`${U}/settings`)).json;
    const project = { ...cur.project, overrides: { ...(cur.project.overrides ?? {}), layout: { ...(cur.project.overrides?.layout ?? {}), toc } } };
    const saved = await w.put(`${U}/settings`, { house: cur.house, project, baseHash: cur.version }); assert.equal(saved.status, 200, JSON.stringify(saved.json).slice(0, 300));
    const b = await w.post(`${U}/publish`, {}); assert.equal(b.status, 200, JSON.stringify(b.json).slice(0, 300));
    const text = await (await readPdf((await w.get(`${U}/publish/pdf`)).buf)).text();
    return ['Bravotopic', 'Charlietopic'].map((t) => text.split(t).length - 1);
  };
  assert.deepEqual(await counts({ sectionDepth: '', dividerDepth: '' }), [2, 1], 'as before: 1.1.1 on the chapter\'s first page only');
  assert.deepEqual(await counts({ sectionDepth: '3', dividerDepth: '3' }), [3, 3], 'both lists name both levels');
  assert.deepEqual(await counts({ sectionDepth: '1', dividerDepth: '1' }), [1, 1], 'headings only: the sub-headings are in the text alone');
});
