// A word-processor surface for the ancillary pages (owner request of 2026-12-03): a ribbon over a white page that is typed on directly. It is
// framework-free like the editors; what the page holds and how it is stored is the caller's (jssPage.ts: the page's XML; jsgPage.ts: the model).

import { captureCaret, insertAtCaret, pickSymbol, symbolElement, type SymbolHost } from '../lib/symbols';

export type PageAlign = 'left' | 'center' | 'right' | 'justify';
/** What the ribbon can do with the block the caret is in. A command that is absent is greyed. */
export interface BlockActions {
  /** a new block of the same kind after this one (also what Enter does) */
  addAfter?(): void;
  remove?(): void;
  move?(by: -1 | 1): void;
  align?(a: PageAlign): void;
}
export interface FieldSpec {
  label: string;
  /** bold, italic ... and picture symbols can go here */
  rich: boolean;
  fill(el: HTMLElement): void;
  read(el: HTMLElement): void;
  actions?: BlockActions;
  className?: string;
  placeholder?: string;
}

export const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
export const pageButton = (text: string, title: string, run: () => void, cls = 'wp-add'): HTMLButtonElement => {
  const b = make('button', cls, text);
  b.type = 'button'; b.title = title.replace(/^\+ /, ''); b.setAttribute('aria-label', text.replace(/^\+ /, ''));
  b.addEventListener('click', run);
  return b;
};

const ZOOMS = ['75', '90', '100', '125', '150'];

export class WordSurface {
  readonly page: HTMLElement;
  private readonly buttons: Array<{ el: HTMLButtonElement; can: () => boolean }> = [];
  private active: { el: HTMLElement; spec: FieldSpec } | null = null;
  private readonly root: HTMLElement;

  constructor(host: HTMLElement, private readonly opts: { readOnly: boolean; symbols?: SymbolHost; imageUrl?: (src: string) => string; font?: 'arial' | 'times' }) {
    this.root = make('div', 'wp');
    const bar = make('div', 'wp-ribbon');
    bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Page formatting');
    const scroll = make('div', 'wp-desk');
    this.page = make('div', `wp-page${opts.font === 'times' ? ' wp-times' : ''}`);
    scroll.append(this.page);
    this.root.append(bar, scroll);
    host.textContent = '';
    host.append(this.root);
    if (!opts.readOnly) this.ribbon(bar);
    const zoom = make('select', 'wp-zoom');
    zoom.setAttribute('aria-label', 'Zoom');
    for (const z of ZOOMS) { const o = make('option', '', `${z}%`); o.value = z; zoom.append(o); }
    zoom.value = '100';
    zoom.addEventListener('change', () => { (this.page.style as CSSStyleDeclaration & { zoom: string }).zoom = String(Number(zoom.value) / 100); });
    bar.append(make('span', 'wp-grow'), zoom);
    this.update();
  }

  destroy(): void { this.root.remove(); }

  /** Empty the page before it is drawn again; `focus` is the position of the field to put the caret back in. */
  clear(): void { this.page.textContent = ''; this.active = null; this.update(); }
  focusField(index: number): void {
    const all = this.page.querySelectorAll<HTMLElement>('.wp-field');
    all[Math.max(0, Math.min(index, all.length - 1))]?.focus();
  }
  indexOf(el: HTMLElement): number { return Array.from(this.page.querySelectorAll('.wp-field')).indexOf(el); }
  get current(): HTMLElement | null { return this.active?.el ?? null; }

  field(spec: FieldSpec): HTMLElement {
    const el = make('div', `wp-field${spec.className ? ` ${spec.className}` : ''}`);
    el.setAttribute('role', 'textbox');
    el.setAttribute('aria-label', spec.label);
    el.setAttribute('aria-multiline', String(spec.rich));
    if (spec.placeholder) el.dataset.ph = spec.placeholder;
    spec.fill(el);
    if (this.opts.readOnly) { el.setAttribute('aria-readonly', 'true'); return el; }
    el.setAttribute('contenteditable', 'true');
    el.spellcheck = true;
    el.addEventListener('focus', () => { this.active = { el, spec }; this.update(); });
    el.addEventListener('input', () => spec.read(el));
    el.addEventListener('paste', (e) => { e.preventDefault(); const t = (e.clipboardData?.getData('text/plain') ?? '').replace(/\s*\r?\n\s*/g, ' '); document.execCommand('insertText', false, t); });
    el.addEventListener('drop', (e) => e.preventDefault());
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey && spec.rich) { document.execCommand('insertLineBreak'); spec.read(el); } else spec.actions?.addAfter?.();
      } else if (!spec.rich && (e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) e.preventDefault();
    });
    return el;
  }

  private ribbon(bar: HTMLElement): void {
    const group = (name: string): HTMLElement => {
      const box = make('div', 'wp-group'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', name);
      const row = make('div', 'wp-tools');
      box.append(row, make('span', 'wp-group-name', name));
      bar.append(box);
      return row;
    };
    const add = (row: HTMLElement, text: string, title: string, run: () => void, can: () => boolean = () => true, cls = ''): void => {
      const b = make('button', `wp-btn ${cls}`.trim(), text);
      b.type = 'button'; b.title = title; b.setAttribute('aria-label', title);
      b.addEventListener('mousedown', (e) => e.preventDefault()); // the caret stays where it is
      b.addEventListener('click', run);
      row.append(b);
      this.buttons.push({ el: b, can });
    };
    const command = (name: string) => () => {
      if (typeof document.execCommand === 'function') document.execCommand(name);
      if (this.active) this.active.spec.read(this.active.el);
    };
    const rich = () => !!this.active?.spec.rich;
    const edit = group('Edit');
    add(edit, '↶', 'Undo', command('undo'));
    add(edit, '↷', 'Redo', command('redo'));
    const font = group('Font');
    add(font, 'B', 'Bold (Ctrl+B)', command('bold'), rich, 'wp-b');
    add(font, 'I', 'Italic (Ctrl+I)', command('italic'), rich, 'wp-i');
    add(font, 'U', 'Underline (Ctrl+U)', command('underline'), rich, 'wp-u');
    add(font, 'x²', 'Superscript', command('superscript'), rich);
    add(font, 'x₂', 'Subscript', command('subscript'), rich);
    const para = group('Paragraph');
    for (const [a, glyph, name] of [['left', '⯇≡', 'Align left'], ['center', '≡', 'Centre'], ['right', '≡⯈', 'Align right'], ['justify', '☰', 'Justify']] as Array<[PageAlign, string, string]>) {
      add(para, glyph, name, () => this.active?.spec.actions?.align?.(a), () => !!this.active?.spec.actions?.align);
    }
    const block = group('Blocks');
    add(block, '+ New', 'New line or paragraph below (Enter)', () => this.active?.spec.actions?.addAfter?.(), () => !!this.active?.spec.actions?.addAfter);
    add(block, '↑', 'Move up', () => this.active?.spec.actions?.move?.(-1), () => !!this.active?.spec.actions?.move);
    add(block, '↓', 'Move down', () => this.active?.spec.actions?.move?.(1), () => !!this.active?.spec.actions?.move);
    add(block, '✕', 'Delete this block', () => this.active?.spec.actions?.remove?.(), () => !!this.active?.spec.actions?.remove);
    const insert = group('Insert');
    add(insert, 'Ω Symbol…', 'Insert a symbol: a character or a picture', () => { void this.symbol(); }, () => !!this.active);
  }

  private async symbol(): Promise<void> {
    const at = this.active;
    const caret = captureCaret(this.page);
    if (!at || !caret) return;
    const host: SymbolHost = this.opts.symbols ?? { graphics: async () => [], uploadGraphic: async () => { throw new Error('Pictures cannot be added here.'); } };
    const pick = await pickSymbol(host, { pictures: at.spec.rich && !!this.opts.symbols });
    if (!pick || !at.el.isConnected) return;
    insertAtCaret(caret, pick.kind === 'char' ? pick.ch : symbolElement(document, pick.src, pick.height, this.opts.imageUrl?.(pick.src) ?? pick.src), false);
    at.spec.read(at.el);
  }

  private update(): void { for (const b of this.buttons) b.el.disabled = !b.can(); }
}
