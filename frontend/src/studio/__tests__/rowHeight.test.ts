// A row's set height is kept as <?agastya-row-height Nmm?> in the row: written, replaced, removed, and shown in the editor.
import { describe, it, expect } from 'vitest';
import { rowHeightMm, setRowHeight } from '../core/table';

const parse = () =>
  new DOMParser().parseFromString('<table><tgroup cols="1"><colspec colname="c1"/><tbody><row><entry><para>a</para></entry></row></tbody></tgroup></table>', 'application/xml');
const xml = (d: Document) => new XMLSerializer().serializeToString(d);

describe('row height', () => {
  it('sets, replaces and removes the instruction without touching the cells', () => {
    const doc = parse();
    const before = xml(doc);
    const row = doc.getElementsByTagName('row')[0];
    expect(rowHeightMm(row)).toBeNull();
    setRowHeight(row, 12.34);
    expect(xml(doc)).toContain('<row><?agastya-row-height 12.3mm?><entry>');
    setRowHeight(row, 500);
    expect(rowHeightMm(row)).toBe(200);
    expect(xml(doc).match(/agastya-row-height/g)).toHaveLength(1);
    setRowHeight(row, null);
    expect(xml(doc)).toBe(before);
  });
});
