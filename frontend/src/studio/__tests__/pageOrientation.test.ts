// Portrait, landscape and A3 on a section, table or figure: what is written into the module, and what going back removes.
import { describe, it, expect } from 'vitest';
import { pageOf, setPage } from '../core/ops';

const XML = '<levelledPara><title>T</title><table><tgroup cols="1"/></table></levelledPara>';
const parse = () => new DOMParser().parseFromString(XML, 'application/xml');
const xml = (d: Document) => new XMLSerializer().serializeToString(d);

describe('page orientation', () => {
  it.each(['levelledPara', 'table'])('%s: landscape, A3 and back to portrait leave the module as it was', (name) => {
    const doc = parse();
    const before = xml(doc);
    const el = doc.getElementsByTagName(name)[0];
    setPage(el, 'landscape');
    expect(pageOf(el)).toBe('landscape');
    expect(xml(doc)).toContain(name === 'table' ? 'orient="land"' : '<?agastya-page landscape?>');
    setPage(el, 'a3-landscape');
    expect(pageOf(el)).toBe('a3-landscape');
    expect(xml(doc)).toContain('<?agastya-page a3?>');
    expect(xml(doc)).not.toContain('orient=');
    setPage(el, 'portrait');
    expect(xml(doc)).toBe(before);
  });
});
