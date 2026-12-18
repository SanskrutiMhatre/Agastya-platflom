// A picture after a list item's text stands on its own line in the editor, as in the PDF; an icon stays in the line.
import { describe, it, expect } from 'vitest';
import { Renderer } from '../view/render';

describe('a symbol after a list item\'s text', () => {
  it.each([['40mm', true], ['5mm', false]])('%s high: own line = %s', (height, own) => {
    const doc = new DOMParser().parseFromString(
      `<para><randomList><listItem><para>Item<symbol infoEntityIdent="ICN-X" reproductionHeight="${height}"/></para></listItem></randomList></para>`, 'application/xml');
    const dom = new Renderer(doc, { grammar: null, showTags: false, identCollapsed: false, procControls: false, images: () => 'data:image/png;base64,' } as never).renderDocument();
    const chip = dom.querySelector('.x-symbol-chip')!;
    expect(chip).toBeTruthy();
    expect(chip.classList.contains('x-symbol-own-line')).toBe(own);
  });
});
