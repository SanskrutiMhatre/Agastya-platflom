// A line under a parts table is printed as "Note: ...". The editor shows "Note:" as a fixed label, so text typed or pasted never replaces it;
// the document holds the whole line, as before.

import type { Inline } from './model';

const LABEL = /^\s*note\s*:\s*/i;

/** The line without its "Note:" (and whether it had one; an empty line counts as one that has). */
export function splitNote(line: Inline[]): { labelled: boolean; rest: Inline[] } {
  const [first, ...more] = line;
  if (!first) return { labelled: true, rest: [] };
  if (first.t !== 'text' || !LABEL.test(first.text)) return { labelled: false, rest: line };
  const text = first.text.replace(LABEL, '');
  return { labelled: true, rest: text ? [{ t: 'text', text }, ...more] : more };
}

/** "Note: " followed by what the author wrote (a "Note:" pasted along with it is not doubled). */
export function withNote(rest: Inline[]): Inline[] {
  const bare = splitNote(rest).rest; const [first, ...more] = bare;
  return first?.t === 'text' ? [{ t: 'text', text: `Note: ${first.text}` }, ...more] : [{ t: 'text', text: 'Note: ' }, ...bare];
}
