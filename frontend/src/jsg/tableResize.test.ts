// Column widths and row heights adjusted on a JSG table: the grid with spans, moving a border, and the keys in a cell, saved in the document.
import { afterEach, describe, expect, it } from 'vitest';
import { JsgEditor, type JsgHost } from './editor';
import { parseJsg } from './xml';
import { gridOf, heightText, shiftBorder, widthsText } from './tableResize';
import type { Table } from './model';

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<jsgdoc version="1.0" type="uhb">
  <meta><title>USER HANDBOOK</title></meta>
  <front/>
  <chapter title="General"><section title="Introduction">
    <clause title="General">
      <table title="Specs" widths="1 3"><head><row><cell><text>A</text></cell><cell><text>B</text></cell></row></head><body><row height="12mm"><cell><text>1</text></cell><cell><text>2</text></cell></row></body></table>
    </clause>
  </section></chapter>
  <appendices/>
</jsgdoc>`;

const mounted: JsgEditor[] = [];
function mount(readOnly = false) {
  const root = document.createElement('div'); document.body.appendChild(root);
  const host: JsgHost = { graphics: async () => [], uploadGraphic: async () => ({ src: 'Media/x.png', name: 'x.png', url: '/x.png' }), imageUrl: (s) => s, onDirty: () => undefined, onSaveRequested: () => undefined, onCheckRequested: () => undefined, notify: () => undefined };
  const ed = new JsgEditor(root, { doc: parseJsg(XML), readOnly, host }); mounted.push(ed);
  return { ed, root };
}
afterEach(() => { while (mounted.length) mounted.pop()!.destroy(); document.body.textContent = ''; });

const table = (ed: JsgEditor) => (ed.getDoc().chapters[0].sections[0].children[0] as unknown as { children: Table[] }).children[0];
const key = (root: HTMLElement, cell: string, k: string) => root.querySelector(`table.jsg-table ${cell}`)!.dispatchEvent(new KeyboardEvent('keydown', { key: k, altKey: true, shiftKey: true, bubbles: true, cancelable: true }));

describe('the table grid and a moved border', () => {
  it('counts columns through spans', () => {
    const cell = () => ({ parts: [] });
    const t: Table = { k: 'table', head: [{ cells: [{ ...cell(), rowspan: 2 }, { ...cell(), colspan: 2 }] }], body: [{ cells: [cell(), cell()] }] };
    const g = gridOf(t);
    expect(g.columns).toBe(3);
    expect(g.cells.map((c) => [c.r, c.from, c.to, c.bottom])).toEqual([[0, 0, 0, 1], [0, 1, 2, 0], [1, 1, 1, 1], [1, 2, 2, 1]]);
  });
  it('gives one column what its neighbour loses, and stops at the narrowest width', () => {
    expect(shiftBorder([100, 100, 100], 0, 30)).toEqual([130, 70, 100]);
    expect(shiftBorder([100, 100], 0, 500)).toEqual([176, 24]);
    expect(shiftBorder([100, 100], 0, -500)).toEqual([24, 176]);
    expect(widthsText([130.4, 69.6])).toBe('130 70');
    expect(heightText(1)).toBe('5mm'); expect(heightText(12.34)).toBe('12.3mm');
  });
});

describe('in the editor', () => {
  it('shows the stored widths and heights', () => {
    const { root } = mount();
    expect(Array.from(root.querySelectorAll<HTMLElement>('table.jsg-table col')).map((c) => c.style.width)).toEqual(['25%', '75%']);
    expect(root.querySelectorAll<HTMLElement>('table.jsg-table tr')[1].style.height).toBe('12mm');
  });
  it('Alt+Shift+arrows widen the column and raise the row, and the document keeps them', () => {
    const { ed, root } = mount();
    key(root, '[data-r="0"][data-c="0"]', 'ArrowRight');
    const [a, b] = table(ed).widths!.split(' ').map(Number);
    expect(a / (a + b)).toBeGreaterThan(0.25);
    key(root, '[data-r="1"][data-c="1"]', 'ArrowDown');
    expect(table(ed).body[0].height).toBe('13mm');
    expect(ed.getXml()).toContain('<row height="13mm">'); expect(ed.getXml()).toContain(`widths="${table(ed).widths}"`);
    expect(parseJsg(ed.getXml())).toBeTruthy();
  });
  it('a read-only view changes nothing', () => {
    const { ed, root } = mount(true);
    key(root, '[data-r="0"][data-c="0"]', 'ArrowRight'); key(root, '[data-r="1"][data-c="1"]', 'ArrowDown');
    expect(table(ed).widths).toBe('1 3'); expect(table(ed).body[0].height).toBe('12mm');
  });
});
