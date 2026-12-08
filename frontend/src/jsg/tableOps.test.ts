import { describe, expect, it } from 'vitest';
import { newTable, type Table } from './model';
import { addColumnRight, addRowBelow, columnsOf, deleteColumns, deleteRows, mergeCells, mergeProblem, splitCell } from './tableOps';

const table = (): Table => newTable(4, 3, 'T');          // one head row and three body rows of three cells
const shape = (t: Table): string[] => [...t.head, ...t.body].map((r) => r.cells.map((c) => `${c.colspan ?? 1}x${c.rowspan ?? 1}`).join(' '));

describe('JSG table cells', () => {
  it('merges a block of cells, keeps their content, and splits it again', () => {
    const t = table();
    t.body[0].cells[0].parts = [{ k: 'text', inline: [{ t: 'text', text: 'a' }] }]; t.body[1].cells[1].parts = [{ k: 'text', inline: [{ t: 'text', text: 'b' }] }];
    const merged = mergeCells(t, [t.body[0].cells[0], t.body[1].cells[1]])!;
    expect(shape(t)).toEqual(['1x1 1x1 1x1', '2x2 1x1', '1x1', '1x1 1x1 1x1']);
    expect(merged.parts).toHaveLength(2);
    expect(t.widths).toBe('1 1 1');
    expect(splitCell(t, merged)).toBe(true);
    expect(shape(t)).toEqual(['1x1 1x1 1x1', '1x1 1x1 1x1', '1x1 1x1 1x1', '1x1 1x1 1x1']);
  });

  it('merging whole rows or a whole column leaves no empty row', () => {
    const rows = table();
    mergeCells(rows, [rows.body[0].cells[0], rows.body[1].cells[2]]);
    expect(shape(rows)).toEqual(['1x1 1x1 1x1', '3x1', '1x1 1x1 1x1']);
    const col = table();
    mergeCells(col, [col.body[0].cells[2], col.body[2].cells[2]]);
    expect(shape(col)).toEqual(['1x1 1x1 1x1', '1x1 1x1 1x3', '1x1 1x1', '1x1 1x1']);
    expect(columnsOf(col)).toBe(3);
  });

  it('refuses to merge across the header, or one cell', () => {
    const t = table();
    expect(mergeProblem(t, [t.head[0].cells[0], t.body[0].cells[0]])).toMatch(/header/);
    expect(mergeProblem(t, [t.body[0].cells[0]])).toMatch(/two or more/);
  });

  it('adds and deletes rows and columns around merged cells', () => {
    const t = table();
    mergeCells(t, [t.body[0].cells[0], t.body[1].cells[1]]);
    addRowBelow(t, 1);
    expect(t.body[0].cells[0].rowspan).toBe(3);
    expect(columnsOf(t)).toBe(3);
    addColumnRight(t, 0);
    expect(t.body[0].cells[0].colspan).toBe(3);
    expect(columnsOf(t)).toBe(4);
    expect(deleteRows(t, [t.body[1].cells[0]])).toMatch(/merged/);
    expect(deleteColumns(t, [t.head[0].cells[1]])).toMatch(/merged/);
    expect(deleteRows(t, [t.body[3].cells[0]])).toBeNull();
    expect(deleteColumns(t, [t.head[0].cells[3]])).toBeNull();
    expect(columnsOf(t)).toBe(3);
  });

  it('deletes several chosen rows at once', () => {
    const t = table();
    expect(deleteRows(t, [t.body[0].cells[0], t.body[1].cells[0]])).toBeNull();
    expect(t.body).toHaveLength(1);
    expect(deleteRows(t, [t.body[0].cells[0]])).toMatch(/at least one/);
  });
});
