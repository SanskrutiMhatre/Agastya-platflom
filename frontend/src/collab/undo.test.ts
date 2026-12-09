import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import * as ydom from '../../../backend/src/shared/collab/ydom';

// Two people on one document. Ann types the first characters into an empty paragraph (which makes its text node), Ben types into the same
// node, Ann undoes: Ben's words must stay.
const MINE = 'mine';

function pair() {
  const ann = new Y.Doc(); const ben = new Y.Doc();
  const link = (from: Y.Doc, to: Y.Doc) => from.on('update', (u: Uint8Array, origin: unknown) => { if (origin !== 'link') Y.applyUpdate(to, u, 'link'); });
  link(ann, ben); link(ben, ann);
  ann.transact(() => { ann.getXmlFragment('xml').insert(0, [new Y.XmlElement('para')]); });
  const um = new Y.UndoManager(ydom.undoScope(ann), { trackedOrigins: new Set([MINE]), captureTimeout: 0, deleteFilter: ydom.keepOthersText });
  const para = (d: Y.Doc) => d.getXmlFragment('xml').get(0) as Y.XmlElement;
  const text = (d: Y.Doc) => para(d).toArray().map((t) => ydom.textValue(t as Y.XmlText)).join('');
  return { ann, ben, um, para, text };
}

describe('undo of one person under live co-editing', () => {
  it('keeps what another person typed into the text the undone step made', () => {
    const { ann, ben, um, para, text } = pair();
    ann.transact(() => { para(ann).insert(0, [new Y.XmlText('Ann.')]); }, MINE);
    (para(ben).get(0) as Y.XmlText).insert(0, 'Ben. ');
    um.undo();
    expect([text(ann), text(ben)]).toEqual(['Ben. ', 'Ben. ']);
    um.redo();
    expect([text(ann), text(ben)]).toEqual(['Ben. Ann.', 'Ben. Ann.']);
  });

  it('still removes a text node nobody else typed into', () => {
    const { ann, um, para } = pair();
    ann.transact(() => { para(ann).insert(0, [new Y.XmlText('Ann.')]); }, MINE);
    um.undo();
    expect(para(ann).length).toBe(0);
  });

  // The open item of 2026-12-08: undoing the creation of a whole paragraph or section removed what others had typed into it.
  it('keeps a whole new section, and the paragraph in it, when another person typed into it', () => {
    const { ann, ben, um, para, text } = pair();
    ann.transact(() => {
      const sec = new Y.XmlElement('section'); const p = new Y.XmlElement('p'); p.insert(0, [new Y.XmlText('Ann.')]); sec.insert(0, [p]);
      para(ann).insert(0, [sec]);
    }, MINE);
    const benText = () => (((para(ben).get(0) as Y.XmlElement).get(0) as Y.XmlElement).get(0) as Y.XmlText);
    benText().insert(0, 'Ben. ');
    um.undo();
    const words = (d: Y.Doc) => ydom.textValue(((para(d).get(0) as Y.XmlElement).get(0) as Y.XmlElement).get(0) as Y.XmlText);
    expect([words(ann), words(ben)]).toEqual(['Ben. ', 'Ben. ']);
    expect((para(ann).get(0) as Y.XmlElement).nodeName).toBe('section');
  });

  it('removes a whole new section nobody else typed into', () => {
    const { ann, um, para } = pair();
    ann.transact(() => {
      const sec = new Y.XmlElement('section'); const p = new Y.XmlElement('p'); p.insert(0, [new Y.XmlText('Ann.')]); sec.insert(0, [p]);
      para(ann).insert(0, [sec]);
    }, MINE);
    um.undo();
    expect(para(ann).length).toBe(0);
  });

  // A block (an element held in `blocks`, shown by a placeholder that `place` points at): all three must stay, or the words are hidden.
  function makeBlock(d: Y.Doc, words: string): { id: string; tok: string } {
    const id = 'b1'; const tok = 't1';
    d.transact(() => {
      const el = new Y.XmlElement('p'); el.insert(0, [new Y.XmlText(words)]);
      d.getMap(ydom.BLOCKS).set(id, el);
      const ph = new Y.XmlElement(ydom.REF); ph.setAttribute('id', id); ph.setAttribute('tok', tok);
      (d.getXmlFragment('xml').get(0) as Y.XmlElement).insert(0, [ph]);
      d.getMap(ydom.PLACE).set(id, tok);
    }, MINE);
    return { id, tok };
  }
  const blockText = (d: Y.Doc, id: string) => {
    const b = d.getMap(ydom.BLOCKS).get(id) as Y.XmlElement | undefined;
    return b && !ydom.isDeleted(b) ? b.toArray().map((t) => ydom.textValue(t as Y.XmlText)).join('') : null;
  };
  const shown = (d: Y.Doc) => { const ph = (d.getXmlFragment('xml').get(0) as Y.XmlElement).get(0); return ph && ydom.isRef(ph) ? ydom.blockOf(ph) : null; };

  it('keeps a new block, its placeholder and its placement when another person typed into it', () => {
    const { ann, ben, um } = pair();
    const { id } = makeBlock(ann, 'Ann.');
    ((ben.getMap(ydom.BLOCKS).get(id) as Y.XmlElement).get(0) as Y.XmlText).insert(0, 'Ben. ');
    um.undo();
    for (const d of [ann, ben]) {
      expect(blockText(d, id)).toBe('Ben. ');
      expect(shown(d)).not.toBeNull();                              // still in the tree where Ann put it
    }
  });

  it('undoing a move of a block another person wrote shows it where it was again', () => {
    const { ann, ben, para } = pair();
    const doc = ben;
    // Ben's block, first child of the paragraph; an empty element after it is where Ann moves it to
    doc.transact(() => {
      const el = new Y.XmlElement('p'); el.insert(0, [new Y.XmlText('Ben.')]);
      doc.getMap(ydom.BLOCKS).set('b1', el);
      const ph = new Y.XmlElement(ydom.REF); ph.setAttribute('id', 'b1'); ph.setAttribute('tok', 't1');
      para(doc).insert(0, [ph, new Y.XmlElement('target')]);
      doc.getMap(ydom.PLACE).set('b1', 't1');
    });
    const um = new Y.UndoManager(ydom.undoScope(ann), { trackedOrigins: new Set([MINE]), captureTimeout: 0, deleteFilter: ydom.keepOthersText });
    ann.transact(() => {
      const ph2 = new Y.XmlElement(ydom.REF); ph2.setAttribute('id', 'b1'); ph2.setAttribute('tok', 't2');
      (para(ann).get(1) as Y.XmlElement).insert(0, [ph2]);
      para(ann).delete(0, 1);
      ann.getMap(ydom.PLACE).set('b1', 't2');
    }, MINE);
    const where = (d: Y.Doc) => {
      const out: string[] = [];
      const walk = (e: Y.XmlElement, path: string) => e.toArray().forEach((c, i) => {
        if (ydom.isRef(c) && ydom.blockOf(c)) out.push(`${path}/${i}`); else if (c instanceof Y.XmlElement) walk(c, `${path}/${c.nodeName}`);
      });
      walk(para(d), 'para');
      return out;
    };
    expect(where(ann)).toEqual(['para/target/0']);
    um.undo();
    for (const d of [ann, ben]) {
      expect(where(d)).toEqual(['para/0']);                        // shown once, where it was
      expect(blockText(d, 'b1')).toBe('Ben.');
    }
  });

  it('removes a new block, its placeholder and its placement nobody else typed into', () => {
    const { ann, um } = pair();
    const { id } = makeBlock(ann, 'Ann.');
    um.undo();
    expect(blockText(ann, id)).toBeNull();
    expect(ann.getMap(ydom.PLACE).has(id)).toBe(false);
    expect(shown(ann)).toBeNull();
  });
});
