// Adjusting a JSG table's column widths and row heights on the table itself: drag the border between two columns, or under a row (the pointer shows
// the resize arrows there), or in a cell press Alt+Shift+Left / Right for its column and Alt+Shift+Up / Down for its row. Double-click a row's border
// to give the row back to its text.
//
// What is stored is what the engine prints: `widths` on the table (relative numbers, one per column) and `height` on a row (the least height, in mm).
// A border drag moves width from one column to its neighbour, so the table stays as wide as the page.

import type { Table } from './model';

const EDGE = 5;                        // px either side of a border that takes the pointer
const MIN_COL = 24;                    // px: the narrowest a column is dragged
const MIN_ROW_MM = 5;
const MAX_ROW_MM = 200;
const PX_PER_MM = 96 / 25.4;
const STEP_PX = 8; const STEP_MM = 1;  // one key press

export interface GridCell { r: number; c: number; /** first and last column the cell covers */ from: number; to: number; /** last row it covers */ bottom: number }

const rowsOf = (t: Table) => [...t.head, ...t.body];

/** Where every cell sits on the table's grid, spans taken into account. */
export function gridOf(t: Table): { cells: GridCell[]; columns: number } {
  const taken: boolean[][] = []; const cells: GridCell[] = []; let columns = 0;
  rowsOf(t).forEach((row, r) => {
    let col = 0;
    row.cells.forEach((cell, c) => {
      while (taken[r]?.[col]) col++;
      const w = cell.colspan ?? 1; const h = cell.rowspan ?? 1;
      for (let y = r; y < r + h; y++) { taken[y] ??= []; for (let x = col; x < col + w; x++) taken[y][x] = true; }
      cells.push({ r, c, from: col, to: col + w - 1, bottom: r + h - 1 });
      col += w; columns = Math.max(columns, col);
    });
  });
  return { cells, columns };
}

/** The relative widths the table states, one per column; null when it states none (or not one for each column): the columns are then equal. */
export function widthsOf(t: Table, columns: number): number[] | null {
  const list = (t.widths ?? '').trim().split(/\s+/).map(Number);
  return list.length === columns && list.every((n) => n > 0) ? list : null;
}

/** Move `delta` px from the column right of `border` to the one left of it (a negative delta the other way), neither going under the minimum. */
export function shiftBorder(px: number[], border: number, delta: number, min = MIN_COL): number[] {
  const out = [...px]; const a = out[border]; const b = out[border + 1];
  if (a === undefined || b === undefined) return out;
  const d = Math.max(Math.min(min - a, 0), Math.min(delta, Math.max(b - min, 0)));
  out[border] = a + d; out[border + 1] = b - d;
  return out;
}

export const widthsText = (px: number[]): string => px.map((n) => String(Math.max(1, Math.round(n)))).join(' ');
export const heightText = (mm: number): string => `${Math.round(Math.max(MIN_ROW_MM, Math.min(MAX_ROW_MM, mm)) * 10) / 10}mm`;

/** Draw the widths and heights on the editor's table. `px` overrides the stored widths while a border is being dragged. */
function paint(tb: HTMLTableElement, t: Table, px?: number[]): void {
  const { columns } = gridOf(t); const widths = px ?? widthsOf(t, columns);
  let group = tb.querySelector(':scope > colgroup');
  if (!widths) { group?.remove(); tb.style.tableLayout = ''; }
  else {
    if (!group) { group = document.createElement('colgroup'); tb.insertBefore(group, tb.firstChild); }
    const sum = widths.reduce((a, b) => a + b, 0);
    group.replaceChildren(...widths.map((w) => { const col = document.createElement('col'); col.style.width = `${(w / sum) * 100}%`; return col; }));
    tb.style.tableLayout = 'fixed';
  }
  const trs = tb.querySelectorAll<HTMLTableRowElement>('tr');
  rowsOf(t).forEach((row, i) => { const tr = trs[i]; if (tr) tr.style.height = row.height ?? ''; });
}

/** How wide each column is on screen now: from the cells that cover one column, an even share for a column only spanning cells cover. */
function measured(tb: HTMLTableElement, t: Table): number[] {
  const { cells, columns } = gridOf(t); const stated = widthsOf(t, columns);
  const total = tb.offsetWidth || 1000;
  if (stated) { const sum = stated.reduce((a, b) => a + b, 0); return stated.map((w) => (w / sum) * total); }
  const px = Array.from({ length: columns }, () => total / columns);
  for (const g of cells) if (g.from === g.to) { const el = tb.querySelector<HTMLElement>(`[data-r="${g.r}"][data-c="${g.c}"]`); if (el?.offsetWidth) px[g.from] = el.offsetWidth; }
  return px;
}

export interface ResizeHost { readOnly(): boolean; /** the table's widths or a row height changed */ changed(): void }

export function attachTableResize(tb: HTMLTableElement, t: Table, host: ResizeHost): void {
  paint(tb, t);
  let dragging = false;

  const cellAt = (target: EventTarget | null): { el: HTMLElement; g: GridCell } | null => {
    const el = (target as HTMLElement | null)?.closest?.('td,th') as HTMLElement | null;
    if (!el || el.closest('table') !== tb) return null;
    const g = gridOf(t).cells.find((x) => x.r === Number(el.dataset.r) && x.c === Number(el.dataset.c));
    return g ? { el, g } : null;
  };
  /** The border under the pointer: between two columns, or under a row. */
  const borderAt = (ev: MouseEvent): { col: number } | { row: number } | null => {
    const hit = cellAt(ev.target); if (!hit) return null;
    const box = hit.el.getBoundingClientRect(); const { columns } = gridOf(t);
    if (box.right - ev.clientX <= EDGE && hit.g.to < columns - 1) return { col: hit.g.to };
    if (ev.clientX - box.left <= EDGE && hit.g.from > 0) return { col: hit.g.from - 1 };
    if (box.bottom - ev.clientY <= EDGE) return { row: hit.g.bottom };
    if (ev.clientY - box.top <= EDGE && hit.g.r > 0) return { row: hit.g.r - 1 };
    return null;
  };

  tb.addEventListener('mousemove', (ev) => {
    if (dragging || host.readOnly()) return;
    const b = borderAt(ev);
    tb.style.cursor = !b ? '' : 'col' in b ? 'col-resize' : 'row-resize';
    for (const el of Array.from(tb.querySelectorAll<HTMLElement>('td,th,[contenteditable]'))) el.style.cursor = tb.style.cursor;
  });

  tb.addEventListener('mousedown', (ev) => {
    if (host.readOnly() || ev.button !== 0) return;
    const b = borderAt(ev); if (!b) return;
    ev.preventDefault();                                     // no text selection, the cursor stays where it is
    dragging = true;
    const doc = tb.ownerDocument; const zoom = tb.offsetWidth ? tb.getBoundingClientRect().width / tb.offsetWidth || 1 : 1;
    const x0 = ev.clientX; const y0 = ev.clientY;
    const before = 'col' in b ? measured(tb, t) : null;
    const tr = 'row' in b ? tb.querySelectorAll<HTMLTableRowElement>('tr')[b.row] : null;
    const h0 = tr ? tr.offsetHeight : 0;
    let widths: number[] | null = null; let height = '';
    const move = (e: MouseEvent): void => {
      if (before && 'col' in b) { if (e.clientX === x0) return; widths = shiftBorder(before, b.col, (e.clientX - x0) / zoom); paint(tb, t, widths); }
      else if (tr) { if (e.clientY === y0) return; height = heightText((h0 + (e.clientY - y0) / zoom) / PX_PER_MM); tr.style.height = height; }
    };
    const up = (): void => {
      doc.removeEventListener('mousemove', move); doc.removeEventListener('mouseup', up); dragging = false;
      if (widths) t.widths = widthsText(widths);
      else if (height && 'row' in b) rowsOf(t)[b.row].height = height;
      else return;                                            // a click on a border changes nothing
      host.changed();
    };
    doc.addEventListener('mousemove', move); doc.addEventListener('mouseup', up);
  });

  tb.addEventListener('dblclick', (ev) => {
    if (host.readOnly()) return;
    const b = borderAt(ev); if (!b || !('row' in b) || !rowsOf(t)[b.row]?.height) return;
    ev.preventDefault(); delete rowsOf(t)[b.row].height; host.changed();
  });

  tb.addEventListener('keydown', (ev) => {
    if (!ev.altKey || !ev.shiftKey || ev.ctrlKey || ev.metaKey || !ev.key.startsWith('Arrow') || host.readOnly()) return;
    const hit = cellAt(ev.target); if (!hit) return;
    ev.preventDefault(); ev.stopPropagation();
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      const { columns } = gridOf(t); if (columns < 2) return;
      const last = hit.g.to >= columns - 1;                   // the last column moves its left border instead: Right still makes it wider
      const border = last ? hit.g.from - 1 : hit.g.to; if (border < 0) return;
      const wider = ev.key === 'ArrowRight' ? STEP_PX : -STEP_PX;
      t.widths = widthsText(shiftBorder(measured(tb, t), border, last ? -wider : wider));
    } else {
      const row = rowsOf(t)[hit.g.bottom]; const tr = tb.querySelectorAll<HTMLTableRowElement>('tr')[hit.g.bottom];
      const now = row.height ? parseFloat(row.height) : (tr?.offsetHeight ?? 0) / PX_PER_MM;
      row.height = heightText(now + (ev.key === 'ArrowDown' ? STEP_MM : -STEP_MM));
    }
    host.changed();
  });
}
