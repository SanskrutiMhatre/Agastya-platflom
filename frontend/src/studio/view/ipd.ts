/**
 * The illustrated parts catalogue in the Design view: each illustration followed by its own parts table (core/ipdModel.ts pairs them). The
 * nomenclature and quantity cells are the elements themselves and are typed into; the values S1000D keeps in attributes (item, indenture, part
 * number, manufacturer) are changed in the part dialog. Buttons add, move and remove parts and figures (ui/ipdActions.ts).
 */
import { elementChildren } from '../core/xml';
import { groupsOf, partValues } from '../core/ipdModel';
import { procButton } from './procedure';
import type { Renderer } from './render';

export const isCatalog = (el: Element): boolean => el.nodeName === 'illustratedPartsCatalog';

/** The catalogue a node stands in: its tables are redrawn together. */
export function catalogOf(n: Node): Element | null {
  for (let c: Node | null = n; c && c.nodeType === 1; c = c.parentNode) if (isCatalog(c as Element)) return c as Element;
  return null;
}

const child = (el: Element | undefined, name: string): Element | undefined => (el ? elementChildren(el).find((c) => c.nodeName === name) : undefined);
const COLUMNS = ['Item', 'Ind.', 'Part number', 'CAGE', 'Nomenclature', 'Qty', ''];

function icon(r: Renderer, glyph: string, title: string, op: string): HTMLElement {
  const b = procButton(r, glyph, op, {}, 'x-proc-icon');
  b.title = title;
  b.setAttribute('aria-label', title);
  return b;
}

function field(r: Renderer, el: Element): HTMLElement {
  const d = r.renderNode(el) as HTMLElement;
  d.classList.add('x-proc-field');
  return d;
}

function partRow(r: Renderer, isn: Element, first: boolean): HTMLElement {
  const v = partValues(isn);
  const tr = r.baseEl('tr', isn, 'block');
  tr.classList.add('x-proc-row', 'x-ipd-row');
  const value = (text: string, label: string): HTMLElement => {
    const td = r.gen('td', 'x-ipd-value');
    const b = procButton(r, text || '—', 'ipd-edit', {}, 'x-ipd-edit');
    b.title = `${label}: edit the part`;
    td.appendChild(b);
    return td;
  };
  const row = isn.parentNode as Element;
  const indent = Number(v.indenture) || 1;
  const name = document.createElement('td');
  const descr = child(child(child(isn, 'partSegment'), 'itemIdentData'), 'descrForPart');
  name.appendChild(descr ? field(r, descr) : procButton(r, '+ Nomenclature', 'ipd-descr', {}, 'x-proc-missing'));
  // whatever else the part (or, on its first line, the catalogue row) holds stays visible and editable here
  const other = [
    ...elementChildren(isn).filter((c) => !['quantityPerNextHigherAssy', 'partRef', 'partSegment'].includes(c.nodeName)),
    ...(first ? elementChildren(row).filter((c) => c.nodeName !== 'itemSeqNumber') : []),
  ];
  for (const c of other) { const d = r.renderNode(c); if (d) name.appendChild(d); }
  const qty = document.createElement('td');
  const quantity = child(isn, 'quantityPerNextHigherAssy');
  qty.appendChild(quantity ? field(r, quantity) : procButton(r, '+ Qty', 'ipd-edit', {}, 'x-proc-missing'));
  const tools = r.gen('td', 'x-proc-row-tools');
  tools.append(icon(r, '✎', 'Edit the part', 'ipd-edit'), icon(r, '↑', 'Move part up', 'ipd-up'), icon(r, '↓', 'Move part down', 'ipd-down'), icon(r, '✕', 'Remove part', 'ipd-remove'));
  tr.append(value(first ? v.item : `${v.item} ${v.variant}`, 'Item'), value(`${'.'.repeat(indent - 1)}${v.indenture}`, 'Indenture'), value(v.partNumber, 'Part number'), value(v.manufacturer, 'CAGE'), name, qty, tools);
  return tr;
}

function table(r: Renderer, rows: Element[], caption: string, figure: number): HTMLElement {
  const box = document.createElement('div');
  box.className = 'x-ipd-parts';
  box.dataset.figure = String(figure);
  const t = document.createElement('table');
  t.className = 'x-proc-table';
  t.setAttribute('aria-label', caption);
  t.appendChild(r.gen('caption', 'x-ipd-caption', caption));
  const head = r.gen('thead', 'x-proc-head');
  const tr = document.createElement('tr');
  for (const c of COLUMNS) { const th = document.createElement('th'); th.textContent = c; if (!c) th.className = 'x-proc-tools-col'; tr.appendChild(th); }
  head.appendChild(tr);
  t.appendChild(head);
  const body = document.createElement('tbody');
  for (const row of rows) elementChildren(row).filter((c) => c.nodeName === 'itemSeqNumber').forEach((isn, i) => body.appendChild(partRow(r, isn, i === 0)));
  if (!rows.length) {
    const empty = r.gen('tr', 'x-proc-empty-row');
    const td = document.createElement('td');
    td.colSpan = COLUMNS.length;
    td.textContent = 'No parts yet';
    empty.appendChild(td);
    body.appendChild(empty);
  }
  t.appendChild(body);
  box.appendChild(t);
  box.appendChild(procButton(r, '+ Add part', 'ipd-add', { figure: String(figure) }));
  return box;
}

export function renderCatalog(r: Renderer, el: Element): HTMLElement {
  const d = r.baseEl('div', el, 'block');
  d.classList.add('x-ipd');
  const g = groupsOf(el);
  for (const c of elementChildren(el)) {
    if (c.nodeName === 'figure' || c.nodeName === 'catalogSeqNumber') continue;
    const other = r.renderNode(c);
    if (other) d.appendChild(other);
  }
  g.figures.forEach((f, i) => {
    const block = document.createElement('div');
    block.className = 'x-ipd-figure';
    const tools = r.gen('div', 'x-ipd-figure-tools');
    tools.append(icon(r, '↑', 'Move figure and its parts up', 'ipd-figure-up'), icon(r, '↓', 'Move figure and its parts down', 'ipd-figure-down'), icon(r, '✕', 'Remove figure and its parts', 'ipd-figure-remove'));
    const figure = r.renderNode(f.figure) as HTMLElement;
    figure.appendChild(tools);
    block.appendChild(figure);
    block.appendChild(table(r, f.rows, `Parts of Figure ${r.labels.numbers.get(f.figure) ?? i + 1}`, i));
    d.appendChild(block);
  });
  if (g.others.length || !g.figures.length) d.appendChild(table(r, g.others, g.figures.length ? 'Parts not tied to a figure' : 'Parts', -1));
  const bar = r.gen('div', 'x-proc-bar');
  bar.appendChild(procButton(r, '+ Add illustration with parts table', 'ipd-figure-add'));
  d.appendChild(bar);
  return d;
}
