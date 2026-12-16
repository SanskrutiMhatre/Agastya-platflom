'use strict';
// The publish gate sends at most 50 findings. The ones that decide what the author can do next go first (2026-12-16, owner's CIWS book):
// a BREX the project does not have is what the screen offers its waiver from, so it must never be cut off by a long list of schema errors.
// Before, the schema findings of a large book filled the 50, the missing BREX was not sent, and the screen offered neither the waiver nor
// "Generate anyway". Then: the waiver recorded, a draft built past the remaining (schema) findings goes ahead.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { boot, DM21 } = require('./helpers');

const PW = 'Correct-Horse-9!';
const FIX = path.join(DM21, '5-0');
const ICN = 'ICN-S1KSTUDIO-A-291000-A-00001-00001-A-001-01.svg';
const NAMED = 'modelIdentCode="EXAMPLE" systemDiffCode="A" systemCode="00" subSystemCode="0" subSubSystemCode="0" assyCode="00" disassyCode="00" disassyCodeVariant="A" infoCode="022" infoCodeVariant="Z" itemLocationCode="D"';
const useBrex = (xml, codeAttrs) => xml.replace(/(<brexDmRef>[\s\S]*?<dmCode )[^>]*?(\/>[\s\S]*?<\/brexDmRef>)/, `$1${codeAttrs}$2`);
const badParas = (xml) => xml.replace(/<(para|title|levelledPara|listItem|proceduralStep)>/g, "<$1 zzNotAllowed=\"1\">");
const blocked = (r) => r.status === 422 && r.json.code === 'VALIDATION_FAILED';

let h; let author; let id;
const P = (s) => `/api/projects/${id}${s}`;

test.before(async () => {
  h = await boot();
  const admin = new h.Client('admin');
  await admin.post('/api/auth/setup', { username: 'admin', password: PW, fullName: 'Admin' });
  const made = await admin.post('/api/team/users', { username: 'olga', fullName: 'Olga Order', role: 'author' });
  author = new h.Client('olga');
  await author.post('/api/auth/login', { username: 'olga', password: made.json.tempPassword });
  await author.post('/api/auth/onboarding', { username: 'olga', password: PW });
  id = (await author.post('/api/projects', { name: 'Gate order', pipeline: 's1000dtofo' })).json.project.id;

  const fd = new FormData();
  fd.append('file', new Blob([fs.readFileSync(path.join(FIX, '..', ICN))]), ICN);
  fd.append('dir', 'csdb');
  assert.equal((await author.req('POST', P('/media'), fd)).status, 200);
  // every module breaks the schema; the LAST one in the publication also names a BREX the project does not have
  const files = fs.readdirSync(FIX).filter((n) => /\.xml$/i.test(n) && !n.includes('-022A-')).sort();
  for (const [i, f] of files.entries()) {
    const xml = badParas(fs.readFileSync(path.join(FIX, f), 'utf8'));
    assert.equal((await author.post(P('/dms'), { file: f, xml: i === files.length - 1 ? useBrex(xml, NAMED) : xml })).status, 201);
  }
  const pmc = (await author.get(P('/pmc'))).json;
  const list = (await author.get(P('/dms'))).json.dms.filter((d) => files.includes(d.file)).sort((a, b) => a.file.localeCompare(b.file));
  const entries = [{ type: 'folder', title: 'All', children: list.map((d) => ({ type: 'dm', dmCode: d.dmCodeAttrs, issueInfo: d.issueInfoAttrs, language: d.languageAttrs, techName: d.techName, infoName: d.infoName })) }];
  assert.equal((await author.put(P('/pmc'), { meta: pmc.meta, entries, baseHash: pmc.hash })).status, 200);
});
test.after(async () => { await h.close(); });

test('a missing BREX is sent first although more than 50 schema findings come before it; after its waiver a draft is built past the rest', { timeout: 600000 }, async () => {
  const r = await author.post(P('/publish/html'), {});
  assert.ok(blocked(r), JSON.stringify(r.json).slice(0, 300));
  assert.ok(r.json.totalFindings > 50, `more findings than are sent (${r.json.totalFindings})`);
  assert.equal(r.json.findings.length, 50);
  assert.deepEqual([...r.json.kinds].sort(), ['brex-source', 'schema']);
  assert.equal(r.json.findings[0].kind, 'brex-source', 'the missing BREX is sent first');
  const subject = /^BREX (\S+) is not available$/.exec(r.json.findings[0].title)?.[1];
  assert.ok(subject, r.json.findings[0].title);
  assert.ok(r.json.findings.slice(1).every((f) => f.kind === 'schema'), 'then the schema findings, in their order');
  assert.match(r.json.error, /first: \S+ - Does not match the S1000D schema/, 'the message still names the first module in publication order');

  // the waiver, then a draft built past the schema findings (what the screen's waiver step does when only passable findings remain)
  assert.equal((await author.post(P('/publish-waivers'), { kind: 'brex-missing', subject, reason: 'The customer BREX is delivered later' })).status, 201);
  const strict = await author.post(P('/publish/html'), {});
  assert.ok(blocked(strict), 'without "anyway" the schema findings still stop it');
  assert.deepEqual(strict.json.kinds, ['schema']);
  const ok = await author.post(P('/publish/html'), { allowRuleBreaks: true });
  assert.equal(ok.status, 201, JSON.stringify(ok.json).slice(0, 300));
  assert.ok(ok.json.ruleBreaks.length > 50, 'every schema finding is carried as a rule break');
  assert.ok(ok.json.warnings.some((w) => w.includes(subject) && /NOT enforced/.test(w)));
});
