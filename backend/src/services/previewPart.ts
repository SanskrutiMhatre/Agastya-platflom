// =============================================================================
// The Quick preview of ONE data module of a one-file document (JSS, JSG): the part the author is working in (owner request of 2026-12-03).
//
// A module is what services/xengine/outline.ts calls one: a JSS top-level section, a JSG section, appendix or plate (or a whole chapter when the
// author is in its introduction). The document is rendered AS A WHOLE by the same stylesheets, so every number ("5.6", "Table 5-1") is the one the
// publication prints; then the XSL-FO is cut down to the pages of that part. To find it, the generated input (never the author's file) is marked: the
// part, and whatever follows it, carry ids the stylesheets put into the FO.
//
// Page numbers inside the preview start afresh: they are not the publication's.
// =============================================================================

import fs from 'fs';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { bad } from './http';

export type PartKind = 'chapter' | 'section' | 'appendix' | 'plate';
/** Positions are counted from 0 in document order: the chapter, and the section inside it; or the appendix; or the plate. */
export interface PreviewPart { kind: PartKind; chapter?: number; index?: number }
/** The ids that stand at the first element of the part and at the first element after it (absent: the part runs to the end). */
export interface Marks { start: string; end?: string }

const KINDS: PartKind[] = ['chapter', 'section', 'appendix', 'plate'];
const pos = (v: unknown): number | undefined => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < 100_000 ? (v as number) : undefined);

/** The `part` of a preview request; undefined when none is asked for (the whole document). */
export function readPreviewPart(raw: unknown): PreviewPart | undefined {
  if (raw === undefined || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  const kind = KINDS.find((k) => k === r.kind);
  const chapter = pos(r.chapter); const index = pos(r.index);
  const complete = kind === 'chapter' ? chapter !== undefined : kind === 'section' ? chapter !== undefined && index !== undefined : index !== undefined;
  if (!kind || !complete) throw bad('The part to preview is { kind: "chapter" | "section" | "appendix" | "plate", chapter?, index? }.', 'BAD_PREVIEW_PART');
  return { kind, ...(chapter !== undefined ? { chapter } : {}), ...(index !== undefined ? { index } : {}) };
}

const missing = () => bad('That part is not in the saved document. Save, click in the part again and run the Quick preview.', 'NO_SUCH_PART');

const parse = (xml: string): Document => {
  let fatal = '';
  const dom = new DOMParser({ onError: (level: string, m: string) => { if (level === 'fatalError' && !fatal) fatal = m; } }).parseFromString(xml, 'text/xml') as unknown as Document;
  if (fatal || !dom.documentElement) throw new Error(fatal || 'The document is not well-formed XML.');
  return dom;
};
const text = (d: Document): string => new XMLSerializer().serializeToString(d as never);
const kids = (e: Element | undefined, name: string): Element[] => (e ? (Array.from(e.childNodes).filter((c) => c.nodeType === 1 && (c as Element).tagName === name) as Element[]) : []);

/** A composed JSS book: sections are marked by their own id (one is given where there is none); chapters print theirs as "chapter-<number>". */
export function markJssBook(xml: string, part: PreviewPart): { xml: string; marks: Marks } {
  const dom = parse(xml);
  const chapters = kids(kids(dom.documentElement, 'body')[0], 'chapter');
  const chapter = chapters[part.chapter ?? -1];
  if (!chapter || (part.kind !== 'chapter' && part.kind !== 'section')) throw missing();
  const chapterId = (c: Element): string => `chapter-${c.getAttribute('number')}`;
  const after = chapters[(part.chapter as number) + 1];
  if (part.kind === 'chapter') return { xml, marks: { start: chapterId(chapter), ...(after ? { end: chapterId(after) } : {}) } };
  const sections = kids(chapter, 'section');
  const section = sections[part.index as number];
  if (!section) throw missing();
  const idOf = (s: Element, fresh: string): string => { if (!s.getAttribute('id')) s.setAttribute('id', fresh); return s.getAttribute('id') as string; };
  const next = sections[(part.index as number) + 1];
  const start = idOf(section, 'qp-start');
  const end = next ? idOf(next, 'qp-end') : after ? chapterId(after) : undefined;
  return { xml: text(dom), marks: { start, ...(end ? { end } : {}) } };
}

/** A JSG document: the stylesheets print the id `qp` where an element carries it (jsg-common.xsl "node-id"). */
export function markJsgDoc(xml: string, part: PreviewPart): { xml: string; marks: Marks } {
  const dom = parse(xml);
  const root = dom.documentElement;
  const chapters = kids(root, 'chapter');
  const appendicesBox = kids(root, 'appendices')[0];
  const appendices = kids(appendicesBox, 'appendix');
  const plates = kids(kids(root, 'plates')[0], 'plate');
  let start: Element | undefined; let end: Element | undefined;
  const appendixHeading = appendices.length ? appendicesBox : undefined;
  if (part.kind === 'chapter') {
    start = chapters[part.chapter as number]; end = chapters[(part.chapter as number) + 1] ?? appendixHeading;
  } else if (part.kind === 'section') {
    const sections = kids(chapters[part.chapter as number], 'section');
    start = sections[part.index as number]; end = sections[(part.index as number) + 1] ?? chapters[(part.chapter as number) + 1] ?? appendixHeading;
  } else if (part.kind === 'appendix') {
    start = appendices[part.index as number]; end = appendices[(part.index as number) + 1];
  } else {
    start = plates[part.index as number]; end = plates[(part.index as number) + 1] ?? appendixHeading;
  }
  if (!start) throw missing();
  start.setAttribute('qp', 'qp-start');
  end?.setAttribute('qp', 'qp-end');
  return { xml: text(dom), marks: { start: 'qp-start', ...(end ? { end: 'qp-end' } : {}) } };
}

// ---------------------------------------------------------------- cutting the FO

const FO_NS = 'http://www.w3.org/1999/XSL/Format';
const elements = (n: Node): Element[] => Array.from(n.childNodes).filter((c) => c.nodeType === 1) as Element[];
const isFo = (e: Element, name: string): boolean => e.namespaceURI === FO_NS && e.localName === name;

/** Keep, in the FO's flows, only what stands from the start mark up to (not including) the end mark, in document order. */
export function cutFo(foText: string, marks: Marks): string {
  const dom = parse(foText);
  const root = dom.documentElement;
  const byId = new Map<string, Element>();
  for (const e of Array.from(root.getElementsByTagName('*')) as unknown as Element[]) { const id = e.getAttribute('id'); if (id && !byId.has(id)) byId.set(id, e); }
  const start = byId.get(marks.start); const end = marks.end ? byId.get(marks.end) : undefined;
  if (!start || (marks.end && !end)) throw new Error('The Quick preview could not find that part in the layout.');
  const holds = new Set<Node>(); for (let n: Node | null = start; n; n = n.parentNode) holds.add(n);
  const holdsEnd = new Set<Node>(); for (let n: Node | null = end ?? null; n; n = n.parentNode) holdsEnd.add(n);
  let inside = false; let done = false;
  /** true when the element stays */
  const walk = (e: Element): boolean => {
    if (e === end) { done = true; return false; }
    if (e === start) inside = true;
    if (e === start || (inside && !done && !holdsEnd.has(e))) {                    // wholly inside: nothing to cut
      return true;
    }
    if (done || (!holds.has(e) && !holdsEnd.has(e) && !inside)) return false;      // wholly outside
    // the columns and header of a table, and the label of a list item, are the shape of what is kept, not text of their own: they stay while
    // anything else of the box does, and go with it (a list item with a label and no body is not allowed in FO)
    const shape = (c: Element): boolean => isFo(c, 'table-column') || isFo(c, 'table-header') || isFo(c, 'list-item-label');
    for (const c of elements(e)) if (!shape(c) && !walk(c)) e.removeChild(c);
    return elements(e).some((c) => !shape(c));
  };
  for (const seq of elements(root)) {
    if (isFo(seq, 'bookmark-tree')) { root.removeChild(seq); continue; }
    if (!isFo(seq, 'page-sequence')) continue;
    const flow = elements(seq).find((c) => isFo(c, 'flow'));
    let kept = false;
    if (flow) for (const c of elements(flow)) { if (walk(c)) kept = true; else flow.removeChild(c); }
    if (!kept) { root.removeChild(seq); continue; }
    seq.setAttribute('force-page-count', 'no-force');                              // no blank page to make up an even count
  }
  // the part opens the preview: no break before it (an appendix of a parts list starts on an odd page, which would leave a blank first)
  for (let n: Node | null = start; n && n.nodeType === 1 && !isFo(n as Element, 'flow'); n = n.parentNode) (n as Element).removeAttribute('break-before');
  return text(dom);
}

export function cutFoFile(foAbs: string, marks: Marks): void {
  fs.writeFileSync(foAbs, cutFo(fs.readFileSync(foAbs, 'utf8'), marks), 'utf8');
}
