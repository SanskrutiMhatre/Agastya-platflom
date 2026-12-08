// The Illustrated Spare Parts List editor driven the way a person drives it: the ribbon, undo and redo, table commands and the notes under a parts table.
import { afterEach, describe, expect, it } from 'vitest';
import { IsplEditor } from './ispl-editor';
import type { JsgHost } from './shared';
import { parseJsg } from './xml';

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<jsgdoc version="1.0" type="ispl">
  <meta><title>ILLUSTRATED SPARE PARTS LIST</title></meta>
  <front/>
  <plates><plate ref="I" title="General Assembly"><view><part item="01" designation="PONTOON"/><part item="02" designation="DECK"/></view></plate></plates>
  <appendices><appendix label="A" title="SPARES" orientation="landscape"><table><head><row><cell><text>A</text></cell><cell><text>B</text></cell></row></head><body><row><cell><text>1</text></cell><cell><text>2</text></cell></row></body></table></appendix></appendices>
</jsgdoc>`;

const mounted: IsplEditor[] = [];
function mount() {
  const root = document.createElement('div'); document.body.appendChild(root);
  const notes: string[] = [];
  const host: JsgHost = { graphics: async () => [], uploadGraphic: async () => ({ src: 'Media/x.png', name: 'x.png', url: '/x.png' }), imageUrl: (s) => s, onDirty: () => undefined, onSaveRequested: () => undefined, onCheckRequested: () => undefined, notify: (m) => notes.push(m) };
  const ed = new IsplEditor(root, { doc: parseJsg(XML), readOnly: false, host }); mounted.push(ed);
  return { ed, root, notes };
}
afterEach(() => { while (mounted.length) mounted.pop()!.destroy(); document.body.textContent = ''; });

const cmd = (root: HTMLElement, id: string) => root.querySelector<HTMLButtonElement>(`[data-cmd="${id}"]`)!;
const press = (el: Element) => el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
const key = (el: Element, k: string, mod = false) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: mod, bubbles: true, cancelable: true }));
const parts = (ed: IsplEditor) => ed.getDoc().plates[0].views[0].parts.map((p) => p.designation);

describe('the ISPL ribbon', () => {
  it('holds the table commands: nothing is beside the tables', () => {
    const { root } = mount();
    for (const id of ['undo', 'redo', 'preview', 'row+', 'row-', 'paste', 'merge', 'split', 'tsymbol', 'talign', 'deltable', 'note']) expect(cmd(root, id), id).toBeTruthy();
    expect(root.querySelectorAll('.jsg-grid button')).toHaveLength(0);
  });

  it('Row commands work on the parts list, and Ctrl+Z takes them back', () => {
    const { ed, root } = mount();
    press(root.querySelector('.jsg-parts input')!);
    cmd(root, 'rowdown').click(); expect(parts(ed)).toEqual(['DECK', 'PONTOON']);
    cmd(root, 'undo').click(); expect(parts(ed)).toEqual(['PONTOON', 'DECK']);
    cmd(root, 'redo').click(); expect(parts(ed)).toEqual(['DECK', 'PONTOON']);
    press(root.querySelector('.jsg-parts input')!);
    cmd(root, 'row-').click(); expect(parts(ed)).toEqual(['PONTOON']);
    key(root.querySelector('[data-testid="jsg-sheet"]')!, 'z', true); expect(parts(ed)).toEqual(['DECK', 'PONTOON']);
  });

  it('merges the cells of an appendix table, and Esc then Delete removes the table', () => {
    const { ed, root } = mount();
    const cells = () => Array.from(root.querySelectorAll<HTMLElement>('table.jsg-table [data-r="1"]'));
    press(cells()[0]); cells()[1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, shiftKey: true }));
    cmd(root, 'merge').click();
    expect(ed.getXml()).toContain('colspan="2"');
    const text = root.querySelector('table.jsg-table [contenteditable]')!;
    key(text, 'Escape'); key(text, 'Delete');
    expect(ed.getDoc().appendices[0].children).toHaveLength(0);
  });

  it('Note keeps its "Note:" when the whole text is replaced', () => {
    const { ed, root } = mount();
    press(root.querySelector('.jsg-isplview b')!);
    cmd(root, 'note').click();
    expect(root.querySelector('.jsg-noterow .lab')!.textContent).toBe('Note:');
    const field = root.querySelector<HTMLElement>('.jsg-noterow .jsg-rich')!;
    field.textContent = 'XXXXXXX'; field.dispatchEvent(new Event('input', { bubbles: true }));
    expect(ed.getXml()).toContain('Note: XXXXXXX');
  });

  it('selects several cells of the parts list and formats them together; the document keeps it', () => {
    const { ed, root } = mount();
    const cell = (r: number, c: number) => root.querySelectorAll('.jsg-parts tr')[r + 1].children[c] as HTMLElement;
    press(cell(0, 3)); cell(1, 4).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, shiftKey: true }));
    expect(root.querySelectorAll('.jsg-parts .jsg-cellsel')).toHaveLength(4);
    cmd(root, 'tbold').click(); cmd(root, 'titalic').click();
    cmd(root, 'talign').click(); Array.from(document.querySelectorAll<HTMLButtonElement>('.jsg-menu button')).find((b) => b.textContent === 'Selected cells: Right')!.click();
    expect(ed.getDoc().plates[0].views[0].parts.map((p) => p.format)).toEqual(Array(2).fill('nsn:bold,italic,right;designation:bold,italic,right'));
    expect(parseJsg(ed.getXml()).plates[0].views[0].parts[0].format).toContain('designation:bold');
    expect(root.querySelectorAll('.jsg-parts .jsg-cellsel')).toHaveLength(4);              // still selected, for the next property
    cmd(root, 'tbold').click();
    expect(ed.getDoc().plates[0].views[0].parts[0].format).toBe('nsn:italic,right;designation:italic,right');
  });

  it('italic and underline reach every selected cell of an appendix table', () => {
    const { ed, root } = mount();
    const cells = Array.from(root.querySelectorAll<HTMLElement>('table.jsg-table [data-r="1"]'));
    press(cells[0]); cells[1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, shiftKey: true }));
    cmd(root, 'titalic').click(); cmd(root, 'tunder').click();
    expect(ed.getXml().match(/<u><i>[12]<\/i><\/u>/g)).toHaveLength(2);
  });

  it('adds, names, moves and deletes columns of the parts list; the document keeps them and the stencil set comes back', () => {
    const { ed, root } = mount();
    const heads = () => Array.from(root.querySelectorAll('.jsg-parts th'), (t) => t.textContent);
    const cell = (r: number, c: number) => root.querySelectorAll('.jsg-parts tr')[r + 1].children[c] as HTMLElement;
    press(cell(0, 4));                                                          // Designation
    cmd(root, 'col+').click();
    expect(heads()[5]).toBe('New column');
    const head = root.querySelectorAll<HTMLElement>('.jsg-parts th')[5];
    head.textContent = 'Weight'; head.dispatchEvent(new Event('input', { bubbles: true }));
    const input = cell(0, 5).querySelector('input')!; input.value = '12 kg'; input.dispatchEvent(new Event('input', { bubbles: true }));
    press(cell(0, 5)); cmd(root, 'colleft').click();
    expect(heads().slice(3, 6)).toEqual(['NSN', 'Weight', 'Designation']);
    const again = parseJsg(ed.getXml()).plates[0];
    expect(again.columns!.map((c) => c.key).slice(3, 6)).toEqual(['nsn', 'extra1', 'designation']);
    expect(again.views[0].parts[0].extra1).toBe('12 kg');
    press(cell(0, 0)); cmd(root, 'col-').click();
    expect(heads()[0]).toBe('Plate Ref. No.');
    expect(ed.getDoc().plates[0].views[0].parts[0].item).toBe('01');            // kept, only not shown
    press(cell(0, 0)); cmd(root, 'colreset').click();
    expect(heads()[0]).toBe('Item No.'); expect(heads()).not.toContain('Weight');
    expect(ed.getXml()).not.toContain('<column');
  });
});
