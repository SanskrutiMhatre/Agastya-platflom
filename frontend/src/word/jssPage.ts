// A JSS ancillary page (a small XML file: <foreword>, <demolition> ...) drawn as a page and typed on. Only what the author touches is rewritten:
// the other elements, attributes and comments of the file stay as they are. The page's structure is changed block by block (a new paragraph, line,
// item or row of the same kind; delete; move); anything else is what the XML view is for.

import { symbolElement, symbolRun, type SymbolHost } from '../lib/symbols';
import { WordSurface, make, pageButton, type BlockActions, type PageAlign } from './surface';

export interface JssPageOptions {
  readOnly: boolean;
  onChange(xml: string): void;
  symbols?: SymbolHost;
  imageUrl(src: string): string;
}

const MARKS = ['b', 'i', 'u', 'sup', 'sub'];
/** The elements whose text the stylesheet prints with its marks (the others print as plain words). */
const FORMATTED = new Set(['para', 'item', 'disclosureNotice', 'repairNotice']);
const REPEATS = new Set(['para', 'item', 'line', 'step', 'part', 'note', 'warning', 'caution', 'symbol', 'defitem', 'handbook', 'abbreviation']);
const NAMES: Record<string, string> = {
  para: 'Paragraph', item: 'Item', line: 'Line', title: 'Heading', documentType: 'Type of document', disclosureNotice: 'Disclosure notice', repairNotice: 'Repair notice',
  applicability: 'Applicability', term: 'Label', def: 'Text', inbr: 'INBR No.', closing: 'Closing', symbol: 'Symbol meaning',
};
const nice = (n: string) => NAMES[n] ?? n.charAt(0).toUpperCase() + n.slice(1).replace(/([A-Z])/g, ' $1').toLowerCase();
const kids = (e: Element, name?: string): Element[] => Array.from(e.children).filter((c) => !name || c.localName === name);
const isInline = (e: Element): boolean => MARKS.includes(e.localName) || e.localName === 'br' || e.localName === 'xref' || (e.localName === 'symbol' && e.hasAttribute('src') && !e.childNodes.length);
const isText = (e: Element): boolean => kids(e).every(isInline);

export function mountJssPage(host: HTMLElement, xml: string, opts: JssPageOptions): { destroy(): void } | null {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length || !doc.documentElement) return null;
  const surface = new WordSurface(host, { readOnly: opts.readOnly, symbols: opts.symbols, imageUrl: opts.imageUrl });
  const root = doc.documentElement;

  const changed = () => {
    const body = new XMLSerializer().serializeToString(doc);
    opts.onChange(/^\s*<\?xml/.test(body) ? body : `<?xml version="1.0" encoding="UTF-8"?>\n${body}`);
  };
  const redraw = (focus: number) => { draw(); if (focus >= 0) surface.focusField(focus); };
  const structural = (fn: () => void, focusBy = 0) => {
    const at = surface.current ? surface.indexOf(surface.current) : -1;
    fn(); changed(); redraw(at < 0 ? -1 : at + focusBy);
  };

  // ── text ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const fill = (el: HTMLElement, from: Element, rich: boolean): void => {
    if (!rich) { el.textContent = (from.textContent ?? '').replace(/\s+/g, ' ').trim(); return; }
    const put = (into: Node, n: Node): void => {
      if (n.nodeType === 3) { into.appendChild(document.createTextNode((n.nodeValue ?? '').replace(/\s+/g, ' '))); return; }
      if (n.nodeType !== 1) return;
      const e = n as Element;
      if (MARKS.includes(e.localName) || e.localName === 'br') { const h = document.createElement(e.localName); for (const c of Array.from(e.childNodes)) put(h, c); into.appendChild(h); }
      else if (e.localName === 'symbol') into.appendChild(symbolElement(document, e.getAttribute('src') ?? '', e.getAttribute('height') ?? undefined, opts.imageUrl(e.getAttribute('src') ?? '')));
      else { const chip = make('span', 'wp-chip', e.textContent || `<${e.localName}>`); chip.setAttribute('contenteditable', 'false'); chip.dataset.xml = new XMLSerializer().serializeToString(e); into.appendChild(chip); }
    };
    for (const c of Array.from(from.childNodes)) put(el, c);
    // the indentation around the words is layout of the file, not text of the page
    const first = el.firstChild; if (first?.nodeType === 3) first.nodeValue = (first.nodeValue ?? '').replace(/^ /, '');
    const last = el.lastChild; if (last?.nodeType === 3) last.nodeValue = (last.nodeValue ?? '').replace(/ $/, '');
  };
  const read = (el: HTMLElement, into: Element, rich: boolean): void => {
    while (into.firstChild) into.removeChild(into.firstChild);
    if (!rich) { const t = (el.textContent ?? '').replace(/[\s ]+/g, ' '); if (t.trim()) into.appendChild(doc.createTextNode(t.trim())); return; }
    const put = (to: Element, n: Node): void => {
      if (n.nodeType === 3) { const t = (n.nodeValue ?? '').replace(/ /g, ' '); if (t) to.appendChild(doc.createTextNode(t)); return; }
      if (n.nodeType !== 1) return;
      const h = n as HTMLElement;
      const symbol = symbolRun(h);
      if (symbol) { const s = doc.createElement('symbol'); s.setAttribute('src', symbol.src); if (symbol.height) s.setAttribute('height', symbol.height); to.appendChild(s); return; }
      if (h.dataset.xml) { const kept = new DOMParser().parseFromString(h.dataset.xml, 'application/xml').documentElement; to.appendChild(doc.importNode(kept, true)); return; }
      const name = h.localName === 'strong' ? 'b' : h.localName === 'em' ? 'i' : h.localName;
      if (name === 'br') { if (h.nextSibling) to.appendChild(doc.createElement('br')); return; }
      if (MARKS.includes(name)) { const m = doc.createElement(name); for (const c of Array.from(h.childNodes)) put(m, c); if (m.childNodes.length) to.appendChild(m); return; }
      for (const c of Array.from(h.childNodes)) put(to, c);
    };
    for (const c of Array.from(el.childNodes)) put(into, c);
  };

  /** An empty block of the same kind (its attributes kept, its words and pictures left out). */
  const blank = (e: Element): Element => {
    const copy = e.cloneNode(true) as Element;
    const walk = (x: Element) => { if (isText(x)) { while (x.firstChild) x.removeChild(x.firstChild); } else for (const c of kids(x)) walk(c); };
    walk(copy);
    return copy;
  };
  const siblings = (e: Element) => kids(e.parentElement as Element, e.localName);
  const after = (e: Element, n: Element) => { e.parentNode!.insertBefore(n, e.nextSibling); e.parentNode!.insertBefore(doc.createTextNode('\n'), n); };
  const actionsFor = (e: Element): BlockActions => {
    if (e === root || !REPEATS.has(e.localName)) return {};
    return {
      addAfter: () => structural(() => after(e, blank(e)), 1),
      ...(siblings(e).length > 1 ? { remove: () => structural(() => e.remove(), -1) } : {}),
      ...(siblings(e).length > 1 ? {
        move: (by: -1 | 1) => {
          const list = siblings(e); const other = list[list.indexOf(e) + by];
          if (!other) return;
          structural(() => { if (by < 0) other.before(e); else other.after(e); }, by);
        },
      } : {}),
      ...(e.localName === 'para' ? { align: (a: PageAlign) => { e.setAttribute('align', a); changed(); if (surface.current) surface.current.style.textAlign = a; } } : {}),
    };
  };
  const text = (e: Element, label?: string, cls = '', actions = actionsFor(e)): HTMLElement => {
    const rich = FORMATTED.has(e.localName) || (e.localName === 'line' && e.parentElement?.localName === 'safetyWarning') || (e.localName === 'symbol');
    const el = surface.field({
      label: label ?? `${nice(e.localName)}${siblings0(e)}`, rich, actions, className: `wp-${e.localName}${cls ? ` ${cls}` : ''}`, placeholder: label ?? nice(e.localName),
      fill: (f) => fill(f, e, rich), read: (f) => { read(f, e, rich); changed(); },
    });
    const align = e.getAttribute('align'); if (align) el.style.textAlign = align;
    if (e.getAttribute('emphasis')) el.style.fontWeight = 'bold';
    return el;
  };
  const siblings0 = (e: Element): string => { if (e === root || !e.parentElement) return ''; const list = siblings(e); return list.length > 1 ? ` ${list.indexOf(e) + 1}` : ''; };
  const attrField = (e: Element, attr: string, label: string, actions: BlockActions = {}) => surface.field({
    label, rich: false, actions, placeholder: label,
    fill: (f) => { f.textContent = e.getAttribute(attr) ?? ''; }, read: (f) => { e.setAttribute(attr, (f.textContent ?? '').trim()); changed(); },
  });

  // ── tables ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const grid = (into: HTMLElement, heads: string[], rows: Element[], cells: (row: Element, n: number) => HTMLElement[], add: (() => void) | null, addText: string) => {
    const table = make('table', 'wp-table');
    const top = make('tr'); for (const h of heads) top.append(make('th', '', h));
    const body = make('tbody'); body.append(top);
    rows.forEach((r, i) => {
      const tr = make('tr');
      for (const c of cells(r, i + 1)) { const td = make('td'); td.append(c); tr.append(td); }
      body.append(tr);
    });
    table.append(body); into.append(table);
    if (add && !opts.readOnly) into.append(pageButton(`+ ${addText}`, `+ ${addText}`, () => structural(add)));
  };
  const rowActions = (r: Element, add: () => void): BlockActions => ({ ...actionsFor(r), addAfter: add, remove: () => structural(() => r.remove(), -1) });

  const picture = (into: HTMLElement, e: Element) => {
    const box = make('div', 'wp-picture');
    const src = e.getAttribute('src') ?? '';
    if (src) { const img = make('img'); img.src = opts.imageUrl(src); img.alt = src.split('/').pop() ?? src; box.append(img); } else box.append(make('span', 'wp-hint', 'No picture'));
    if (!opts.readOnly && opts.symbols) {
      const pick = make('select', 'wp-pick');
      pick.setAttribute('aria-label', 'Picture');
      const now = make('option', '', src ? src.split('/').pop() : 'Choose a picture…'); now.value = src; pick.append(now);
      void opts.symbols.graphics().then((list) => { for (const g of list) if (g.src !== src) { const o = make('option', '', g.name); o.value = g.src; pick.append(o); } }, () => undefined);
      pick.addEventListener('change', () => { structural(() => e.setAttribute('src', pick.value)); });
      const file = make('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/gif,image/svg+xml'; file.setAttribute('aria-label', 'Upload a picture');
      file.addEventListener('change', () => { const f = file.files?.[0]; if (f) void opts.symbols!.uploadGraphic(f).then((g) => structural(() => e.setAttribute('src', g.src)), (err: unknown) => { box.append(make('span', 'wp-hint', err instanceof Error ? err.message : String(err))); }); });
      box.append(pick, file);
    }
    into.append(box);
  };

  // ── the page ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
  const element = (into: HTMLElement, e: Element): void => {
    const name = e.localName;
    if (e.hasAttribute('rows') && !e.children.length) {
      const label = make('label', 'wp-rows', 'Blank ruled rows printed ');
      const n = make('input'); n.type = 'number'; n.min = '0'; n.max = '200'; n.value = e.getAttribute('rows') ?? '0'; n.disabled = opts.readOnly;
      n.addEventListener('input', () => { e.setAttribute('rows', String(Math.max(0, Math.min(200, Number(n.value) || 0)))); changed(); });
      label.append(n); into.append(label, make('p', 'wp-hint', 'This page is a form filled in by hand after printing.'));
      return;
    }
    if (name === 'associatedHandbooks') {
      const rows = kids(e, 'handbook');
      const child = (r: Element, tag: string) => kids(r, tag)[0] ?? r.appendChild(doc.createElement(tag));
      const add = () => { const last = rows[rows.length - 1]; if (last) after(last, blank(last)); else { const h = doc.createElement('handbook'); h.setAttribute('sr', ''); h.append(doc.createElement('title'), doc.createElement('inbr')); e.appendChild(h); } };
      grid(into, ['Sr. No.', 'Title of handbook', 'INBR No.'], rows, (r, n) => [
        attrField(r, 'sr', `Sr. No., row ${n}`, rowActions(r, () => structural(add))),
        text(child(r, 'title'), `Title, row ${n}`, '', rowActions(r, () => structural(add))),
        text(child(r, 'inbr'), `INBR No., row ${n}`, '', rowActions(r, () => structural(add))),
      ], add, 'Add handbook');
      return;
    }
    if (name === 'listOfAbbreviations') {
      const rows = kids(e, 'abbreviation');
      const add = () => { const a = doc.createElement('abbreviation'); a.setAttribute('term', ''); e.appendChild(a); };
      grid(into, ['Abbreviation', 'Expansion'], rows, (r, n) => [attrField(r, 'term', `Abbreviation, row ${n}`, rowActions(r, () => structural(add))), text(r, `Expansion, row ${n}`, '', rowActions(r, () => structural(add)))], add, 'Add abbreviation');
      if (!rows.length) into.append(make('p', 'wp-hint', 'With no abbreviations a blank ruled form is printed.'));
      return;
    }
    if (name === 'deflist') {
      const rows = kids(e, 'defitem');
      grid(into, ['Label', 'Text'], rows, (r, n) => {
        const term = kids(r, 'term')[0]; const def = kids(r, 'def')[0]; const title = term?.textContent?.trim() || `row ${n}`;
        const right = make('div');
        if (def) { const lines = kids(def, 'line'); if (lines.length) lines.forEach((l, k) => right.append(text(l, `${title}, line ${k + 1}`))); else right.append(text(def, title)); }
        return [term ? text(term, `Label, row ${n}`, '', rowActions(r, () => structural(() => after(r, blank(r))))) : make('span'), right];
      }, rows.length ? () => after(rows[rows.length - 1], blank(rows[rows.length - 1])) : null, 'Add row');
      return;
    }
    if (name === 'graphic' || name === 'figure') { picture(into, e); return; }
    if (name === 'symbol' && e.hasAttribute('src') && e.parentElement?.localName === 'symbolList') {
      const row = make('div', 'wp-symbol-row');
      picture(row, e); row.append(text(e)); into.append(row);
      return;
    }
    if (name === 'list') {
      const list = make(e.getAttribute('type') === 'bullet' ? 'ul' : 'ol', `wp-list wp-list-${e.getAttribute('type') ?? 'number'}`);
      for (const c of kids(e)) { const li = make('li'); element(li, c); list.append(li); }
      into.append(list);
      return;
    }
    if (isText(e) && (e !== root || !!(e.textContent ?? '').trim())) { into.append(text(e)); return; }
    const box = make('div', `wp-box wp-box-${name}`);
    if (name === 'note' || name === 'warning' || name === 'caution') box.append(make('div', 'wp-box-name', name.toUpperCase()));
    for (const c of kids(e)) element(box, c);
    into.append(box);
  };

  function draw(): void {
    surface.clear();
    surface.page.className = `wp-page wp-root-${root.localName}`;
    if (!root.children.length && !(root.textContent ?? '').trim() && !root.hasAttribute('rows') && root.localName !== 'listOfAbbreviations' && root.localName !== 'associatedHandbooks') {
      surface.page.append(make('p', 'wp-hint', 'This page has no text yet.'));
      if (!opts.readOnly) surface.page.append(pageButton('+ Add paragraph', '+ Add paragraph', () => { root.appendChild(doc.createElement('para')); changed(); redraw(0); }));
      return;
    }
    if (root.hasAttribute('rows') || ['associatedHandbooks', 'listOfAbbreviations'].includes(root.localName) || (isText(root) && (root.textContent ?? '').trim())) element(surface.page, root);
    else for (const c of kids(root)) element(surface.page, c);
  }
  draw();
  return { destroy: () => surface.destroy() };
}
