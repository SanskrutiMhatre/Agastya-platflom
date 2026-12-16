'use strict';
// The S1000D page footer (s1000dtofo, default layout): the issue date sits directly under the applicability line, on odd and even
// pages, and the page number keeps the outer edge (owner's request 2026-12-16; docs/JSS_VENDOR_EXCEPTIONS.md). Read from the
// stylesheet's own footer tables: row 1 holds the applicability, row 2 the date in the cell on the same side.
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

test('odd pages: applicability left, the issue date under it, the page number at the right edge', () => {
  assert.deepEqual(sides('footer-content-odd-default'), { applic: 'left', date: 'left', folio: 'right', dateAndFolioTogether: false });
});

test('even pages: applicability right, the issue date under it, the page number at the left edge', () => {
  assert.deepEqual(sides('footer-content-even-default'), { applic: 'right', date: 'right', folio: 'left', dateAndFolioTogether: false });
});

test('Xignal footer: the issue date is on its own line under the applicability, and no longer beside the page number', () => {
  const x = new DOMParser().parseFromString(fs.readFileSync(path.join(__dirname, '..', 'vendor', 'pipeline', 's1000dtofo', 'xignal-furniture.xsl'), 'utf8'), 'text/xml');
  const core = select("//xsl:template[@name='xs-footer-core']", x)[0];
  assert.ok(core, 'xs-footer-core');
  // every cell that prints the applicability prints the date right under it (recto and verso)
  const applicCells = select(".//fo:table-cell[xsl:call-template[@name='xs-applic']]", core);
  assert.equal(applicCells.length, 2, 'recto and verso');
  for (const c of applicCells) {
    const calls = select('xsl:call-template/@name', c).map((a) => a.value);
    assert.deepEqual(calls, ['xs-applic', 'xs-date-under-applic']);
  }
  const under = select("//xsl:template[@name='xs-date-under-applic']//xsl:call-template[@name='xs-issue-date']", x);
  assert.equal(under.length, 1, 'the date line prints the issue date');
  // the page-number cells carry no date any more
  for (const c of select('.//fo:table-cell[.//fo:page-number]', core)) {
    assert.equal(select(".//xsl:call-template[@name='xs-issue-date']", c).length, 0, 'no date beside the page number');
  }
});
