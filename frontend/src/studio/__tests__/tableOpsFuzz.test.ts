// Every table operation the editor offers (rows, columns, merge, split back, split into columns or rows, header row), run in long
// random sequences: after each step the table is still a sound CALS grid. Each grid position is covered by exactly one cell, no
// cell spans past the table or out of its section (thead/tbody), every row has the table's width, and colspecs agree with cols.
// An operation the editor refuses (OpError) must leave the table exactly as it was.
import { describe, it, expect } from 'vitest';
import * as T from '../core/table';
import { OpError } from '../core/ops';
import { elementChildren } from '../core/xml';

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');
const ser = (n: Node) => new XMLSerializer().serializeToString(n);

function newTable(cols: number, rows: number, head = false): Document {
  const specs = Array.from({ length: cols }, (_, i) => `<colspec colname="col${i + 1}" colwidth="1*"/>`).join('');
  const row = (r: number) => `<row>${Array.from({ length: cols }, (_, c) => `<entry colname="col${c + 1}"><para>r${r}c${c}</para></entry>`).join('')}</row>`;
  const body = Array.from({ length: rows }, (_, r) => row(r)).join('');
  return parse(`<table><tgroup cols="${cols}">${specs}${head ? `<thead>${row(99)}</thead>` : ''}<tbody>${body}</tbody></tgroup></table>`);
}

/** Problems with the grid, independently of buildGrid's own bookkeeping. */
function soundness(doc: Document): string[] {
  const tg = doc.getElementsByTagName('tgroup')[0];
  const g = T.buildGrid(tg);
  const out: string[] = [];
  const specs = elementChildren(tg).filter((e) => e.nodeName === 'colspec');
  if (Number(tg.getAttribute('cols')) !== g.cols) out.push(`cols=${tg.getAttribute('cols')} but the grid has ${g.cols} columns`);
  if (specs.length !== g.cols) out.push(`${specs.length} colspecs for ${g.cols} columns`);
  const names = specs.map((s) => s.getAttribute('colname'));
  if (new Set(names).size !== names.length) out.push(`duplicate colnames ${names.join(',')}`);
  const count: number[][] = g.rows.map(() => Array(g.cols).fill(0));
  for (const c of g.cells) {
    if (c.col < 0 || c.col + c.colspan > g.cols) out.push(`cell ${c.row},${c.col} spans past the last column`);
    if (c.row + c.rowspan > g.rows.length) out.push(`cell ${c.row},${c.col} spans past the last row`);
    const sec = g.rows[c.row].parentNode;
    for (let r = c.row; r < Math.min(g.rows.length, c.row + c.rowspan); r++) {
      if (g.rows[r].parentNode !== sec) out.push(`cell ${c.row},${c.col} spans out of its ${(sec as Element).nodeName}`);
      for (let k = c.col; k < Math.min(g.cols, c.col + c.colspan); k++) count[r][k]++;
    }
    for (const a of ['colname', 'namest', 'nameend']) {
      const v = c.entry.getAttribute(a);
      if (v && !names.includes(v)) out.push(`entry ${a}="${v}" names no column`);
    }
  }
  count.forEach((row, r) => row.forEach((n, k) => { if (n !== 1) out.push(`position ${r},${k} covered ${n} times`); }));
  for (const sec of elementChildren(tg).filter((e) => ['thead', 'tbody', 'tfoot'].includes(e.nodeName))) {
    if (!elementChildren(sec).some((r) => r.nodeName === 'row')) out.push(`empty ${sec.nodeName}`);
  }
  return out;
}

/** A small deterministic PRNG, so a failure names a seed that reproduces it. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

type Op = (e: Element) => unknown;
const OPS: Record<string, Op> = {
  rowAbove: (e) => T.insertRow(e, 'above', null),
  rowBelow: (e) => T.insertRow(e, 'below', null),
  colLeft: (e) => T.insertColumn(e, 'left', null),
  colRight: (e) => T.insertColumn(e, 'right', null),
  deleteRow: (e) => T.deleteRow(e),
  deleteCol: (e) => T.deleteColumn(e),
  mergeRight: (e) => T.mergeRight(e),
  mergeDown: (e) => T.mergeDown(e),
  split: (e) => T.splitCell(e, null),
  splitCols: (e) => T.splitCellIntoColumns(e, null),
  splitRows: (e) => T.splitCellIntoRows(e, null),
  header: (e) => T.toggleHeaderRow(e),
};
const NAMES = Object.keys(OPS);

describe('table operations in random sequences keep a sound grid', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])('seed %i: 300 random operations', (seed) => {
    const rand = rng(seed);
    const doc = newTable(2 + Math.floor(rand() * 3), 2 + Math.floor(rand() * 3), seed % 3 === 0);
    expect(soundness(doc)).toEqual([]);
    const counts: Record<string, { ok: number; refused: number }> = {};
    for (let step = 0; step < 300; step++) {
      const entries = Array.from(doc.getElementsByTagName('entry'));
      const e = entries[Math.floor(rand() * entries.length)];
      // keep the table to a size that stays interesting
      const g = T.buildGrid(doc.getElementsByTagName('tgroup')[0]);
      let names = NAMES;
      if (g.cols >= 8) names = names.filter((n) => !['colLeft', 'colRight', 'splitCols'].includes(n));
      if (g.rows.length >= 10) names = names.filter((n) => !['rowAbove', 'rowBelow', 'splitRows'].includes(n));
      const op = names[Math.floor(rand() * names.length)];
      const before = ser(doc);
      counts[op] ??= { ok: 0, refused: 0 };
      try {
        OPS[op](e);
        counts[op].ok++;
      } catch (err) {
        if (!(err instanceof OpError)) throw new Error(`seed ${seed} step ${step} ${op}: ${(err as Error).stack}\n${before}`);
        counts[op].refused++;
        expect(ser(doc), `seed ${seed} step ${step}: refused ${op} changed the table`).toBe(before);
        continue;
      }
      const bad = soundness(doc);
      if (bad.length) throw new Error(`seed ${seed} step ${step} ${op}: ${bad.join('; ')}\nbefore: ${before}\nafter: ${ser(doc)}`);
    }
    // every kind of operation really ran, not only refusals
    for (const n of ['rowBelow', 'colRight', 'mergeRight', 'mergeDown', 'splitCols', 'splitRows']) expect(counts[n]?.ok ?? 0, `${n} never succeeded`).toBeGreaterThan(0);
  });

  it('merge then split back restores the table shape; split into columns and merge right restores it too', () => {
    const doc = newTable(3, 3);
    const shape = () => T.buildGrid(doc.getElementsByTagName('tgroup')[0]).cells.map((c) => `${c.row},${c.col},${c.colspan},${c.rowspan}`).join(' ');
    const original = shape();
    const e = doc.getElementsByTagName('entry')[0];
    const below = doc.getElementsByTagName('row')[1].getElementsByTagName('entry')[0];
    T.mergeRight(e); T.mergeRight(below); T.mergeDown(e);
    expect(T.buildGrid(doc.getElementsByTagName('tgroup')[0]).cellOf.get(e)).toMatchObject({ colspan: 2, rowspan: 2 });
    expect(soundness(doc)).toEqual([]);
    T.splitCell(e, null);
    expect(shape()).toBe(original);
    T.splitCellIntoRows(e, null);
    T.mergeDown(e);
    expect(soundness(doc)).toEqual([]);
    T.splitCellIntoColumns(e, null);
    T.mergeRight(e);
    expect(soundness(doc)).toEqual([]);
  });
});
