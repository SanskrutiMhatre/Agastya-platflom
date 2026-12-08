// A JSG ancillary page (front matter of the handbook or parts list, held in the document's model) drawn as a page and typed on. Text that the
// stylesheets print with marks keeps its bold, italic, underline and symbols; table cells and cover lines are plain words. The test ids and field
// names are those of the form view, so both say the same thing.

import { COVER_PICTURES, pictureField } from '../jsg/shared';
import { inlineHtml, readInline } from '../jsg/editor';
import { META_FIELDS, newPara, text, type Align, type Front, type Inline, type JsgDoc, type List, type Para } from '../jsg/model';
import type { SymbolHost } from '../lib/symbols';
import { WordSurface, make, pageButton, type BlockActions } from './surface';

export interface JsgPageOptions {
  doc: JsgDoc;
  pageId: string;
  ispl: boolean;
  readOnly: boolean;
  /** the model was changed */
  touch(): void;
  symbols?: SymbolHost;
  imageUrl(src: string): string;
}

type Row = Record<string, string>;
type Col = { key: string; label: string };

export function mountJsgPage(host: HTMLElement, o: JsgPageOptions): { destroy(): void } {
  const surface = new WordSurface(host, { readOnly: o.readOnly, symbols: o.symbols, imageUrl: o.imageUrl, font: 'times' });
  const front: Front = o.doc.front;
  const has = (k: keyof Front['has']) => { front.has[k] = true; };
  const structural = (fn: () => void, focusBy = 0) => {
    const at = surface.current ? surface.indexOf(surface.current) : -1;
    fn(); o.touch(); draw(); if (at >= 0) surface.focusField(at + focusBy);
  };
  const listActions = <T,>(arr: T[], i: number, blank: () => T, mark: () => void): BlockActions => ({
    addAfter: () => structural(() => { mark(); arr.splice(i + 1, 0, blank()); }, 1),
    remove: () => structural(() => { mark(); arr.splice(i, 1); }, -1),
    ...(arr.length > 1 ? { move: (by: -1 | 1) => { if (arr[i + by] === undefined) return; structural(() => { mark(); [arr[i], arr[i + by]] = [arr[i + by], arr[i]]; }, by); } } : {}),
  });

  const rich = (label: string, get: () => Inline[], set: (v: Inline[]) => void, actions: BlockActions = {}, placeholder = label) => surface.field({
    label, rich: true, actions, placeholder,
    fill: (el) => { el.innerHTML = inlineHtml(get(), o.imageUrl); }, // inlineHtml escapes every word of the model
    read: (el) => { set(readInline(el)); o.touch(); },
  });
  const words = (label: string, get: () => string, set: (v: string) => void, opts: { actions?: BlockActions; cls?: string; ph?: string } = {}) => surface.field({
    label, rich: false, actions: opts.actions, className: opts.cls, placeholder: opts.ph ?? label,
    fill: (el) => { el.textContent = get(); }, read: (el) => { set((el.textContent ?? '').replace(/ /g, ' ')); o.touch(); },
  });
  const section = (testid: string): HTMLElement => { const d = make('div', 'wp-box'); d.setAttribute('data-testid', testid); surface.page.append(d); return d; };
  const title = (t: string) => surface.page.append(make('div', 'wp-title', t));
  const addButton = (into: HTMLElement, noun: string, run: () => void) => { if (!o.readOnly) into.append(pageButton(`Add ${noun}`, `Add ${noun}`, () => structural(run))); };
  const count = (label: string, value: number, max: number, set: (n: number) => void) => {
    const l = make('label', 'wp-rows', `${label} `);
    const n = make('input'); n.type = 'number'; n.min = '0'; n.max = String(max); n.value = String(value); n.disabled = o.readOnly;
    n.addEventListener('input', () => { set(Math.max(0, Math.min(max, Number(n.value) || 0))); o.touch(); });
    l.append(n); surface.page.append(l);
  };

  const lines = (list: Inline[][], noun: string, mark: () => void, empty?: string) => {
    const box = section('jsg-anc-lines');
    if (!list.length && empty) box.append(make('p', 'wp-hint', empty));
    const ol = make('ol', 'wp-list');
    list.forEach((_, i) => {
      const li = make('li');
      li.append(rich(`${noun} ${i + 1}`, () => list[i], (v) => { mark(); list[i] = v; }, listActions<Inline[]>(list, i, () => [], mark)));
      ol.append(li);
    });
    box.append(ol); addButton(box, noun, () => { mark(); list.push([]); });
  };

  const table = <R extends object>(rows: R[], cols: Col[], blank: () => R, noun: string, mark: () => void) => {
    const box = section('jsg-anc-rows');
    const t = make('table', 'wp-table'); const body = make('tbody'); const head = make('tr');
    for (const c of cols) head.append(make('th', '', c.label));
    body.append(head);
    rows.forEach((r, i) => {
      const tr = make('tr'); const row = r as unknown as Row;
      for (const c of cols) { const td = make('td'); td.append(words(`${c.label}, row ${i + 1}`, () => row[c.key] ?? '', (v) => { mark(); row[c.key] = v; }, { actions: listActions(rows, i, blank, mark), ph: ' ' })); tr.append(td); }
      body.append(tr);
    });
    t.append(body); box.append(t);
    if (!rows.length) box.append(make('p', 'wp-hint', `No ${noun} yet.`));
    addButton(box, noun, () => { mark(); rows.push(blank()); });
  };

  const paragraphs = (all: Array<Para | { k: string }>, noun: string, mark: () => void, opts: { numbered?: boolean; empty?: string; label?: (i: number) => string; testid?: string } = {}) => {
    const box = section(opts.testid ?? 'jsg-anc-paras');
    if (!all.length && opts.empty) box.append(make('p', 'wp-hint', opts.empty));
    let n = 0;
    all.forEach((b, i) => {
      if (b.k === 'list') {
        const list = b as List;
        const ol = make('ol', 'wp-list wp-list-alpha');
        list.items.forEach((it, k) => {
          const li = make('li');
          const first = () => it.parts.find((p) => p.k === 'text' || p.k === 'para') as Para | undefined;
          li.append(rich(`List item ${k + 1}`, () => first()?.inline ?? [], (v) => { mark(); const p = first(); if (p) p.inline = v; else it.parts.unshift({ k: 'text', inline: v }); },
            listActions(list.items, k, () => ({ parts: [{ k: 'text' as const, inline: [] }] }), mark)));
          ol.append(li);
        });
        box.append(ol);
        return;
      }
      if (b.k !== 'para') return;
      const p = b as Para;
      const numbered = !!opts.numbered && (!o.ispl || p.indent === 2); if (numbered) n++;
      const row = make('div', 'wp-para-row');
      row.append(make('span', 'wp-num', numbered ? `${n}.` : ''));
      const field = rich(opts.label ? opts.label(i) : `${noun} ${i + 1}`, () => p.inline, (v) => { mark(); p.inline = v; }, {
        ...listActions(all, i, () => newPara(''), mark),
        align: (a) => { mark(); p.align = a as Align; field.style.textAlign = a; o.touch(); },
      });
      if (p.align) field.style.textAlign = p.align;
      row.append(field); box.append(row);
    });
    addButton(box, noun, () => { mark(); all.push(newPara('')); });
    return box;
  };

  const draw = (): void => {
    surface.clear();
    switch (o.pageId) {
      case 'cover': {
        const box = section('jsg-anc-cover');
        const skip = o.ispl ? ['subtitle'] : ['qtyUnit'];
        for (const f of META_FIELDS) {
          if (skip.includes(f.key)) continue;
          const row = make('div', 'wp-cover-row');
          if (o.symbols && COVER_PICTURES.includes(f.key)) {
            row.append(make('span', 'wp-cover-label', f.label), pictureField(f.label, () => o.doc.meta[f.key] ?? '', (v) => { o.doc.meta[f.key] = v; o.touch(); }, o.readOnly, { uploadGraphic: (file) => o.symbols!.uploadGraphic(file), url: o.imageUrl }));
            box.append(row); continue;
          }
          row.append(make('span', 'wp-cover-label', f.label), words(f.label, () => o.doc.meta[f.key] ?? '', (v) => { o.doc.meta[f.key] = v; }, { cls: `wp-cover-${f.key}`, ph: f.hint ?? f.label }));
          box.append(row);
        }
        for (const [name, arr] of [['Supplied by', o.doc.supplier], ['Issued by', o.doc.issuedBy]] as Array<[string, string[]]>) {
          box.append(make('div', 'wp-box-name', name));
          arr.forEach((_, i) => box.append(words(`${name}, line ${i + 1}`, () => arr[i], (v) => { arr[i] = v; }, { actions: listActions(arr, i, () => '', () => undefined), cls: 'wp-center' })));
          addButton(box, `${name.toLowerCase()} line`, () => { arr.push(''); });
        }
        return;
      }
      case 'certificate': {
        if (!front.has.certificate) break;
        title('CERTIFICATE');
        const box = section('jsg-anc-certificate-page');
        const f = rich('Certificate sentence', () => front.certificate ?? [], (v) => { front.certificate = v; });
        f.setAttribute('data-testid', 'jsg-anc-certificate'); box.append(f);
        box.append(make('p', 'wp-hint', '{docNo} the document number, {total} the pages printed, {frontLast} the last ancillary page number, {mainLast} the last main page number.'));
        return;
      }
      case 'associated': {
        if (!front.has.associated) break;
        title('ASSOCIATED HANDBOOKS');
        surface.page.append(words('Sentence above the table', () => front.associatedIntro, (v) => { front.associatedIntro = v; }));
        table(front.associated, [{ key: 'title', label: 'Document title' }, { key: 'docNo', label: 'Document No.' }, { key: 'remark', label: 'Remark' }], () => ({ title: '', docNo: '', remark: '' }), 'handbook', () => has('associated'));
        return;
      }
      case 'amendments': {
        title('AMENDMENTS');
        count('Rows printed', front.amendmentsMinRows, 60, (n) => { front.amendmentsMinRows = n; has('amendments'); });
        const cols: Col[] = o.ispl ? [{ key: 'no', label: 'Amendment No.' }, { key: 'authority', label: 'Authority' }, { key: 'date', label: 'Date of Amendment' }, { key: 'by', label: 'By Whom Amended' }]
          : [{ key: 'no', label: 'S. No.' }, { key: 'page', label: 'Page No.' }, { key: 'para', label: 'Para ref.' }, { key: 'required', label: 'Amendment required' }, { key: 'authority', label: 'Authority with Ref. No. & date' }];
        table(front.amendments, cols, () => ({ no: '', page: '', para: '', required: '', authority: '', date: '', by: '' }), 'amendment', () => has('amendments'));
        return;
      }
      case 'warning': title('WARNING'); lines(front.warning, 'warning', () => has('warning')); return;
      case 'firstAid': title('FIRST AID IN CASE OF ELECTRICAL SHOCK'); lines(front.firstAid, 'step', () => has('firstAid'), 'The stencil’s two steps are printed.'); return;
      case 'demolition': title('DEMOLITION OF EQUIPMENT TO PREVENT ENEMY USE'); paragraphs(front.demolition, 'paragraph', () => has('demolition'), { empty: 'The standard text is printed: the demolition sentence and the METHOD OF DESTRUCTION heading. Centre a paragraph to make it a sub-heading.' }); return;
      case 'supplied': {
        title('LIST OF EQUIPMENT ALREADY SUPPLIED');
        const supplied = () => { if (!front.supplied) front.supplied = { equipment: '', rows: [] }; return front.supplied; };
        surface.page.append(words('Name of the equipment', () => front.supplied?.equipment ?? '', (v) => { supplied().equipment = v; has('supplied'); }, { cls: 'wp-center' }));
        table(supplied().rows, [{ key: 'no', label: 'S. No.' }, { key: 'dcan', label: 'DCAN No. / NSN' }, { key: 'name', label: 'Name of Item' }, { key: 'order', label: 'Supply Order Details' }], () => ({ no: '', dcan: '', name: '', order: '' }), 'row', () => has('supplied'));
        return;
      }
      case 'abbreviations': {
        title('ABBREVIATIONS');
        if (!o.ispl) count('Numbered rows printed', front.abbreviationsMinRows, 200, (n) => { front.abbreviationsMinRows = n; has('abbreviations'); });
        table(front.abbreviations, [{ key: 'short', label: 'Abbreviation' }, { key: 'long', label: 'For' }], () => ({ short: '', long: '' }), 'abbreviation', () => has('abbreviations'));
        return;
      }
      case 'preface': {
        if (!front.has.preface) break;
        title('PREFACE');
        if (o.ispl) {
          const box = paragraphs(front.preface, 'paragraph', () => has('preface'), { numbered: true, testid: 'jsg-anc-preface', label: (i) => `Preface paragraph ${i + 1}` });
          if (!o.readOnly) box.append(pageButton('Add (a) list', 'Add (a) list', () => structural(() => { front.preface.push({ k: 'list', type: 'alpha', indent: 3, items: [{ parts: [{ k: 'text', inline: text('') }] }] }); })));
        } else paragraphs(front.preface, 'paragraph', () => has('preface'), { numbered: true });
        return;
      }
      case 'dos': if (!front.has.dos) break; title('DO’S'); lines(front.dos, 'line', () => has('dos')); return;
      case 'donts': if (!front.has.donts) break; title('DON’TS'); lines(front.donts, 'line', () => has('donts')); return;
      case 'important': if (!front.has.important) break; title('IMPORTANT POINTS'); lines(front.important, 'point', () => has('important')); return;
      case 'photos': {
        if (!front.has.photos) break;
        title('SYSTEM PHOTOS');
        const box = section('jsg-anc-photos');
        front.photos.forEach((g, i) => {
          const fig = make('div', 'wp-picture');
          const img = make('img'); img.src = o.imageUrl(g.src); img.alt = g.src; fig.append(img);
          fig.append(words(`Caption ${i + 1}`, () => g.label ?? '', (v) => { g.label = v; }, { actions: listActions(front.photos, i, () => ({ src: g.src, label: '' }), () => has('photos')), cls: 'wp-center', ph: 'Caption printed under the picture' }));
          box.append(fig);
        });
        if (!front.photos.length) box.append(make('p', 'wp-hint', 'No pictures yet: the page prints "SYSTEM PHOTOS" only.'));
        if (!o.readOnly && o.symbols) {
          const file = make('input'); file.type = 'file'; file.accept = 'image/png,image/jpeg,image/gif,image/svg+xml'; file.setAttribute('aria-label', 'Upload a picture');
          file.addEventListener('change', () => { const f = file.files?.[0]; if (f) void o.symbols!.uploadGraphic(f).then((g) => structural(() => { front.photos.push({ src: g.src, label: '' }); has('photos'); }), (e: unknown) => box.append(make('p', 'wp-hint', e instanceof Error ? e.message : String(e)))); });
          const pick = make('select', 'wp-pick'); pick.setAttribute('aria-label', 'Add a project picture');
          const first = make('option', '', 'Add a picture of the project…'); first.value = ''; pick.append(first);
          void o.symbols.graphics().then((list) => { for (const g of list) { const op = make('option', '', g.name); op.value = g.src; pick.append(op); } }, () => undefined);
          pick.addEventListener('change', () => { if (pick.value) structural(() => { front.photos.push({ src: pick.value, label: '' }); has('photos'); }); });
          box.append(pick, file);
        }
        return;
      }
      default:
        surface.page.append(make('p', 'wp-hint', 'This page is made automatically from the document, so it has nothing to edit. Use the checkbox to print it or leave it out.'));
        return;
    }
    surface.page.append(make('p', 'wp-hint', 'This page is not in the handbook yet. Tick its box in the checklist to add it.'));
  };
  draw();
  return { destroy: () => surface.destroy() };
}
