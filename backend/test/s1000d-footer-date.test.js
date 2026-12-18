'use strict';
// The S1000D page footer (s1000dtofo): the issue date sits beside the page number at the outer edge ("date  Page n" on odd pages,
// "Page n  date" on even ones; owner's request 2026-12-17, docs/JSS_VENDOR_EXCEPTIONS.md). Read from the stylesheet's footer tables.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DOMParser } = require('@xmldom/xmldom');
const xpath = require('xpath');

const XSL = path.join(__dirname, '..', 'vendor', 'pipeline', 's1000dtofo', 'headers_footers.xsl');
const doc = new DOMParser().parseFromString(fs.readFileSync(XSL, 'utf8'), 'text/xml');
const select = xpath.useNamespaces({ xsl: 'http://www.w3.org/1999/XSL/Transform', fo: 'http://www.w3.org/1999/XSL/Format' });

/** For one footer template: the side (left/right) of each marker or folio in rows 1 and 2. */
function sides(template) {
  const rows = select(`//xsl:template[@name='${template}']//fo:table-body/fo:table-row`, doc);
  assert.ok(rows.length >= 2, `${template}: footer rows`);
  const where = (row, test) => {
    const cells = select('fo:table-cell', row);
    let col = 0;
    for (const c of cells) {
      const span = Number(c.getAttribute('number-columns-spanned') || 1);
      if (select(test, c).length) return col === 0 ? 'left' : col + span === 3 ? 'right' : 'centre';
      col += span;
    }
    return null;
  };
  return {
    applic: where(rows[0], ".//fo:retrieve-marker[@retrieve-class-name='chapter.applicability']"),
    date: where(rows[1], ".//fo:retrieve-marker[@retrieve-class-name='chapter.issue.date']"),
    folio: where(rows[1], './/fo:page-number'),
    dateAndFolioTogether: select(".//fo:table-cell[.//fo:page-number and .//fo:retrieve-marker[@retrieve-class-name='chapter.issue.date']]", rows[1]).length > 0,
  };
}

test('odd pages: applicability left; date then page number together at the right edge', () => {
  assert.deepEqual(sides('footer-content-odd-default'), { applic: 'left', date: 'right', folio: 'right', dateAndFolioTogether: true });
});

test('even pages: applicability right; page number then date together at the left edge', () => {
  assert.deepEqual(sides('footer-content-even-default'), { applic: 'right', date: 'left', folio: 'left', dateAndFolioTogether: true });
});

test('Xignal footer: the date is beside the page number, not under the applicability', () => {
  const x = new DOMParser().parseFromString(fs.readFileSync(path.join(__dirname, '..', 'vendor', 'pipeline', 's1000dtofo', 'xignal-furniture.xsl'), 'utf8'), 'text/xml');
  const core = select("//xsl:template[@name='xs-footer-core']", x)[0];
  assert.ok(core, 'xs-footer-core');
  const folio = select('.//fo:table-cell[.//fo:page-number]', core);
  assert.equal(folio.length, 2, 'recto and verso');
  for (const cell of folio) assert.equal(select(".//xsl:call-template[@name='xs-issue-date']", cell).length, 1);
  for (const cell of select(".//fo:table-cell[xsl:call-template[@name='xs-applic']]", core)) assert.equal(select(".//xsl:call-template[@name='xs-issue-date']", cell).length, 0);
});
