// The S1000D Ancillary pages settings (front pages, contents columns, page numbering, ICN code, DME footer) as the PDF prints them, and adding one
// publication module (PMC) into another (owner's request of 2026-11-30).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const { boot } = require('./helpers');
const { readPdf } = require('./pdftools');

const PW = 'Str0ng!Passw0rd#1';
let h; let w; let other; let sample;

test.before(async () => {
  h = await boot(); const admin = new h.Client('admin');
  await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'A' });
  const user = async (name) => {
    const m = await admin.post('/api/team/users', { username: name, fullName: name, role: 'author' });
    const c = new h.Client(name); await c.post('/api/auth/login', { username: name, password: m.json.tempPassword }); await c.post('/api/auth/onboarding', { username: name, password: PW });
    return c;
  };
  w = await user('gita'); other = await user('ravi');
  const r = await w.post('/api/projects/sample');
  assert.equal(r.status, 201, JSON.stringify(r.json).slice(0, 300));
  sample = r.json.project.id;
});
test.after(async () => { await h.close(); });

/** Build the project's PDF and return every page's text. */
async function pages(id) {
  const b = await w.post(`/api/projects/${id}/publish`);
  assert.equal(b.status, 200, JSON.stringify(b.json).slice(0, 600));
  const doc = await readPdf(path.join(h.ws, 'projects', id, 'jss-output.pdf'));
  return Array.from({ length: doc.pageCount }, (_, i) => doc.text({ first: i + 1, last: i + 1 }).replace(/\s+/g, ' ').trim());
}
async function settings(id, change) {
  const s = (await w.get(`/api/projects/${id}/settings`)).json;
  const project = s.project; change(project);
  const r = await w.put(`/api/projects/${id}/settings`, { project, baseHash: s.version });
  assert.equal(r.status, 200, JSON.stringify(r.json).slice(0, 300));
}

const CODE = /S1KSTUDIO-A-29-10-00-00A-040A-D/;
// the ICN line the engine prints under a figure. Read from the FO: the sample's own SVG also draws its identifier inside the picture.
const ICN = />\s*ICN-S1KSTUDIO-A-291000-A-00001-00001-A-001-01\s*<\/fo:block>/;
const fo = (id) => fs.readFileSync(path.join(h.ws, 'projects', id, 'jss-output.fo'), 'utf8');

test('a project that sets nothing prints the four front pages, the ICN under its figure, pages restarting per module and the plain footer code', { timeout: 300000 }, async () => {
  const p = await pages(sample); const all = p.join(' | ');
  for (const re of [/Table of contents/, /List of illustrations/, /List of abbreviations/]) assert.match(all, re);
  assert.match(fo(sample), ICN);
  assert.doesNotMatch(all, /S1K01-S1KSTUDIO/);
  assert.doesNotMatch(all, /\bChap\b/);
  assert.ok(p.filter((t) => /Page 1\b/.test(t)).length > 1, 'more than one page is numbered 1');
});

test('the Ancillary pages settings reach the PDF', { timeout: 300000 }, async () => {
  await settings(sample, (pj) => {
    pj.frontMatter = { ...pj.frontMatter, s1000d: { showIllustrations: false, showAbbreviations: false, showChapterColumn: true, showPageColumn: true }, labels: { s1000d: { toc: 'Contents of this manual' } } };
    pj.overrides = { layout: { pages: { numbering: 'continuous' }, figures: { showIcn: false }, footer: { dme: true } } };
  });
  const p = await pages(sample); const all = p.join(' | ');
  assert.match(all, /Contents of this manual/);
  assert.doesNotMatch(all, /List of illustrations|List of abbreviations/);
  assert.match(all, /Chapter Document title/, 'the chapter number column');
  assert.match(all, /Chap .{0,90}?1\.1/, 'each row carries its chapter number');
  assert.doesNotMatch(fo(sample), ICN, 'no ICN code under the figure');
  assert.match(all, /S1K01-S1KSTUDIO-A-29-10-00-00A-040A-D/, 'the footer writes enterprise code - DMC');
  assert.equal(p.filter((t) => /\bPage 1\b/.test(t)).length <= 1, true, 'the numbering continues through the book');
});

test('the contents can be left out, and DME switched off again', { timeout: 300000 }, async () => {
  await settings(sample, (pj) => { pj.frontMatter.s1000d.showContents = false; pj.overrides.layout.footer.dme = false; });
  const all = (await pages(sample)).join(' | ');
  assert.doesNotMatch(all, /Contents of this manual/);
  assert.match(all, CODE); assert.doesNotMatch(all, /S1K01-S1KSTUDIO/);
});

test('another project\'s publication is added as a chapter, its modules and pictures are copied, and they print', { timeout: 300000 }, async () => {
  const made = await w.post('/api/projects', { name: 'Master book' });
  assert.equal(made.status, 201, JSON.stringify(made.json).slice(0, 300));
  const id = made.json.project.id;
  const before = (await w.get(`/api/projects/${id}/pmc`)).json;
  assert.equal((await w.post(`/api/projects/${id}/pmc/include`, { projectId: sample })).status, 428, 'the version of the publication must be named');
  assert.equal((await w.post(`/api/projects/${id}/pmc/include`, { projectId: id, baseHash: before.hash ?? 'new' })).json.code, 'SAME_PUBLICATION');
  assert.equal((await w.post(`/api/projects/${id}/pmc/include`, { projectId: sample, baseHash: 'f'.repeat(64) })).status, 409);
  assert.equal((await w.get(`/api/projects/${id}/dms`)).json.dms?.length ?? 0, 0, 'a refused request copies nothing');
  const r = await w.post(`/api/projects/${id}/pmc/include`, { projectId: sample, baseHash: before.hash ?? 'new' });
  assert.equal(r.status, 200, JSON.stringify(r.json).slice(0, 600));
  assert.equal(r.json.modulesCopied.length, 3, JSON.stringify(r.json));
  assert.ok(r.json.graphicsCopied.length >= 1, JSON.stringify(r.json));
  assert.deepEqual(r.json.missingModules, []);
  const after = (await w.get(`/api/projects/${id}/pmc`)).json;
  const added = after.entries[after.entries.length - 1];
  assert.equal(added.type, 'folder'); assert.equal(added.title, r.json.title);
  assert.match((await pages(id)).join(' | '), CODE);
});

test('a person who cannot read the other project cannot add it', async () => {
  const mine = (await other.post('/api/projects', { name: 'Ravi book' })).json.project.id;
  const hash = (await other.get(`/api/projects/${mine}/pmc`)).json.hash ?? 'new';
  assert.equal((await other.post(`/api/projects/${mine}/pmc/include`, { projectId: sample, baseHash: hash })).status, 404);
});
