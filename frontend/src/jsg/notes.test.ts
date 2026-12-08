import { describe, expect, it } from 'vitest';
import { splitNote, withNote } from './notes';

describe('the "Note:" of a line under a parts table', () => {
  it('stays in front of typed or pasted text and is never doubled', () => {
    expect(withNote([{ t: 'text', text: 'XXXXXXX' }])).toEqual([{ t: 'text', text: 'Note: XXXXXXX' }]);
    expect(withNote([{ t: 'text', text: 'NOTE : XXXXXXX' }])).toEqual([{ t: 'text', text: 'Note: XXXXXXX' }]);
    expect(withNote([])).toEqual([{ t: 'text', text: 'Note: ' }]);
    expect(splitNote([{ t: 'text', text: 'Note: for one set' }])).toEqual({ labelled: true, rest: [{ t: 'text', text: 'for one set' }] });
  });
  it('leaves a line that was written without it as it is', () => {
    expect(splitNote([{ t: 'text', text: 'Quantities are per set' }]).labelled).toBe(false);
  });
});
