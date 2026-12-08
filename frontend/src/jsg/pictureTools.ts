// The small bar shown for a picture that was clicked in either JSG editor: its size and removing it; Delete removes it, + and - resize it.

import type { Graphic } from './model';
import { symbolRun } from '../lib/symbols';
import { mk } from './shared';

export interface PictureHost {
  root: HTMLElement;
  notify(message: string): void;
  /** a figure or cell picture of the model (a symbol in text is read back from the sheet itself) */
  graphicOf(img: Element): { g: Graphic; remove: () => void } | undefined;
  /** a change that has already been made on screen: record it */
  changed(): void;
  /** where the keyboard goes after a picture of the model was removed */
  refocus(): void;
}

export class PictureTools {
  private bar: HTMLElement | null = null; private img: HTMLElement | null = null;
  private keys: { remove: () => void; step: (by: 1 | -1) => void } | null = null;
  constructor(private readonly host: PictureHost) {}

  close(): void { this.keys = null; this.bar?.remove(); this.bar = null; this.img?.classList.remove('jsg-picsel'); this.img = null; }
  /** True when the key was meant for the picture clicked. */
  key(e: KeyboardEvent): boolean {
    const keys = this.keys; if (!keys) return false;
    if (e.key === 'Delete' || e.key === 'Backspace') { keys.remove(); return true; }
    if (e.key === '+' || e.key === '=') { keys.step(1); return true; }
    if (e.key === '-') { keys.step(-1); return true; }
    this.close(); return e.key === 'Escape';
  }
  click(e: Event): void {
    this.close();
    const img = e.target as HTMLImageElement; if (img.tagName !== 'IMG') return;
    const symbol = !!symbolRun(img); const graphic = this.host.graphicOf(img);
    if (!symbol && !graphic) return;
    const editable = symbol ? img.closest<HTMLElement>('[contenteditable="true"]') : null;
    if (symbol && !editable) return;
    img.classList.add('jsg-picsel'); this.img = img;
    // a symbol is sized by its height (it sits in a line of text), a figure or cell picture by its width
    const now = parseFloat((symbol ? img.getAttribute('data-height') ?? '5mm' : graphic!.g.width?.endsWith('mm') ? graphic!.g.width : '') || String(Math.round((img.offsetWidth || 0) / 3.78) || 80));
    const max = symbol ? 100 : 170;                                    // mm: a symbol as the picker allows, a picture up to the text width
    const bar = mk('div', 'jsg-picbar'); bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Picture');
    const size = document.createElement('input'); size.type = 'number'; size.min = '1'; size.max = String(max); size.step = '1'; size.value = String(now); size.setAttribute('aria-label', symbol ? 'Picture height in millimetres' : 'Picture width in millimetres');
    const apply = (mm: number): void => {
      if (!(mm >= 1 && mm <= max)) return this.host.notify(`A picture is between 1 and ${max} mm.`);
      size.value = String(mm);
      if (editable) { img.setAttribute('data-height', `${mm}mm`); img.style.height = `${mm}mm`; editable.dispatchEvent(new Event('input', { bubbles: true })); }
      else { graphic!.g.width = `${mm}mm`; delete graphic!.g.height; img.style.width = `${mm}mm`; }
      this.host.changed();
    };
    size.addEventListener('change', () => apply(Number(size.value)));
    const remove = (): void => {
      this.close();
      if (editable) { img.remove(); editable.focus(); editable.dispatchEvent(new Event('input', { bubbles: true })); this.host.changed(); } else { graphic!.remove(); this.host.refocus(); }
    };
    const btn = (label: string, title: string, run: () => void): HTMLButtonElement => { const b = document.createElement('button'); b.textContent = label; b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.addEventListener('mousedown', (ev) => ev.preventDefault()); b.addEventListener('click', run); return b; };
    const step = symbol ? 1 : 10;
    const resize = (by: 1 | -1): void => apply(Math.min(max, Math.max(1, Number(size.value) + by * step)));
    const del = btn('Remove', 'Remove this picture', remove); del.title = 'Remove this picture (Delete key)';
    bar.append(document.createTextNode(symbol ? 'Height' : 'Width'), btn('−', 'Make the picture smaller', () => resize(-1)), size, document.createTextNode('mm'), btn('+', 'Make the picture larger', () => resize(1)), del);
    const at = img.getBoundingClientRect();
    bar.style.left = `${Math.max(8, at.left)}px`; bar.style.top = `${Math.max(8, at.top - 36)}px`;
    this.host.root.appendChild(bar); this.bar = bar;
    this.keys = { remove, step: resize };
    img.tabIndex = -1; img.focus();                                    // so the keys come here
  }
}
