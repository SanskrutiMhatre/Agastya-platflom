// Word-style "split cell": any cell can be divided into columns or rows. Only the chosen cell looks divided (its neighbours span
// the new column or row), the table keeps its width, the result is a consistent CALS grid, and every column boundary can be dragged.
import { describe, it, expect } from 'vitest';
import { buildGrid, splitCellIntoColumns, splitCellIntoRows } from '../core/table';
import { Renderer } from '../view/render';

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');

function table(colwidths: (string | null)[], rows: string[][]): Document {
  const specs = colwidths.map((w, i) => `<colspec colname="col${i + 1}"${w ? ` colwidth="${w}"` : ''}/>`).join('');
  const body = rows.map((r) => `<row>${r.map((t, i) => `<entry colname="col${i + 1}"><para>${t}</para></entry>`).join('')}</row>`).join('');
  return parse(`<table><tgroup cols="${colwidths.length}">${specs}<tbody>${body}</tbody></tgroup></table>`);
}

const entryWith = (doc: Document, text: string) => Array.from(doc.getElementsByTagName('entry')).find((e) => e.textContent === text)!;

/** The grid as text: each row lists, per column, the text of the cell covering it ('' for a new empty cell). */
function shape(doc: Document): string[][] {
  const g = buildGrid(doc.getElementsByTagName('tgroup')[0]);
  return g.at.map((row) => row.map((c) => (c ? c.entry.textContent ?? '' : '?')));
}

describe('split a cell into columns', () => {
  it('a one-column cell: a new column beside it, spanned by the cells above and below, half the width each', () => {
    const doc = table(['2*', '1*'], [['A', 'B'], ['C', 'D'], ['E', 'F']]);
    const made = splitCellIntoColumns(entryWith(doc, 'C'), null);
    expect(shape(doc)).toEqual([['A', 'A', 'B'], ['C', '', 'D'], ['E', 'E', 'F']]);
    const tg = doc.getElementsByTagName('tgroup')[0];
    expect(tg.getAttribute('cols')).toBe('3');
    expect(Array.from(tg.getElementsByTagName('colspec')).map((c) => c.getAttribute('colwidth'))).toEqual(['1*', '1*', '1*']);
    expect(made.previousElementSibling).toBe(entryWith(doc, 'C'));
  });

  it('columns without a width become explicit first, so the other columns keep their share', () => {
    const doc = table([null, null], [['A', 'B'], ['C', 'D']]);
    splitCellIntoColumns(entryWith(doc, 'B'), null);
    const tg = doc.getElementsByTagName('tgroup')[0];
    expect(Array.from(tg.getElementsByTagName('colspec')).map((c) => c.getAttribute('colwidth'))).toEqual(['1*', '0.5*', '0.5*']);
    expect(shape(doc)).toEqual([['A', 'B', ''], ['C', 'D', 'D']]);
  });

  it('an absolute width is halved in its own unit', () => {
    const doc = table(['40mm', '20mm'], [['A', 'B']]);
    splitCellIntoColumns(entryWith(doc, 'A'), null);
    const tg = doc.getElementsByTagName('tgroup')[0];
    expect(Array.from(tg.getElementsByTagName('colspec')).map((c) => c.getAttribute('colwidth'))).toEqual(['20mm', '20mm', '20mm']);
  });

  it('a cell that spans columns is divided between them, keeping its rows', () => {
    const doc = parse('<table><tgroup cols="3"><colspec colname="c1"/><colspec colname="c2"/><colspec colname="c3"/><tbody>'
      + '<row><entry namest="c1" nameend="c3" morerows="1"><para>W</para></entry></row><row/></tbody></tgroup></table>');
    splitCellIntoColumns(entryWith(doc, 'W'), null);
    expect(shape(doc)).toEqual([['W', 'W', ''], ['W', 'W', '']]);
    expect(doc.getElementsByTagName('tgroup')[0].getAttribute('cols')).toBe('3');
  });

  it('a cell that spans rows gets a new cell spanning the same rows', () => {
    const doc = parse('<table><tgroup cols="2"><colspec colname="col1"/><colspec colname="col2"/><tbody>'
      + '<row><entry colname="col1" morerows="1"><para>T</para></entry><entry colname="col2"><para>B</para></entry></row>'
      + '<row><entry colname="col2"><para>D</para></entry></row></tbody></tgroup></table>');
    splitCellIntoColumns(entryWith(doc, 'T'), null);
    expect(shape(doc)).toEqual([['T', '', 'B'], ['T', '', 'D']]);
  });
});

describe('split a cell into rows', () => {
  it('a one-row cell: a new row under it, spanned by the other cells of the row', () => {
    const doc = table(['1*', '1*', '1*'], [['A', 'B', 'C'], ['D', 'E', 'F']]);
    splitCellIntoRows(entryWith(doc, 'B'), null);
    expect(shape(doc)).toEqual([['A', 'B', 'C'], ['A', '', 'C'], ['D', 'E', 'F']]);
    expect(doc.getElementsByTagName('row').length).toBe(3);
  });

  it('a cell that spans rows is divided between them', () => {
    const doc = parse('<table><tgroup cols="2"><colspec colname="col1"/><colspec colname="col2"/><tbody>'
      + '<row><entry colname="col1" morerows="2"><para>T</para></entry><entry colname="col2"><para>1</para></entry></row>'
      + '<row><entry colname="col2"><para>2</para></entry></row><row><entry colname="col2"><para>3</para></entry></row></tbody></tgroup></table>');
    splitCellIntoRows(entryWith(doc, 'T'), null);
    expect(shape(doc)).toEqual([['T', '1'], ['T', '2'], ['', '3']]);
  });

  it('a cell that spans columns keeps its columns in the new row', () => {
    const doc = parse('<table><tgroup cols="3"><colspec colname="c1"/><colspec colname="c2"/><colspec colname="c3"/><tbody>'
      + '<row><entry namest="c1" nameend="c2"><para>W</para></entry><entry colname="c3"><para>Z</para></entry></row></tbody></tgroup></table>');
    splitCellIntoRows(entryWith(doc, 'W'), null);
    expect(shape(doc)).toEqual([['W', 'W', 'Z'], ['', '', 'Z']]);
  });

  it('splitting into rows then columns gives a 2 x 2 block inside the table', () => {
    const doc = table(['1*', '1*'], [['A', 'B']]);
    splitCellIntoRows(entryWith(doc, 'A'), null);
    splitCellIntoColumns(entryWith(doc, 'A'), null);
    expect(shape(doc)).toEqual([['A', '', 'B'], ['', '', 'B']]);
  });
});

describe('column boundaries made by a split can be dragged', () => {
  it('every cell whose right edge is a column boundary carries a resize handle, not only the first row', () => {
    const doc = table(['1*', '1*'], [['A', 'B'], ['C', 'D']]);
    splitCellIntoColumns(entryWith(doc, 'C'), null);
    const dom = new Renderer(doc, { grammar: null, showTags: false, identCollapsed: false, procControls: false, images: (() => null) as never } as never).renderDocument();
    const handles = Array.from(dom.querySelectorAll<HTMLElement>('.x-col-resize')).map((h) => h.dataset.colResize);
    // row 1: A spans columns 0-1 (boundary 1); row 2: C ends at 0, the new cell at 1
    expect(new Set(handles)).toEqual(new Set(['0', '1']));
  });
});
