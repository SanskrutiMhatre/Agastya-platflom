// Alignment: a paragraph keeps it as an instruction, a table cell as the schema's attribute; Default removes it.
import { describe, it, expect } from 'vitest';
import { alignOf, setAlign } from '../core/ops';

const parse = () => new DOMParser().parseFromString('<entry><para>t</para></entry>', 'application/xml');
const xml = (d: Document) => new XMLSerializer().serializeToString(d);

describe('text alignment', () => {
  it.each([['para', '<?agastya-align center?>'], ['entry', 'align="center"']])('%s: set and back to default', (name, written) => {
    const doc = parse();
    const before = xml(doc);
    const el = doc.getElementsByTagName(name)[0];
    setAlign(el, 'center');
    expect(alignOf(el)).toBe('center');
    expect(xml(doc)).toContain(written);
    setAlign(el, null);
    expect(xml(doc)).toBe(before);
  });
});
