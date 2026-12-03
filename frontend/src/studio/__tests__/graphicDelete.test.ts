// Deleting graphics, and the reproduction scale of symbols (owner's reports of 2026-12-03).
import { describe, it, expect } from 'vitest';
import { deleteElement } from '../core/ops';
import { symbolSize } from '../export/pdf-content';

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml');

describe('graphics', () => {
  it("deleting a figure's only graphic deletes the figure", () => {
    const d = parse('<levelledPara><para>a</para><figure><title>f</title><graphic infoEntityIdent="ICN-1"/></figure></levelledPara>');
    deleteElement(d.getElementsByTagName('graphic')[0], null);
    expect(d.getElementsByTagName('figure').length).toBe(0);
    expect(d.getElementsByTagName('para').length).toBe(1);
  });
  it('one of several sheets is deleted alone', () => {
    const d = parse('<levelledPara><figure><title>f</title><graphic infoEntityIdent="ICN-1"/><graphic infoEntityIdent="ICN-2"/></figure></levelledPara>');
    deleteElement(d.getElementsByTagName('graphic')[0], null);
    expect(Array.from(d.getElementsByTagName('graphic'), (g) => g.getAttribute('infoEntityIdent'))).toEqual(['ICN-2']);
  });
  it('a symbol resizes in proportion to its reproduction scale', () => {
    const at = (a: string) => symbolSize(parse(`<symbol ${a}/>`).documentElement, { w: 200, h: 100 });
    const half = at('reproductionScale="50"'); const double = at('reproductionScale="200"');
    expect(double.h / half.h).toBeCloseTo(4); expect(double.w / double.h).toBeCloseTo(2);
    expect(at('reproductionWidth="72pt"')).toEqual({ w: 72, h: 36 });
  });
});
