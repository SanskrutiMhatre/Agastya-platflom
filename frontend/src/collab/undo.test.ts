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
});
