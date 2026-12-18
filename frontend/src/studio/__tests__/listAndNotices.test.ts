// What S1000D lets a list item hold (paragraphs and notes; a picture only as a symbol in its paragraph), what the editor does when
// an author asks for something else there, and the remove button every warning, caution and note carries in the Design view.
import { describe, it, expect, vi } from 'vitest';
import { bootApp } from './verify/harness';
import { richDm } from './verify/lib';
import { caretIn } from './verify/editorChecks';

const LIST = '<content><description><levelledPara><title>T</title><para>Before<randomList><listItem><para>Item one</para></listItem>'
  + '<listItem><para>Item two</para></listItem></randomList></para></levelledPara></description></content>';

async function open(content = LIST) {
  const app = bootApp();
  const text = richDm('descript', '4-2').replace(/<content>[\s\S]*<\/content>/, content);
  const ed = (await app.openText(text, 'dm.xml', null))!;
  return { app, ed };
}
const itemPara = (ed: { doc: { xml: Document } }) => ed.doc.xml.getElementsByTagName('listItem')[0].getElementsByTagName('para')[0];

describe('in a list item', () => {
  it('a note goes into the list item itself', async () => {
    const { ed } = await open();
    caretIn(ed, itemPara(ed), 0);
    expect(ed.canInsert('note')).toBe(true);
    ed.insertElementNamed('note');
    const item = ed.doc.xml.getElementsByTagName('listItem')[0];
    expect(Array.from(item.children).map((c) => c.nodeName)).toEqual(['para', 'note']);
  });

  it('Insert picture asks for a symbol inside the item\'s paragraph, not a figure after the list', async () => {
    const { app, ed } = await open();
    const symbol = vi.spyOn(app.dialogs, 'symbolPicture').mockImplementation(() => {});
    const figure = vi.spyOn(app.dialogs, 'figure').mockImplementation(() => {});
    caretIn(ed, itemPara(ed), 0);
    expect(ed.listItem()?.nodeName).toBe('listItem');
    app.insertPicture(ed);
    expect(symbol).toHaveBeenCalledTimes(1);
    expect(figure).not.toHaveBeenCalled();
  });

  it('outside a list, Insert picture still makes a figure', async () => {
    const { app, ed } = await open();
    const symbol = vi.spyOn(app.dialogs, 'symbolPicture').mockImplementation(() => {});
    const figure = vi.spyOn(app.dialogs, 'figure').mockImplementation(() => {});
    caretIn(ed, ed.doc.xml.getElementsByTagName('levelledPara')[0], 1);
    expect(ed.listItem()).toBe(null);
    app.insertPicture(ed);
    expect(figure).toHaveBeenCalledTimes(1);
    expect(symbol).not.toHaveBeenCalled();
  });

  // owner's request 2026-12-17: the warning stays in the item (it used to be moved above the list's paragraph)
  it.each(['warning', 'caution'])('a %s stays in the list item, as a marked note, and is drawn as one', async (kind) => {
    const { app, ed } = await open();
    caretIn(ed, itemPara(ed), 0);
    app.run(`insert.${kind}`);
    const item = ed.doc.xml.getElementsByTagName('listItem')[0];
    expect(Array.from(item.children).map((c) => c.nodeName)).toEqual(['para', 'note']);
    expect(new XMLSerializer().serializeToString(item)).toContain(`<?agastya-notice ${kind}?>`);
    expect(ed.doc.xml.getElementsByTagName(kind).length).toBe(0);
    const box = app.root.querySelector(`.x-listItem .x-${kind}`)!;
    expect(box.querySelector('.x-admonition-label')!.textContent).toBe(kind.toUpperCase());
    ed.undo();
    expect(ed.doc.xml.getElementsByTagName('note').length).toBe(0);
  });
});

describe('removing a notice', () => {
  const NOTICES = '<content><description><levelledPara><title>T</title><warning><warningAndCautionPara>W</warningAndCautionPara></warning>'
    + '<caution><warningAndCautionPara>C</warningAndCautionPara></caution><note><notePara>N</notePara></note><para>P</para></levelledPara></description></content>';

  it.each(['warning', 'caution', 'note'])('a %s has a remove button that deletes it as one undo step', async (kind) => {
    const { app, ed } = await open(NOTICES);
    const box = app.root.querySelector<HTMLElement>(`.x-${kind}`)!;
    const del = box.querySelector<HTMLElement>(':scope > .x-notice-del')!;
    expect(del, 'remove button').toBeTruthy();
    expect(del.getAttribute('aria-label')).toBe(`Remove this ${kind}`);
    del.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    expect(ed.doc.xml.getElementsByTagName(kind).length).toBe(0);
    expect(ed.doc.xml.getElementsByTagName('levelledPara')[0].children.length).toBe(4);
    ed.undo();
    expect(ed.doc.xml.getElementsByTagName(kind).length).toBe(1);
  });
});

describe('a picture in a list item stands on its own line inside the item', () => {
  it('the symbol gets its own paragraph right after the item\'s text, and the list goes on after it', async () => {
    const { ed } = await open();
    caretIn(ed, itemPara(ed), 0);
    ed.insertSymbol({ icn: 'ICN-TEST-00001-001-01', heightMm: 40, ownLine: true });
    const items = ed.doc.xml.getElementsByTagName('listItem');
    expect(items.length).toBe(2);
    const kids = Array.from(items[0].children);
    expect(kids.map((c) => c.nodeName)).toEqual(['para', 'para']);
    expect(kids[0].textContent).toBe('Item one');
    expect(kids[1].firstElementChild?.nodeName).toBe('symbol');
    expect(kids[1].firstElementChild?.getAttribute('reproductionHeight')).toBe('40mm');
    ed.undo();
    expect(Array.from(ed.doc.xml.getElementsByTagName('listItem')[0].children).map((c) => c.nodeName)).toEqual(['para']);
  });
});

describe('table split commands in the editor', () => {
  const TABLE = '<content><description><levelledPara><title>T</title><table><title>Tab</title><tgroup cols="2"><colspec colname="col1"/><colspec colname="col2"/>'
    + '<tbody><row><entry colname="col1"><para>A</para></entry><entry colname="col2"><para>B</para></entry></row>'
    + '<row><entry colname="col1"><para>C</para></entry><entry colname="col2"><para>D</para></entry></row></tbody></tgroup></table></levelledPara></description></content>';
  it.each(['table.splitCols', 'table.splitRows'])('%s runs from the ribbon on a plain cell and undoes exactly', async (cmd) => {
    const { app, ed } = await open(TABLE);
    const before = ed.doc.toString();
    const c = Array.from(ed.doc.xml.getElementsByTagName('entry')).find((e) => e.textContent === 'C')!;
    caretIn(ed, c.getElementsByTagName('para')[0], 0);
    app.run(cmd);
    expect(ed.doc.xml.getElementsByTagName('entry').length).toBe(5);
    expect(ed.doc.toString()).not.toBe(before);
    ed.undo();
    expect(ed.doc.toString()).toBe(before);
  });
});
