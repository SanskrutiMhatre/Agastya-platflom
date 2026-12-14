'use strict';
// A Yes / No answer of a fault isolation in the published PDF is a link to the step or ending it leads to (owner's request of 2026-12-14).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path'); const zlib = require('node:zlib');
const { boot, DM21 } = require('./helpers');

const PW = 'Correct-Horse-9!';
let h; let w;
test.before(async () => {
  h = await boot(); const admin = new h.Client('admin');
  await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'A' });
  const m = await admin.post('/api/team/users', { username: 'fiona', fullName: 'Fiona Fault', role: 'author' });
  w = new h.Client('fiona'); await w.post('/api/auth/login', { username: 'fiona', password: m.json.tempPassword }); await w.post('/api/auth/onboarding', { username: 'fiona', password: PW });
});
test.after(async () => { await h.close(); });

/** The PDF's text with every compressed stream opened, so link annotations kept in object streams are found too. */
function pdfText(file) {
  const buf = fs.readFileSync(file); let out = buf.toString('latin1'); let at = 0;
  for (;;) {
    const s = buf.indexOf('stream', at); if (s < 0) break;
    const e = buf.indexOf('endstream', s); if (e < 0) break;
    let from = s + 6; if (buf[from] === 13) from++; if (buf[from] === 10) from++;
    try { out += zlib.inflateSync(buf.subarray(from, e)).toString('latin1'); } catch { /* not a deflate stream */ }
    at = e + 9;
  }
  return out;
}

test('each Yes / No answer is one link to the step or ending it leads to', { timeout: 600000 }, async () => {
  const pr = await w.post('/api/projects', { name: 'Fault links', pipeline: 's1000dtofo', s1000d: { mic: 'EXAMPLE', issue: '5.0', responsiblePartner: { code: '00000', name: 'Example Company' }, originator: { code: '11111', name: 'Other Company' } } });
  const U = `/api/projects/${pr.json.project.id}`; const dir = path.join(h.ws, 'projects', pr.json.project.id);
  const FIX = path.join(DM21, '5-0'); const file = fs.readdirSync(FIX).find((f) => /-421A-/.test(f));
  const xml = fs.readFileSync(path.join(FIX, file), 'utf8');
  const answers = (xml.match(/<(yes|no)Answer /g) ?? []).length;
  assert.ok(answers >= 2, 'the fixture has answers');
  const made = await w.post(`${U}/dms`, { file, xml }); assert.equal(made.status, 201, JSON.stringify(made.json));
  const ref = `<dmRef><dmRefIdent>${/<dmCode [^>]*\/>/.exec(xml.slice(xml.indexOf('<dmIdent>')))[0]}</dmRefIdent></dmRef>`;
  const pmFile = path.join(dir, 'publication.xml'); const pm = fs.readFileSync(pmFile, 'utf8');
  fs.writeFileSync(pmFile, pm.replace(/<content[\s\S]*<\/content>|<content\s*\/>/, `<content><pmEntry><pmEntryTitle>Faults</pmEntryTitle>${ref}</pmEntry></content>`));
  const built = await w.post(`${U}/publish`, {});
  assert.equal(built.status, 200, JSON.stringify(built.json).slice(0, 600));
  // the whole answer is the link ("Yes: Go to Step 3."), to a block that exists
  const fo = fs.readFileSync(path.join(dir, 'jss-output.fo'), 'utf8');
  const whole = [...fo.matchAll(/<fo:basic-link[^>]*internal-destination="([^"]+)"[^>]*>\s*(Yes|No): Go to Step [^<]*<\/fo:basic-link>/g)];
  assert.ok(whole.length >= answers, `every answer is one link (${whole.length} of ${answers})`);
  for (const [, to] of whole) assert.ok(fo.includes(`id="${to}"`), `the link's target ${to} exists`);
  // and the PDF carries the links
  assert.ok((pdfText(path.join(dir, 'jss-output.pdf')).match(/\/Subtype\s*\/Link/g) ?? []).length >= answers);
});
