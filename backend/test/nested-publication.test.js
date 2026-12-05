'use strict';
// Publication modules inside publication modules (<pmRef>, owner's request of 2026-12-04): to another publication of the same project and to a
// publication of another project; saved in the order the schema requires; printed as nested chapters; circles refused; a closed project refuses
// the build; a missing target is named; and what the references hold is part of the release.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path');
const { boot } = require('./helpers');
const { readPdf } = require('./pdftools');

const PW = 'Correct-Horse-9!';
let h; let admin; let paula; let rita; let a; let b; let annex; let dmsA;
const A = () => `/api/projects/${a}`;
const B = () => `/api/projects/${b}`;
const dirOf = (id) => path.join(h.ws, 'projects', id);
const pmFile = (id) => path.join(dirOf(id), 'publication.xml');

async function user(username, role) {
  const m = await admin.post('/api/team/users', { username, fullName: username, role }); assert.equal(m.status, 201, JSON.stringify(m.json));
  const c = new h.Client(username);
  await c.post('/api/auth/login', { username, password: m.json.tempPassword }); await c.post('/api/auth/onboarding', { username, password: PW });
  return c;
}
const text = async (file) => (await readPdf(file)).text({ mode: 'plain' }).replace(/\s+/g, ' ');
/** The chapter bookmarks of a project's last XSL-FO (the S1000D layout names chapters there and in the list of contents, not as body headings). */
const chapters = (foFile) => [...fs.readFileSync(foFile, 'utf8').matchAll(/<fo:bookmark-title[^>]*>(Chapter [^<]*)<\/fo:bookmark-title>/g)].map((m) => m[1].replace(/\s+/g, ' ').trim());
const printed = (pdf, code) => pdf.split(code).length - 1;
const pmOf = async (c, base) => (await c.get(`${base}/pmc`)).json;
const savePm = (c, base, model, entries) => c.put(`${base}/pmc`, { meta: model.meta, entries, baseHash: model.hash ?? 'new' });
const refTo = (cand, title) => ({ type: 'pmRef', title, pmCode: cand.pmCode, issueInfo: cand.issueInfo, language: cand.languageAttrs, pmTitle: cand.title });

test.before(async () => {
  h = await boot(); admin = new h.Client('admin');
  await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'A' });
  paula = await user('paula', 'project_manager'); rita = await user('rita', 'author');
  a = (await paula.post('/api/projects/sample')).json.project.id;
  b = (await paula.post('/api/projects/sample')).json.project.id;
  assert.ok(a && b && a !== b);
  dmsA = (await paula.get(`${A()}/dm-manager`)).json.dms;
  // the second project's publication is another one, and one of its modules says something only it says
  const pm = fs.readFileSync(pmFile(b), 'utf8')
    .replace(/(<pmCode\b[^>]*pmNumber=")[^"]*(")/, '$1B0009$2'.replace('B0009', '90009'))
    .replace(/<pmTitle>[\s\S]*?<\/pmTitle>/, '<pmTitle>Engine Annexure Zulu</pmTitle>');
  fs.writeFileSync(pmFile(b), pm);
  const csdb = path.join(dirOf(b), 'csdb');
  for (const f of fs.readdirSync(csdb).filter((n) => /^DMC-.*\.XML$/i.test(n))) {
    const xml = fs.readFileSync(path.join(csdb, f), 'utf8');
    fs.writeFileSync(path.join(csdb, f), xml.replace(/<techName>([^<]*)<\/techName>/, '<techName>$1 ZEBRAMARK</techName>'));
  }
});
test.after(async () => { if (h) await h.close(); });

test('a reference to another publication of the project: offered, saved in schema order, printed as a chapter', { timeout: 600000 }, async () => {
  const main = await pmOf(paula, A());
  const made = await paula.post(`${A()}/publications`, { copyOf: 'main', title: 'Annexure Alpha Book', pmNumber: '70007' });
  assert.equal(made.status, 201, JSON.stringify(made.json)); annex = made.json.id;
  const offered = (await paula.get(`${A()}/publication-refs?publication=main`)).json;
  const cand = offered.candidates.find((c) => c.own && c.publication === annex);
  assert.ok(cand, JSON.stringify(offered).slice(0, 600));
  assert.ok(offered.candidates.some((c) => c.projectId === b), 'another readable project is offered too');
  assert.ok(!offered.candidates.some((c) => c.projectId === a && c.publication === 'main'), 'never itself');

  const saved = await savePm(paula, A(), main, [...main.entries, { type: 'folder', title: 'Annexures', children: [refTo(cand)] }]);
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  const xml = fs.readFileSync(pmFile(a), 'utf8');
  assert.match(xml, /<pmRef>\s*<pmRefIdent>\s*<pmCode [^>]*pmNumber="70007"[^>]*\/>\s*<issueInfo [^>]*\/>\s*<language [^>]*\/>\s*<\/pmRefIdent>\s*<pmRefAddressItems>/);
  const run = await paula.post(`${A()}/validation`, {});
  const onPm = (run.json.run?.issues ?? []).filter((i) => i.source === 'xsd' && /publication\.xml$/i.test(i.rel ?? i.file));
  assert.deepEqual(onPm, [], 'the publication with a reference is schema-valid');
  // read and saved again, the reference is whole
  const again = await pmOf(paula, A());
  assert.equal((await savePm(paula, A(), again, again.entries)).status, 200);
  assert.equal(fs.readFileSync(pmFile(a), 'utf8').match(/<pmRef>/g).length, 1);
  assert.match(fs.readFileSync(pmFile(a), 'utf8'), /<pmRefIdent>[\s\S]*<language [^>]*\/>[\s\S]*<\/pmRefIdent>/);

  const code = dmsA[0].dmc.replace(/^DMC-/, '');
  assert.equal((await paula.put(`${A()}/watermark`, { enabled: false, text: '', style: 'diagonal', mark: 'auto' })).status, 200);
  const alone = await paula.post(`${A()}/publish`, {}); assert.equal(alone.status, 200, JSON.stringify(alone.json).slice(0, 600));
  const pdf = await text(path.join(dirOf(a), 'jss-output.pdf'));
  assert.ok(chapters(path.join(dirOf(a), 'jss-output.fo')).some((t) => /Annexures/.test(t)), chapters(path.join(dirOf(a), 'jss-output.fo')).join(' | '));
  const twice = printed(pdf, code);
  assert.ok(twice >= 4, `the referenced publication holds the same modules, so each is printed again (${twice})`);
  assert.equal(fs.existsSync(path.join(dirOf(a), '.configured', 'references-main')), false, 'the work directory is gone');
  assert.match(fs.readFileSync(pmFile(a), 'utf8'), /<pmRef>/, 'the publication still holds a reference, not a copy');
});

test('what the references hold is part of the release', () => {
  const release = require('../dist/services/release');
  const sources = release.releaseSources(a);
  assert.ok(sources.includes(`publications/${annex}.xml`), sources.join('\n'));
  const before = release.publicationFingerprint(a);
  const file = path.join(dirOf(a), 'publications', `${annex}.xml`);
  const xml = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, xml.replace('Annexure Alpha Book', 'Annexure Alpha Book Revised'));
  assert.notEqual(release.publicationFingerprint(a), before);
  fs.writeFileSync(file, xml);
  assert.equal(release.publicationFingerprint(a), before);
});

test('a circle is refused when it is saved and when it is built', { timeout: 300000 }, async () => {
  const offered = (await paula.get(`${A()}/publication-refs?publication=${annex}`)).json;
  assert.ok(!offered.candidates.some((c) => c.projectId === a && c.publication === 'main'), 'the publication that contains it is not offered');
  const main = (await paula.get(`${A()}/publications/main`)).json;
  const back = { type: 'pmRef', title: 'Back', pmCode: Object.fromEntries(['modelIdentCode', 'pmIssuer', 'pmNumber', 'pmVolume'].map((k) => [k, main.meta[k]])) };
  const one = (await paula.get(`${A()}/publications/${annex}`)).json;
  const refused = await paula.put(`${A()}/publications/${annex}`, { baseHash: one.hash, entries: [...one.entries, { type: 'folder', title: 'Loop', children: [back] }] });
  assert.equal(refused.status, 409, JSON.stringify(refused.json)); assert.equal(refused.json.code, 'PM_CYCLE');
  // put there behind the platform's back, the build refuses it
  const file = path.join(dirOf(a), 'publications', `${annex}.xml`);
  const keep = fs.readFileSync(file, 'utf8');
  const code = `<pmCode modelIdentCode="${main.meta.modelIdentCode}" pmIssuer="${main.meta.pmIssuer}" pmNumber="${main.meta.pmNumber}" pmVolume="${main.meta.pmVolume}"/>`;
  fs.writeFileSync(file, keep.replace('<content>', `<content><pmEntry><pmRef><pmRefIdent>${code}</pmRefIdent></pmRef></pmEntry>`));
  const built = await paula.post(`${A()}/publish`, {}); assert.equal(built.status, 422, JSON.stringify(built.json).slice(0, 400)); assert.equal(built.json.code, 'PM_CYCLE');
  fs.writeFileSync(file, keep);
});

test("another project's publication is printed with its own modules; a builder without access to it is refused", { timeout: 600000 }, async () => {
  const cand = (await paula.get(`${A()}/publication-refs?publication=main`)).json.candidates.find((c) => c.projectId === b && c.publication === 'main');
  assert.ok(cand);
  const main = await pmOf(paula, A());
  const saved = await savePm(paula, A(), main, [...main.entries, { type: 'folder', title: 'Engine', children: [refTo(cand)] }]);
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  const status = (await paula.get(`${A()}/publication-refs?publication=main`)).json.references;
  assert.deepEqual(status.map((s) => s.state), ['resolved', 'resolved'], JSON.stringify(status));
  const built = await paula.post(`${A()}/publish`, {}); assert.equal(built.status, 200, JSON.stringify(built.json).slice(0, 600));
  const pdf = await text(path.join(dirOf(a), 'jss-output.pdf'));
  assert.match(pdf, /ZEBRAMARK/, "the other project's modules are printed");
  assert.ok(chapters(path.join(dirOf(a), 'jss-output.fo')).some((t) => /Engine/.test(t)));
  assert.ok(dmsA.length && !fs.readdirSync(path.join(dirOf(a), 'csdb')).some((f) => /^REF\d/.test(f)), 'nothing is copied into the project');

  // a change in the other project is a change of this publication: the next build renders again
  const release = require('../dist/services/release');
  const before = release.publicationFingerprint(a);
  const csdb = path.join(dirOf(b), 'csdb'); const f = fs.readdirSync(csdb).find((n) => /^DMC-.*\.XML$/i.test(n));
  const xml = fs.readFileSync(path.join(csdb, f), 'utf8');
  fs.writeFileSync(path.join(csdb, f), xml.replace('ZEBRAMARK', 'OKAPIMARK'));
  assert.notEqual(release.publicationFingerprint(a), before);
  const rebuilt = await paula.post(`${A()}/publish`, {}); assert.equal(rebuilt.status, 200); assert.equal(rebuilt.json.upToDate, false);
  assert.match(await text(path.join(dirOf(a), 'jss-output.pdf')), /OKAPIMARK/);

  // the HTML publication follows the same references for the person who asks
  const html = await paula.post(`${A()}/publish/html`, {}); assert.ok(html.status === 200 || html.status === 201, JSON.stringify(html.json).slice(0, 400));
  assert.ok(html.json.pages > dmsA.length, `the referenced modules are pages of it too (${html.json.pages})`);

  // rita edits this project but may not read the other one
  assert.equal((await paula.post(`${A()}/assign`, { username: 'rita', role: 'editor' })).status, 200);
  assert.ok(!(await rita.get(`${A()}/publication-refs?publication=main`)).json.candidates.some((c) => c.projectId === b), 'not offered to her');
  const closed = await rita.post(`${A()}/publish`, { watermark: 'draft' });
  assert.equal(closed.status, 403, JSON.stringify(closed.json).slice(0, 400)); assert.equal(closed.json.code, 'PM_REF_FORBIDDEN');
});

test('a reference to a publication that does not exist prints nothing and is named; another publication of the project builds with its references', { timeout: 600000 }, async () => {
  const main = await pmOf(paula, A());
  const ghost = { type: 'pmRef', title: 'Ghost annexure', pmCode: { modelIdentCode: 'NOWHERE', pmIssuer: '00000', pmNumber: '00404', pmVolume: '00' } };
  assert.equal((await savePm(paula, A(), main, [...main.entries, { type: 'folder', title: 'Missing', children: [ghost] }])).status, 200);
  const built = await paula.post(`${A()}/publish`, {}); assert.equal(built.status, 200, JSON.stringify(built.json).slice(0, 600));
  assert.match(JSON.stringify(built.json.report), /NOWHERE[^"]*does not exist/);

  const one = await paula.post(`${A()}/publications`, { title: 'Only references', pmNumber: '60006' }); assert.equal(one.status, 201, JSON.stringify(one.json));
  const cand = (await paula.get(`${A()}/publication-refs?publication=${one.json.id}`)).json.candidates.find((c) => c.publication === annex);
  const doc = (await paula.get(`${A()}/publications/${one.json.id}`)).json;
  assert.equal((await paula.put(`${A()}/publications/${one.json.id}`, { baseHash: doc.hash, entries: [{ type: 'folder', title: 'All of it', children: [refTo(cand)] }] })).status, 200);
  const b2 = await paula.post(`${A()}/publications/${one.json.id}/build`, {}); assert.equal(b2.status, 201, JSON.stringify(b2.json).slice(0, 600));
  const other = await text(path.join(dirOf(a), 'publications', `${one.json.id}.pdf`));
  assert.ok(printed(other, dmsA[0].dmc.replace(/^DMC-/, '')) >= 2, 'a publication made of references alone prints the referenced modules');
});
