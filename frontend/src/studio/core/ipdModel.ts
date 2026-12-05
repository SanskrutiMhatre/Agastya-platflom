/**
 * The illustrated parts catalogue as illustrations with their parts tables (owner's request of 2026-12-04). S1000D keeps the figures first and
 * the rows (catalogSeqNumber) after them; a row belongs to the figure its @figureNumber counts to. The editor, the quick PDF here and the
 * publishing stylesheet (backend/vendor/pipeline/s1000dtofo/ipd.xsl) pair them by the same rule. Pure DOM work.
 */
import { createEl, elementChildren } from './xml';

const kids = (el: Element, name: string): Element[] => elementChildren(el).filter((c) => c.nodeName === name);
const kid = (el: Element | undefined, name: string): Element | undefined => (el ? kids(el, name)[0] : undefined);

export interface FigureGroup { figure: Element; rows: Element[] }
export interface CatalogGroups { figures: FigureGroup[]; others: Element[] }

/** One figure: every row is its own. Several: a row goes to the figure its figure number counts to (the first is 1); the rest stand apart. */
export function groupsOf(catalog: Element): CatalogGroups {
  const figures = kids(catalog, 'figure').map((figure): FigureGroup => ({ figure, rows: [] }));
  const others: Element[] = [];
  for (const row of kids(catalog, 'catalogSeqNumber')) {
    const n = Number(row.getAttribute('figureNumber') ?? NaN);
    const group = figures.length === 1 ? figures[0] : Number.isInteger(n) ? figures[n - 1] : undefined;
    if (group) group.rows.push(row); else others.push(row);
  }
  return { figures, others };
}

export interface PartValues { item: string; indenture: string; variant: string; partNumber: string; manufacturer: string; name: string; quantity: string }

export function partValues(isn: Element): PartValues {
  const row = isn.parentNode as Element;
  const ref = kid(isn, 'partRef');
  const descr = kid(kid(kid(isn, 'partSegment'), 'itemIdentData'), 'descrForPart');
  return {
    item: row.getAttribute('item') ?? '', indenture: row.getAttribute('indenture') ?? '', variant: isn.getAttribute('itemSeqNumberValue') ?? '',
    partNumber: ref?.getAttribute('partNumberValue') ?? '', manufacturer: ref?.getAttribute('manufacturerCodeValue') ?? '',
    name: descr?.textContent ?? '', quantity: kid(isn, 'quantityPerNextHigherAssy')?.textContent ?? '',
  };
}

export const PART_RULES: Array<[keyof PartValues, RegExp, string]> = [
  ['item', /^[A-Z0-9]{3}$/, 'Item: 3 letters or digits (for example 001).'],
  ['indenture', /^[1-9]$/, 'Indenture: a digit from 1 to 9.'],
  ['variant', /^[A-Z0-9]{3}$/, 'Item sequence number: 3 letters or digits (for example 00A).'],
  ['partNumber', /^\S.{0,31}$/, 'Part number: 1 to 32 characters.'],
  ['manufacturer', /^[A-Z0-9]{5}$/, 'Manufacturer (CAGE) code: 5 letters or digits.'],
  ['quantity', /^.{1,8}$/, 'Quantity: 1 to 8 characters (a number, AR, REF ...).'],
];
export const partProblems = (v: PartValues): string[] => PART_RULES.filter(([k, re]) => !re.test(v[k])).map(([, , why]) => why);

/** The description element of a part, made (with the segments around it) when it is not there yet. */
export function descriptionOf(isn: Element): Element {
  const doc = isn.ownerDocument!;
  let segment = kid(isn, 'partSegment');
  if (!segment) {
    segment = createEl(doc, 'partSegment');
    const ref = kid(isn, 'partRef');
    isn.insertBefore(segment, ref ? ref.nextSibling : null);
  }
  let data = kid(segment, 'itemIdentData');
  if (!data) data = segment.insertBefore(createEl(doc, 'itemIdentData'), segment.firstChild) as Element;
  return kid(data, 'descrForPart') ?? (data.insertBefore(createEl(doc, 'descrForPart'), data.firstChild) as Element);
}

export function setPart(isn: Element, v: PartValues): void {
  const doc = isn.ownerDocument!;
  const row = isn.parentNode as Element;
  row.setAttribute('item', v.item);
  row.setAttribute('indenture', v.indenture);
  isn.setAttribute('itemSeqNumberValue', v.variant);
  let quantity = kid(isn, 'quantityPerNextHigherAssy');
  if (!quantity) quantity = isn.insertBefore(createEl(doc, 'quantityPerNextHigherAssy'), kid(isn, 'partRef') ?? isn.firstChild) as Element;
  if (quantity.textContent !== v.quantity) quantity.textContent = v.quantity;
  let ref = kid(isn, 'partRef');
  if (!ref) ref = isn.insertBefore(createEl(doc, 'partRef'), quantity.nextSibling) as Element;
  ref.setAttribute('manufacturerCodeValue', v.manufacturer);
  ref.setAttribute('partNumberValue', v.partNumber);
  if (v.name || kid(isn, 'partSegment')) { const d = descriptionOf(isn); if (d.textContent !== v.name) d.textContent = v.name; }
}

const pad = (n: number, width: number): string => String(n).padStart(width, '0');

/** The figure number rows of the figure at `index` (0-based) carry. */
const numberFor = (index: number): string => pad(index + 1, 2);

/** Make every row say which figure it belongs to as the figures stand now (done before figures are added, moved or removed). */
export function numberRows(catalog: Element): CatalogGroups {
  const g = groupsOf(catalog);
  g.figures.forEach((f, i) => { for (const row of f.rows) if (Number(row.getAttribute('figureNumber')) !== i + 1) row.setAttribute('figureNumber', numberFor(i)); });
  return g;
}

/** A new part at the end of a figure's table (`index` -1: a part that belongs to no figure). Returns its item sequence number element. */
export function addPart(catalog: Element, index: number, manufacturer: string): Element {
  const doc = catalog.ownerDocument!;
  const g = numberRows(catalog);
  const rows = index < 0 ? g.others : g.figures[index]?.rows ?? [];
  const next = Math.max(0, ...rows.map((r) => parseInt(r.getAttribute('item') ?? '', 10) || 0)) + 1;
  const row = createEl(doc, 'catalogSeqNumber');
  // figure number 00 names no figure: where a part without one is kept
  row.setAttribute('figureNumber', index < 0 ? '00' : numberFor(index));
  row.setAttribute('item', pad(Math.min(next, 999), 3));
  row.setAttribute('indenture', '1');
  const isn = createEl(doc, 'itemSeqNumber');
  isn.setAttribute('itemSeqNumberValue', '00A');
  row.appendChild(isn);
  const after = rows[rows.length - 1] ?? kids(catalog, 'catalogSeqNumber').at(-1);
  catalog.insertBefore(row, after ? after.nextSibling : null);
  setPart(isn, { item: row.getAttribute('item')!, indenture: '1', variant: '00A', partNumber: 'TBD', manufacturer: manufacturer || '00000', name: '', quantity: '1' });
  descriptionOf(isn);
  return isn;
}

/** Remove one part; a catalogue row left without parts goes with it. */
export function removePart(isn: Element): void {
  const row = isn.parentNode as Element;
  row.removeChild(isn);
  if (!kids(row, 'itemSeqNumber').length) row.parentNode!.removeChild(row);
}

/** Move a part one place within its table. Alternatives of one catalogue row move among themselves first. */
export function movePart(isn: Element, dir: -1 | 1): boolean {
  const row = isn.parentNode as Element;
  const alternatives = kids(row, 'itemSeqNumber');
  const other = alternatives[alternatives.indexOf(isn) + dir];
  if (other) { row.insertBefore(isn, dir < 0 ? other : other.nextSibling); return true; }
  const catalog = row.parentNode as Element;
  const g = groupsOf(catalog);
  const table = g.figures.find((f) => f.rows.includes(row))?.rows ?? g.others;
  const swap = table[table.indexOf(row) + dir];
  if (!swap) return false;
  catalog.insertBefore(row, dir < 0 ? swap : swap.nextSibling);
  return true;
}

/** Move a figure, its table with it. */
export function moveFigure(figure: Element, dir: -1 | 1): boolean {
  const catalog = figure.parentNode as Element;
  const g = numberRows(catalog);
  const at = g.figures.findIndex((f) => f.figure === figure);
  const other = g.figures[at + dir];
  if (!other) return false;
  catalog.insertBefore(figure, dir < 0 ? other.figure : other.figure.nextSibling);
  [g.figures[at], g.figures[at + dir]] = [g.figures[at + dir], g.figures[at]];
  g.figures.forEach((f, i) => { for (const row of f.rows) row.setAttribute('figureNumber', numberFor(i)); });
  return true;
}

/** Remove a figure together with its table; the figures after it keep their own rows. */
export function removeFigure(figure: Element): number {
  const catalog = figure.parentNode as Element;
  const g = numberRows(catalog);
  const own = g.figures.find((f) => f.figure === figure)!;
  for (const row of own.rows) catalog.removeChild(row);
  catalog.removeChild(figure);
  g.figures.filter((f) => f !== own).forEach((f, i) => { for (const row of f.rows) row.setAttribute('figureNumber', numberFor(i)); });
  return own.rows.length;
}
