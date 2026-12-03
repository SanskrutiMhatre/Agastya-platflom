// Symbols in the JSS and JSG editors: a character (Ω, ✓, ⚠ ...) or a small picture of the project, put where the author is typing, in a table cell
// or any other text. Framework-free, like the editors that use it. The S1000D Studio has its own dialogs and shares only the character list.

export const SYMBOL_CHARS: string[] = '° ± × ÷ µ Ω ≤ ≥ ≠ ≈ ∞ √ ∑ ∆ π α β γ δ ε θ λ σ φ ω ² ³ ¹ ½ ¼ ¾ ‰ ′ ″ • · – — … ← → ↑ ↓ ↔ ⇒ ⇔ ✓ ✔ ✗ ✘ □ ■ ○ ● △ ▲ ▽ ▼ ◇ ◆ ★ ☆ © ® ™ § ¶ € £ ¥ ¢ ₹ ∅ ∠ ⊥ ∥ ≡ ∝ ∫ ∂'.split(' ');

export const SYMBOL_CLASS = 'doc-symbol';
export const DEFAULT_SYMBOL_HEIGHT = '5mm';
const HEIGHT_RE = /^\d+(\.\d+)?(mm|cm|in|pt)$/;

export interface SymbolRun { t: 'symbol'; src: string; height?: string }
export interface SymbolPicture { src: string; name: string; url: string }
export interface SymbolHost {
  graphics(): Promise<SymbolPicture[]>;
  uploadGraphic(file: File): Promise<SymbolPicture>;
}
export type SymbolChoice = { kind: 'char'; ch: string } | { kind: 'picture'; src: string; height: string };

/** The picture as the sheet draws it. The model keeps only src and height; the url is for the screen. */
export function symbolElement(doc: Document, src: string, height: string | undefined, url: string): HTMLImageElement {
  const img = doc.createElement('img');
  img.className = SYMBOL_CLASS;
  img.setAttribute('data-src', src);
  if (height) img.setAttribute('data-height', height);
  img.setAttribute('contenteditable', 'false');
  img.src = url;
  img.alt = src.split('/').pop() ?? src;
  img.style.height = height && HEIGHT_RE.test(height) ? height : DEFAULT_SYMBOL_HEIGHT;
  return img;
}

/** The model run of an element the sheet drew for a symbol; null for anything else. */
export function symbolRun(el: Element): SymbolRun | null {
  if (!el.classList.contains(SYMBOL_CLASS)) return null;
  const src = el.getAttribute('data-src');
  if (!src) return null;
  const height = el.getAttribute('data-height');
  return { t: 'symbol', src, ...(height ? { height } : {}) };
}

// ── where the author is typing ───────────────────────────────────────────────────────────────────────────────────────────────

export type Caret =
  | { kind: 'field'; el: HTMLInputElement | HTMLTextAreaElement; start: number; end: number }
  | { kind: 'text'; el: HTMLElement; range: Range };

const isField = (n: unknown): n is HTMLInputElement | HTMLTextAreaElement => n instanceof HTMLTextAreaElement || (n instanceof HTMLInputElement && (n.type === 'text' || n.type === ''));

/** The caret inside `root`, kept so that it survives a dialog: a text field, or an editable run of the sheet. */
export function captureCaret(root: HTMLElement, lastField?: Element | null): Caret | null {
  const focused = document.activeElement;
  const field = isField(focused) && root.contains(focused) ? focused : null;
  if (field) return { kind: 'field', el: field, start: field.selectionStart ?? field.value.length, end: field.selectionEnd ?? field.value.length };
  const sel = window.getSelection();
  if (sel && sel.rangeCount) {
    const range = sel.getRangeAt(0);
    const at = range.startContainer.nodeType === 1 ? (range.startContainer as Element) : range.startContainer.parentElement;
    const el = at?.closest<HTMLElement>('[contenteditable="true"]');
    if (el && root.contains(el)) return { kind: 'text', el, range: range.cloneRange() };
  }
  if (lastField && isField(lastField) && lastField.isConnected && root.contains(lastField)) {
    return { kind: 'field', el: lastField, start: lastField.selectionStart ?? lastField.value.length, end: lastField.selectionEnd ?? lastField.value.length };
  }
  return null;
}

/** Put a character, or a drawn symbol, at a kept caret and tell the field it changed. False when the field has gone (the sheet was redrawn meanwhile). */
export function insertAtCaret(caret: Caret, what: string | Node, notify = true): boolean {
  const el = caret.el;
  if (!el.isConnected) return false;
  if (caret.kind === 'field') {
    if (typeof what !== 'string') return false;
    el.focus();
    caret.el.setRangeText(what, caret.start, caret.end, 'end');
  } else {
    el.focus();
    const node = typeof what === 'string' ? document.createTextNode(what) : what;
    const range = caret.range;
    range.deleteContents();
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }
  if (notify) el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

// ── the dialog ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};
const button = (cls: string, text: string, run: () => void): HTMLButtonElement => {
  const b = make('button', cls, text);
  b.type = 'button';
  b.addEventListener('click', run);
  return b;
};

/**
 * Choose a character or a picture symbol. `pictures: false` where only characters can go (a heading, a caption, a cell of a plain grid).
 * Resolves to null when closed.
 */
export function pickSymbol(host: SymbolHost, opts: { pictures: boolean }): Promise<SymbolChoice | null> {
  return new Promise((resolve) => {
    const dlg = make('dialog', 'sym-dialog');
    dlg.setAttribute('data-testid', 'symbol-picker');
    dlg.setAttribute('aria-label', 'Insert a symbol');
    let settled = false;
    const done = (v: SymbolChoice | null): void => {
      if (settled) return;
      settled = true;
      if (typeof dlg.close === 'function') dlg.close();
      dlg.remove();
      resolve(v);
    };
    dlg.addEventListener('cancel', () => done(null));
    dlg.append(make('h3', '', 'Insert a symbol'), make('h4', '', 'Characters'));
    const chars = make('div', 'sym-chars');
    for (const c of SYMBOL_CHARS) {
      const b = button('sym-char', c, () => done({ kind: 'char', ch: c }));
      b.title = `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
      chars.append(b);
    }
    dlg.append(chars, make('h4', '', 'Pictures'));

    if (!opts.pictures) {
      dlg.append(make('p', 'sym-hint', 'Only characters can go here. A picture symbol goes in body text: a paragraph, a list item or a table cell.'));
    } else {
      const size = make('input', 'sym-size');
      size.type = 'number'; size.min = '1'; size.max = '100'; size.step = '0.5'; size.value = '5';
      size.setAttribute('aria-label', 'Symbol height in millimetres');
      const sizeRow = make('label', 'sym-row', 'Height (mm) ');
      sizeRow.append(size);
      const grid = make('div', 'sym-pictures');
      const msg = make('p', 'sym-hint', 'Loading the project’s pictures…');
      const chosen = (src: string): void => {
        const mm = Number(size.value);
        if (!(mm >= 1 && mm <= 100)) { msg.textContent = 'The height is between 1 and 100 mm.'; size.focus(); return; }
        done({ kind: 'picture', src, height: `${mm}mm` });
      };
      const file = make('input');
      file.type = 'file'; file.accept = 'image/png,image/jpeg,image/gif,image/svg+xml';
      file.setAttribute('aria-label', 'Upload a symbol picture');
      const upload = make('label', 'sym-row', 'Upload a new one ');
      upload.append(file);
      file.addEventListener('change', () => {
        const f = file.files?.[0];
        if (!f) return;
        msg.textContent = 'Uploading…';
        host.uploadGraphic(f).then((g) => chosen(g.src), (e: unknown) => { msg.textContent = `The upload failed: ${e instanceof Error ? e.message : String(e)}`; });
      });
      host.graphics().then((list) => {
        msg.textContent = list.length ? '' : 'The project has no pictures yet: upload one below.';
        for (const g of list) {
          const b = button('sym-picture', '', () => chosen(g.src));
          b.title = g.name;
          const img = make('img');
          img.src = g.url; img.alt = '';
          b.append(img, make('span', '', g.name));
          grid.append(b);
        }
      }, (e: unknown) => { msg.textContent = `Could not list the pictures: ${e instanceof Error ? e.message : String(e)}`; });
      dlg.append(sizeRow, msg, grid, upload);
    }
    const foot = make('div', 'sym-foot');
    foot.append(button('btn', 'Cancel', () => done(null)));
    dlg.append(foot);
    document.body.append(dlg);
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  });
}
