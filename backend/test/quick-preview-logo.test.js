// The Quick preview of one S1000D data module prints that module alone; a project may print its own header logo, or none.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { quickPreviewParams } = require('../dist/services/publisher');
const { projectHeaderLogo } = require('../dist/services/sideText');

test('quick preview: the contents and lists are off, and so is a title page made from the throw-away publication', () => {
  const base = [['frontmatter.style', 's1000d'], ['fm.s1000d.show.toc', '1'], ['font-size', '10pt']];
  const get = (p, n) => p.filter(([k]) => k === n).map(([, v]) => v);
  const other = quickPreviewParams(base, false);
  assert.deepEqual(get(other, 'fm.s1000d.show.toc'), ['0']);
  assert.deepEqual(get(other, 'fm.s1000d.show.loi'), ['0']);
  assert.deepEqual(get(other, 'fm.s1000d.show.loa'), ['0']);
  assert.deepEqual(get(other, 'frontmatter.style'), ['jss']);
  assert.deepEqual(get(other, 'font-size'), ['10pt']);
  // a title-page module keeps the S1000D style: the Xignal cover prints it as page 1
  const cover = quickPreviewParams(base, true);
  assert.deepEqual(get(cover, 'frontmatter.style'), ['s1000d']);
  assert.deepEqual(get(cover, 'fm.s1000d.show.toc'), ['0']);
});

test('header logo: only a picture in the project\'s Media folder counts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-'));
  fs.mkdirSync(path.join(dir, 'Media'));
  fs.writeFileSync(path.join(dir, 'Media', 'mine.png'), 'x');
  assert.equal(projectHeaderLogo({ headerLogoFile: 'Media/mine.png' }, dir), 'Media/mine.png');
  assert.equal(projectHeaderLogo({ headerLogoFile: 'Media/absent.png' }, dir), undefined);
  assert.equal(projectHeaderLogo({ headerLogoFile: '../secret.png' }, dir), undefined);
  assert.equal(projectHeaderLogo({ headerLogoFile: 'Media/mine.exe' }, dir), undefined);
  assert.equal(projectHeaderLogo({}, dir), undefined);
});
