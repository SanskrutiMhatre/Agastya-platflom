'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { withoutOfflineEntitySet } = require('../dist/services/validation');
const { unwrapEntityTargets } = require('../dist/services/importer/package');

const doc = (body) => `<?xml version="1.0"?>\n<!DOCTYPE dmodule [\n<!ENTITY % ISOEntities PUBLIC "ISO 8879-1986//ENTITIES ISO Character Entities 20030531//EN//XML" "http://www.s1000d.org/S1000D_4-2/ent/ISOEntities">\n%ISOEntities;\n]>\n<dmodule>${body}</dmodule>`;

test('the offline ISO entity set reference is blanked for the schema check when the module uses no named entity, keeping line numbers', () => {
  const t = doc('<p>a &amp; b</p>');
  const out = withoutOfflineEntitySet(t);
  assert.ok(out && !out.includes('%ISOEntities;'));
  assert.equal(out.split('\n').length, t.split('\n').length);
  assert.ok(out.includes('<p>a &amp; b</p>'), 'content is unchanged');
});
test('a module that uses a named ISO entity is left as it is', () => {
  assert.equal(withoutOfflineEntitySet(doc('<p>90&deg;</p>')), null);
});
test('a module with no such reference is left as it is', () => {
  assert.equal(withoutOfflineEntitySet('<dmodule/>'), null);
});
test('a graphic file name broken across lines in the DOCTYPE is joined; a clean one is not touched', () => {
  const t = '<!DOCTYPE dmodule [<!ENTITY ICN-A\n SYSTEM "ICN-A\n.png" NDATA png>\n<!ENTITY ICN-B SYSTEM "ICN-B.png" NDATA png>]>\n<dmodule/>';
  const r = unwrapEntityTargets(t);
  assert.equal(r.count, 1);
  assert.ok(r.text.includes('SYSTEM "ICN-A.png"'));
  assert.ok(r.text.includes('SYSTEM "ICN-B.png"'));
  assert.equal(unwrapEntityTargets(r.text).count, 0);
});
