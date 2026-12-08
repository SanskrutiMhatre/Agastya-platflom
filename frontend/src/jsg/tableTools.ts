// What the table commands of the two JSG editors do: choosing cells (drag, Shift+click, Ctrl+click), rows and columns, merge and split, alignment, bold,
// pictures in cells, the header row and column widths. A table is drawn as table.jsg-table (its model on `_jsg`) whose cells carry data-r and data-c.

import type { Align, Cell, Inline, Mark, Table } from './model';
import type { MenuItem } from './shared';
import type { SymbolChoice } from '../lib/symbols';
import { gridOf } from './tableResize';
import * as tables from './tableOps';

const covered = (list: Inline[], m: Mark): boolean => list.every((i) => (i.t === 'mark' ? i.mark === m || covered(i.children, m) : i.t !== 'text' || !i.text.trim()));
const without = (list: Inline[], m: Mark): Inline[] => list.flatMap((i): Inline[] => (i.t !== 'mark' ? [i] : i.mark === m ? without(i.children, m) : [{ ...i, children: without(i.children, m) }]));

export interface TableHost {
  sheet(): HTMLElement;
  /** where the author is (or last was) in the sheet */
  place(): Element | null | undefined;
  notify(message: string): void;
  /** the table's model was changed by a command: record it and draw again */
  changed(t: Table): void;
  insertSymbol(): Promise<void>;
  pickSymbol(): Promise<SymbolChoice | null>;
}

export class TableTools {
  private chosen = new Set<Cell>(); private table: Table | null = null; private anchor: Cell | null = null;
  constructor(private readonly host: TableHost) {}

  get count(): number { return this.chosen.size; }
  has(c: Cell): boolean { return this.chosen.has(c); }
  reset(): void { this.chosen.clear(); this.anchor = null; }

  activeCell(): { t: Table; r: number; c: number } | null {
    const td = this.host.place()?.closest('td,th') as HTMLElement | null | undefined; const t = (td?.closest('table') as unknown as { _jsg?: Table } | null)?._jsg;
    return td && t ? { t, r: Number(td.dataset.r), c: Number(td.dataset.c) } : null;
  }
  /** The cells a command works on: the chosen ones, else the one the cursor is in. */
  targetCells(): { t: Table; cells: Cell[] } | null {
    const t = this.table;
    if (t && this.chosen.size) {
      const live = [...t.head, ...t.body].flatMap((r) => r.cells).filter((c) => this.chosen.has(c));
      if (live.length) return { t, cells: live };
    }
    const at = this.activeCell(); const cell = at ? [...at.t.head, ...at.t.body][at.r]?.cells[at.c] : undefined;
    return at && cell ? { t: at.t, cells: [cell] } : null;
  }
  private need(): { t: Table; cells: Cell[] } | null { const x = this.targetCells(); if (!x) this.host.notify('Click in a table cell first.'); return x; }
  private choose(t: Table, cells: Cell[]): void { this.table = t; this.chosen = new Set(cells); this.paint(); }
  clear(): void { if (!this.chosen.size) return; this.chosen.clear(); this.paint(); }
  private paint(): void {
    for (const tb of Array.from(this.host.sheet().querySelectorAll<HTMLElement>('table.jsg-table'))) {
      const t = (tb as unknown as { _jsg?: Table })._jsg; if (!t) continue;
      const rows = [...t.head, ...t.body];
      for (const td of Array.from(tb.querySelectorAll<HTMLElement>('td[data-r], th[data-r]'))) { const c = rows[Number(td.dataset.r)]?.cells[Number(td.dataset.c)]; td.classList.toggle('jsg-cellsel', !!c && this.chosen.has(c)); }
    }
  }
  mouse(td: HTMLElement, t: Table, c: Cell): void {
    const range = (): void => { const rect = tables.rectOf(t, [this.anchor as Cell, c]); if (rect) this.choose(t, tables.cellsIn(t, rect)); };
    const mine = (): boolean => !!this.anchor && [...t.head, ...t.body].some((r) => r.cells.includes(this.anchor as Cell));
    td.addEventListener('mousedown', (ev) => {
      if (ev.button !== 0) return;
      if (ev.shiftKey && mine()) { ev.preventDefault(); range(); }
      else if (ev.ctrlKey || ev.metaKey) {
        ev.preventDefault();
        const now = this.table === t && this.chosen.size ? [...this.chosen] : mine() ? [this.anchor as Cell] : [];
        this.choose(t, now.includes(c) ? now.filter((x) => x !== c) : [...now, c]);
      } else { this.clear(); this.anchor = c; }
    });
    td.addEventListener('mouseenter', (ev) => { if ((ev.buttons & 1) && mine() && (c !== this.anchor || this.chosen.size)) { window.getSelection()?.removeAllRanges(); range(); } });
  }
  selectMenu(): MenuItem[] {
    const x = this.targetCells(); const rows = x ? [...x.t.head, ...x.t.body] : [];
    const pick = (what: 'row' | 'column' | 'table'): void => {
      if (!x) return this.host.notify('Click in a table cell first.');
      const g = gridOf(x.t).cells; const mine = g.filter((p) => x.cells.includes(rows[p.r].cells[p.c]));
      const hit = g.filter((p) => what === 'table' || mine.some((m) => (what === 'row' ? p.r <= m.bottom && p.bottom >= m.r : p.from <= m.to && p.to >= m.from)));
      this.choose(x.t, hit.map((p) => rows[p.r].cells[p.c]));
    };
    return [
      { label: 'This row (or the selected rows)', run: () => pick('row') }, { label: 'This column (or the selected columns)', run: () => pick('column') },
      { label: 'Whole table', run: () => pick('table') }, { label: 'Clear the selection', run: () => this.clear() },
    ];
  }
  /** Add or delete the rows or columns of the chosen cells (or of the cell the cursor is in). */
  rowsAndColumns(op: 'row+' | 'row-' | 'col+' | 'col-'): void {
    const x = this.need(); if (!x) return;
    const rows = [...x.t.head, ...x.t.body];
    const mine = gridOf(x.t).cells.filter((p) => x.cells.includes(rows[p.r].cells[p.c]));
    let why: string | null = null;
    if (op === 'row+') tables.addRowBelow(x.t, Math.max(...mine.map((p) => p.bottom)));
    else if (op === 'col+') tables.addColumnRight(x.t, Math.max(...mine.map((p) => p.to)));
    else why = op === 'row-' ? tables.deleteRows(x.t, x.cells) : tables.deleteColumns(x.t, x.cells);
    if (why) return this.host.notify(why);
    this.reset(); this.host.changed(x.t);
  }
  merge(towards?: 'right' | 'down'): void {
    const x = this.need(); if (!x) return;
    let cells = x.cells;
    if (towards) {
      const rows = [...x.t.head, ...x.t.body]; const g = gridOf(x.t).cells;
      const me = g.find((p) => rows[p.r].cells[p.c] === cells[0])!;
      const next = g.find((p) => (towards === 'right' ? p.r === me.r && p.from === me.to + 1 : p.from === me.from && p.r === me.bottom + 1));
      if (!next) return this.host.notify(towards === 'right' ? 'There is no cell to the right of this one.' : 'There is no cell below this one.');
      cells = [cells[0], rows[next.r].cells[next.c]];
    }
    const why = tables.mergeProblem(x.t, cells); if (why) return this.host.notify(why);
    tables.mergeCells(x.t, cells); this.reset(); this.host.changed(x.t);
  }
  split(): void {
    const x = this.need(); if (!x) return;
    let done = 0; for (const c of x.cells) if (tables.splitCell(x.t, c)) done++;
    if (!done) return this.host.notify('This cell is not merged.');
    this.chosen.clear(); this.host.changed(x.t);
  }
  bold(): void {
    const x = this.need(); if (!x) return;
    const on = !x.cells.every((c) => c.bold);
    for (const c of x.cells) { if (on) c.bold = true; else delete c.bold; }
    this.host.changed(x.t);
  }
  /** Italic, underline ... on all the text of the chosen cells; again takes it off. */
  mark(m: Mark): void {
    const x = this.need(); if (!x) return;
    const texts = x.cells.flatMap((c) => c.parts).flatMap((p) => (p.k === 'text' || p.k === 'para') && p.inline.length ? [p] : []);
    if (!texts.length) return this.host.notify('The selected cells have no text yet.');
    const off = texts.every((p) => covered(p.inline, m));
    for (const p of texts) p.inline = off ? without(p.inline, m) : [{ t: 'mark', mark: m, children: without(p.inline, m) }];
    this.host.changed(x.t);
  }
  /** One cell: where the cursor is. Several: the same picture or character at the end of each. */
  async symbol(): Promise<void> {
    const x = this.need(); if (!x) return;
    if (x.cells.length < 2) return this.host.insertSymbol();
    const pick = await this.host.pickSymbol(); if (!pick) return;
    for (const c of x.cells) {
      let last = c.parts[c.parts.length - 1];
      if (!last || (last.k !== 'text' && last.k !== 'para')) { last = { k: 'text', inline: [] }; c.parts.push(last); }
      last.inline.push(pick.kind === 'char' ? { t: 'text', text: pick.ch } : { t: 'symbol', src: pick.src, height: pick.height });
    }
    this.host.changed(x.t);
  }
  /** Empty the chosen cells; the table keeps its shape. */
  clearContents(): Table | null {
    const x = this.targetCells(); if (!x) return null;
    for (const c of x.cells) c.parts = [{ k: 'text', inline: [] }];
    this.host.changed(x.t); return x.t;
  }
  alignMenu(): MenuItem[] {
    const A: Array<[Align | undefined, string]> = [['left', 'Left'], ['center', 'Centre'], ['right', 'Right'], ['justify', 'Justified'], [undefined, 'Default']];
    const set = (scope: 'cell' | 'column' | 'table', a: Align | undefined): void => {
      const x = this.need(); if (!x) return;
      const rows = [...x.t.head, ...x.t.body];
      let cells = x.cells;
      if (scope === 'table') cells = rows.flatMap((r) => r.cells);
      if (scope === 'column') {
        const g = gridOf(x.t).cells; const mine = g.filter((p) => x.cells.includes(rows[p.r].cells[p.c]));
        cells = g.filter((p) => mine.some((m) => p.from <= m.to && p.to >= m.from)).map((p) => rows[p.r].cells[p.c]);
      }
      for (const c of cells) { if (a) c.align = a; else delete c.align; }
      this.host.changed(x.t);
    };
    const many = (this.targetCells()?.cells.length ?? 0) > 1;
    return [
      ...A.map(([a, label]): MenuItem => ({ label: `${many ? 'Selected cells' : 'This cell'}: ${label}`, run: () => set('cell', a) })), { label: '', separator: true, run: () => undefined },
      ...A.map(([a, label]): MenuItem => ({ label: `This column: ${label}`, run: () => set('column', a) })), { label: '', separator: true, run: () => undefined },
      ...A.map(([a, label]): MenuItem => ({ label: `Whole table: ${label}`, run: () => set('table', a) })),
    ];
  }
  toggleHeader(): void {
    const at = this.activeCell(); if (!at) return this.host.notify('Click in a table cell first.');
    const t = at.t;
    const tall = (cells: Cell[] | undefined): boolean => !!cells?.some((c) => (c.rowspan ?? 1) > 1);
    if (t.head.length ? t.head.some((r) => tall(r.cells)) : tall(t.body[0]?.cells)) return this.host.notify('Split the merged cells of the first row before switching the header.');
    if (t.head.length) { t.body.unshift(...t.head); t.head = []; }
    else if (t.body.length > 1) { t.head = [t.body.shift() as Table['body'][number]]; }
    else return this.host.notify('A table needs at least one other row to have a header.');
    this.host.changed(t);
  }
  equalColumns(): void {
    const at = this.activeCell(); if (!at) return this.host.notify('Click in a table cell first.');
    at.t.widths = Array.from({ length: Math.max(1, tables.columnsOf(at.t)) }, () => '1').join(' '); this.host.changed(at.t);
  }
}
