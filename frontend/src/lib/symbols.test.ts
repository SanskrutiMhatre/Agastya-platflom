// Symbols in the sheets of the JSS and JSG editors (owner request of 2026-12-03): drawn from the model, read back unchanged, put at the caret.
import { describe, it, expect, afterEach } from 'vitest';
import { renderInline, readInline } from '../jss/inline';
import { inlineHtml, readInline as readJsg } from '../jsg/editor';
import { captureCaret, insertAtCaret, symbolElement } from './symbols';
import type { Inline } from '../jss/model';

const runs: Inline[] = [{ t: 'text', text: 'Check ' }, { t: 'symbol', src: 'Media/lamp.png', height: '6mm' }, { t: 'text', text: ' Ω' }, { t: 'symbol', src: 'Media/b.svg' }];
afterEach(() => { document.body.innerHTML = ''; });

describe('symbols in text', () => {
  it('the JSS sheet draws a symbol and reads it back as it was', () => {
    const e = document.createElement('div');
    renderInline(e, runs, new Map(), (s) => `/api/x/${s}`);
    expect(e.querySelectorAll('img.doc-symbol').length).toBe(2);
    expect(e.querySelector('img')!.getAttribute('src')).toBe('/api/x/Media/lamp.png');
    expect(readInline(e)).toEqual(runs);
  });
  it('the JSG sheet does the same, also for a symbol that ends the text', () => {
    const e = document.createElement('div');
    e.innerHTML = inlineHtml(runs as never, (s) => `/api/x/${s}`);
    expect(readJsg(e)).toEqual(runs);
  });
  it('a character and a picture go where the caret is in a table cell, and the cell is told', () => {
    document.body.innerHTML = '<table><tbody><tr><td><div contenteditable="true">ab</div></td></tr></tbody></table>';
    const cell = document.querySelector('div[contenteditable]') as HTMLElement;
    let told = 0; cell.addEventListener('input', () => { told += 1; });
    const range = document.createRange(); range.setStart(cell.firstChild!, 1); range.collapse(true);
    window.getSelection()!.removeAllRanges(); window.getSelection()!.addRange(range);
    expect(insertAtCaret(captureCaret(document.body)!, 'Ω')).toBe(true);
    expect(insertAtCaret(captureCaret(document.body)!, symbolElement(document, 'Media/lamp.png', '5mm', 'x.png'))).toBe(true);
    expect(told).toBe(2);
    expect(readInline(cell)).toEqual([{ t: 'text', text: 'aΩ' }, { t: 'symbol', src: 'Media/lamp.png', height: '5mm' }, { t: 'text', text: 'b' }]);
  });
  it('a plain grid cell takes a character at its cursor', () => {
    document.body.innerHTML = '<input type="text" value="10 mm">';
    const i = document.querySelector('input')!; i.focus(); i.setSelectionRange(2, 2);
    insertAtCaret(captureCaret(document.body)!, '°');
    expect(i.value).toBe('10° mm');
  });
});
