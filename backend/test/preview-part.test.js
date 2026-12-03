'use strict';
// The Quick preview of one data module of a JSS or JSG document (owner request of 2026-12-03): only that part's pages, with the publication's own
// numbers; the author's file is not touched, and a preview of the whole document is still what is built when no part is asked for.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const { boot, tmp } = require('./helpers');
const { readPdf } = require('./pdftools');

const PW = 'Correct-Horse-9!';
let h; let w;
test.before(async () => {
  h = await boot(); const admin = new h.Client('admin');
  await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'A' });
  const m = await admin.post('/api/team/users', { username: 'prev', fullName: 'Prev', role: 'author' });
  w = new h.Client('prev'); await w.post('/api/auth/login', { username: 'prev', password: m.json.tempPassword }); await w.post('/api/auth/onboarding', { username: 'prev', password: PW });
});
test.after(async () => { await h.close(); });

const create = async (format, manualType) => {
  const r = await w.post('/api/projects', { name: `Part ${format} ${manualType}`, format, domain: 'land', manualType });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const U = `/api/projects/${r.json.project.id}`;
  return { U: `${U}/${format}`, dir: path.join(h.ws, 'projects', r.json.project.id) };
};
const preview = async (U, part) => {
  const r = await w.post(`${U}/preview`, part ? { part } : {});
  assert.equal(r.status, 200, JSON.stringify(r.json).slice(0, 600));
  const f = path.join(tmp('part-'), 'x.pdf'); fs.writeFileSync(f, r.buf);
  const pdf = await readPdf(f);
  return { pages: pdf.pages ?? pdf.numPages, text: (await pdf.text()).replace(/\s+/g, ' ') };
};

test('JSS: one section, numbered as in the publication, without the front matter or its neighbours', async () => {
  const p = await create('jss', 'uhb');
  const before = (await w.get(p.U)).json.xml;
  const whole = await preview(p.U);
  const one = await preview(p.U, { kind: 'section', chapter: 4, index: 1 });
  const titles = require('../dist/services/xengine/outline').outlineOfJss(`<jssbook><body>${before.slice(before.indexOf('<chapter '), before.lastIndexOf('</chapter>') + 10)}</body></jssbook>`).modules.filter((m) => m.chapter === 5 && m.kind === 'section').map((m) => m.title);
  assert.ok(titles.length > 2);
  const up = (s) => s.toUpperCase();
  assert.ok(up(one.text).includes(up(titles[1])), `the section "${titles[1]}" is there: ${one.text.slice(0, 300)}`);
  assert.match(one.text, /5\.2/);
  assert.ok(!up(one.text).includes(up(titles[2])), 'not the section after it');
  assert.ok(!/RECORD OF CHANGES|FOREWORD/i.test(one.text), 'no front matter');
  assert.ok(one.text.length < whole.text.length / 5);
  assert.equal((await w.get(p.U)).json.xml, before, 'the author\'s document is untouched');
  const chapter = await preview(p.U, { kind: 'chapter', chapter: 1 });
  assert.match(chapter.text, /Chapter 2/i); assert.ok(!/Chapter 3/i.test(chapter.text));
  const last = await preview(p.U, { kind: 'section', chapter: 6, index: 0 });
  assert.ok(last.text.length > 20);
  // asked again after another part: the right one, not the kept PDF
  assert.equal((await preview(p.U, { kind: 'section', chapter: 4, index: 1 })).text, one.text);
});

test('JSS and JSG: a part that is not there, or an unreadable request, is refused', async () => {
  const p = await create('jss', 'mm');
  assert.equal((await w.post(`${p.U}/preview`, { part: { kind: 'section', chapter: 0, index: 99 } })).json.code, 'NO_SUCH_PART');
  assert.equal((await w.post(`${p.U}/preview`, { part: { kind: 'page' } })).status, 400);
});

test('JSG User Handbook: one section, and one appendix', async () => {
  const p = await create('jsg', 'uhb');
  const whole = await preview(p.U);
  const sec = await preview(p.U, { kind: 'section', chapter: 0, index: 1 });
  assert.match(sec.text, /SECTION 2/); assert.ok(!/SECTION 1 |SECTION 3|AMENDMENTS/.test(sec.text), sec.text.slice(0, 400));
  assert.ok(sec.text.length < whole.text.length / 5);
  const app = await preview(p.U, { kind: 'appendix', index: 1 });
  assert.equal((app.text.match(/APPENDIX ‘/g) || []).length, 1, app.text.slice(0, 400));
  const ch = await preview(p.U, { kind: 'chapter', chapter: 4 });
  assert.match(ch.text, /CHAPTER 5/); assert.ok(!/CHAPTER 4/.test(ch.text));
});

test('JSG parts list: one plate, and one appendix', async () => {
  const p = await create('jsg', 'ispl');
  const whole = await preview(p.U);
  const plate = await preview(p.U, { kind: 'plate', index: 0 });
  assert.match(plate.text, /PLATE/); assert.ok(plate.text.length < whole.text.length, 'less than the whole list');
  const d = (await w.get(p.U)).json;
  if (/<appendix /.test(d.xml)) assert.match((await preview(p.U, { kind: 'appendix', index: 0 })).text, /APPX/);
});
