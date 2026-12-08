// Structural edits of a JSG table: merge, split, and rows and columns added or removed around merged cells.
// Pure model code (no DOM). Rows are numbered over the whole table (head first, then body), as the sheet numbers them.

import type { Cell, Part, Row, Table } from './model';
import { gridOf, type GridCell } from './tableResize';

type Placed = GridCell & { cell: Cell };

const rowsOf = (t: Table): Row[] => [...t.head, ...t.body];
const blank = (): Cell => ({ parts: [{ k: 'text', inline: [] }] });
const placed = (t: Table): { cells: Placed[]; columns: number } => {
  const g = gridOf(t); const rows = rowsOf(t);
  return { cells: g.cells.map((x) => ({ ...x, cell: rows[x.r].cells[x.c] })), columns: g.columns };
};
export const columnsOf = (t: Table): number => gridOf(t).columns;

export interface Rect { top: number; bottom: number; left: number; right: number }

/** The smallest block of whole cells that holds every given cell (a merged cell that sticks out widens the block). */
export function rectOf(t: Table, cells: Iterable<Cell>): Rect | null {
  const all = placed(t).cells; const want = new Set(cells);
  const mine = all.filter((p) => want.has(p.cell)); if (!mine.length) return null;
  const rect: Rect = { top: Math.min(...mine.map((p) => p.r)), bottom: Math.max(...mine.map((p) => p.bottom)), left: Math.min(...mine.map((p) => p.from)), right: Math.max(...mine.map((p) => p.to)) };
  for (let grown = true; grown;) {
    grown = false;
    for (const p of all) {
      if (p.bottom < rect.top || p.r > rect.bottom || p.to < rect.left || p.from > rect.right) continue;
      if (p.r < rect.top) { rect.top = p.r; grown = true; }
      if (p.bottom > rect.bottom) { rect.bottom = p.bottom; grown = true; }
      if (p.from < rect.left) { rect.left = p.from; grown = true; }
      if (p.to > rect.right) { rect.right = p.to; grown = true; }
    }
  }
  return rect;
}

export function cellsIn(t: Table, rect: Rect): Cell[] {
  return placed(t).cells.filter((p) => p.r <= rect.bottom && p.bottom >= rect.top && p.from <= rect.right && p.to >= rect.left).map((p) => p.cell);
}

const isEmpty = (p: Part): boolean => (p.k === 'text' || p.k === 'para') && !p.inline.length;

/** The merged first row would give the engine too few columns: a table with merged cells states a width for each column. */
function keepWidths(t: Table, columns: number): void {
  const n = (t.widths ?? '').trim().split(/\s+/).filter(Boolean).length;
  if (n !== columns) t.widths = Array.from({ length: columns }, () => '1').join(' ');
}

/** A row left with no cell of its own is not a row: it goes, and the cells that ran over it are one row shorter. */
function dropEmptyRows(t: Table): void {
  for (let r = rowsOf(t).length - 1; r > 0; r--) {
    if (rowsOf(t)[r].cells.length) continue;
    for (const p of placed(t).cells) if (p.r < r && p.bottom >= r) { const h = (p.cell.rowspan ?? 1) - 1; if (h > 1) p.cell.rowspan = h; else delete p.cell.rowspan; }
    if (r < t.head.length) t.head.splice(r, 1); else t.body.splice(r - t.head.length, 1);
  }
}

/** Why these cells cannot be merged (null: they can). */
export function mergeProblem(t: Table, cells: Iterable<Cell>): string | null {
  const rect = rectOf(t, cells);
  if (!rect || cellsIn(t, rect).length < 2) return 'Select two or more cells first: drag across them, or Shift+click the last one.';
  if (rect.top < t.head.length && rect.bottom >= t.head.length) return 'A header cell cannot be merged with a body cell.';
  return null;
}

/** Merge the block holding these cells into its first cell. Nothing is lost: the content of every cell is kept in it. */
export function mergeCells(t: Table, cells: Iterable<Cell>): Cell | null {
  const list = [...cells]; if (mergeProblem(t, list)) return null;
  const rect = rectOf(t, list)!; const columns = columnsOf(t);
  const [first, ...rest] = cellsIn(t, rect);
  const parts = [first, ...rest].flatMap((c) => c.parts.filter((p) => !isEmpty(p)));
  first.parts = parts.length ? parts : [{ k: 'text', inline: [] }];
  const width = rect.right - rect.left + 1; const height = rect.bottom - rect.top + 1;
  if (width > 1) first.colspan = width; else delete first.colspan;
  if (height > 1) first.rowspan = height; else delete first.rowspan;
  const gone = new Set(rest);
  for (const row of rowsOf(t)) row.cells = row.cells.filter((c) => !gone.has(c));
  dropEmptyRows(t);
  keepWidths(t, columns);
  return first;
}

/** Undo the merge of one cell: it goes back to one cell and the cells it covered come back empty. */
export function splitCell(t: Table, cell: Cell): boolean {
  const all = placed(t).cells; const me = all.find((p) => p.cell === cell);
  if (!me || (me.from === me.to && me.r === me.bottom)) return false;
  const rows = rowsOf(t); const width = me.to - me.from + 1;
  for (let r = me.bottom; r >= me.r; r--) {
    const at = all.filter((p) => p.r === r && p.from < me.from).length;
    if (r === me.r) rows[r].cells.splice(at + 1, 0, ...Array.from({ length: width - 1 }, blank));
    else rows[r].cells.splice(at, 0, ...Array.from({ length: width }, blank));
  }
  delete cell.colspan; delete cell.rowspan;
  return true;
}

/** A new empty row under row `r`; a cell that runs past that line is made one row taller instead. */
export function addRowBelow(t: Table, r: number): void {
  const { cells, columns } = placed(t);
  const over = cells.filter((p) => p.r <= r && p.bottom > r);
  const free = columns - over.reduce((n, p) => n + (p.to - p.from + 1), 0);
  for (const p of over) p.cell.rowspan = (p.cell.rowspan ?? 1) + 1;
  const row: Row = { cells: Array.from({ length: Math.max(1, free) }, blank) };
  if (r < t.head.length) t.body.unshift(row); else t.body.splice(r - t.head.length + 1, 0, row);
}

/** A new empty column right of grid column `col`; a cell that runs past that line is made one column wider instead. */
export function addColumnRight(t: Table, col: number): void {
  const { cells, columns } = placed(t); const rows = rowsOf(t);
  const over = cells.filter((p) => p.from <= col && p.to > col);
  for (const p of over) p.cell.colspan = (p.cell.colspan ?? 1) + 1;
  const covered = new Set<number>();
  for (const p of over) for (let r = p.r; r <= p.bottom; r++) covered.add(r);
  rows.forEach((row, r) => { if (!covered.has(r)) row.cells.splice(cells.filter((p) => p.r === r && p.from <= col).length, 0, blank()); });
  const merged = cells.some((p) => (p.cell.colspan ?? 1) > 1 || (p.cell.rowspan ?? 1) > 1);
  t.widths = merged ? Array.from({ length: columns + 1 }, () => '1').join(' ') : undefined;
}

/** Delete the rows the given cells stand in. Returns why not, or null when it was done. */
export function deleteRows(t: Table, cells: Iterable<Cell>): string | null {
  const all = placed(t).cells; const want = new Set(cells);
  const gone = new Set<number>(); for (const p of all) if (want.has(p.cell)) for (let r = p.r; r <= p.bottom; r++) gone.add(r);
  if (all.some((p) => p.r !== p.bottom && Array.from({ length: p.bottom - p.r + 1 }, (_, i) => p.r + i).some((r) => gone.has(r)) && !Array.from({ length: p.bottom - p.r + 1 }, (_, i) => p.r + i).every((r) => gone.has(r)))) return 'A merged cell runs over these rows: split it first, or select all of its rows.';
  const head = t.head.length;
  const body = t.body.filter((_, i) => !gone.has(head + i));
  if (!body.length) return 'A table keeps at least one body row.';
  t.head = t.head.filter((_, i) => !gone.has(i)); t.body = body;
  return null;
}

/** Delete the columns the given cells stand in. Returns why not, or null when it was done. */
export function deleteColumns(t: Table, cells: Iterable<Cell>): string | null {
  const { cells: all, columns } = placed(t); const want = new Set(cells);
  const gone = new Set<number>(); for (const p of all) if (want.has(p.cell)) for (let c = p.from; c <= p.to; c++) gone.add(c);
  if (gone.size >= columns) return 'A table keeps at least one column.';
  const dead = new Set<Cell>();
  for (const p of all) {
    const covered = Array.from({ length: p.to - p.from + 1 }, (_, i) => p.from + i).filter((c) => gone.has(c)).length;
    if (!covered) continue;
    if (covered !== p.to - p.from + 1) return 'A merged cell runs over these columns: split it first, or select all of its columns.';
    dead.add(p.cell);
  }
  for (const row of rowsOf(t)) row.cells = row.cells.filter((c) => !dead.has(c));
  dropEmptyRows(t);
  t.widths = all.some((p) => !dead.has(p.cell) && ((p.cell.colspan ?? 1) > 1 || (p.cell.rowspan ?? 1) > 1)) ? Array.from({ length: columns - gone.size }, () => '1').join(' ') : undefined;
  return null;
}
