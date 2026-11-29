// =============================================================================
// PDF review: from a place in a generated PDF back to the source it was built from (P3-4 "link back to the source module").
//
// The builds do not carry the source of every line in the PDF (FOP writes bookmarks but no per-block ids a reader can map back), so the
// link is found by the text the comment was made on: the quote is searched in the project's sources, folded and without white space like
// the anchors (shared/pdfAnchor.ts), whole first and then by its longest pieces between generated numbering ("1.2", "Fig 3"):
//   S1000D  the data module of the PAGE: every page of a data module prints its code (DMC) in the footer, so the codes in the FOOTER of
//           the comment's page name the candidates (not the codes in the body: a contents page or a cross-reference lists other modules); the quote picks among them, and a page with one code is that module even with no quote (an area,
//           a generated line). Only with no code on the page is the whole project searched by the quote (the old way, which took the
//           FIRST module holding common words, e.g. a heading every module repeats: "Open in editor" then always opened that one).
//           -> the editor opens that module (?file=<DMC file>)
//   JSS     the chapter introduction or top-level section (the outline's module) -> the editor scrolls there (?goto=<module key>)
//   JSG     the section, appendix or plate                                            (?goto=<module key>)
// Found nowhere (a generated page: cover, contents, a list) -> no link; the review still works.
// =============================================================================

import { DOMParser } from '@xmldom/xmldom';
import { listDms } from '../csdbIndex';
import { readDm } from '../csdb';
import { foldCompact, type PageIndex } from '../../shared/pdfAnchor';
import { outlineOfJsg, outlineOfJss } from '../xengine/outline';
import { readSource as readJss } from '../jss/service';
import { readSource as readJsg } from '../jsg/service';
import { projectFormat } from './files';

/** `by`: how it was found ('page' = the data module code printed on the page; 'text' = the words only). A stored link without `by` was
 *  made before the page was looked at and is traced again (pdfReview/index.ts). */
export interface SourceRef { kind: 'dm' | 'module'; file?: string; key?: string; title: string; by?: 'page' | 'text' }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** The words of an XML text, tags removed and entities decoded (enough for a search; not a parser). */
export function xmlWords(xml: string): string {
  return xml.replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[\s\S]*?(\[[\s\S]*?\])?>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e] ?? m));
}

/** The search keys of a quote: the whole quote, then its pieces between numbers, longest first (at least 12 characters each). */
export function probesOf(quote: string): string[] {
  const whole = foldCompact(quote);
  const pieces = quote.split(/(?:\b\d+(?:\.\d+)*[.)]?|\bfig(?:ure)?\.?|\btable\b|\bpage\b)/i).map(foldCompact).filter((p) => p.length >= 12).sort((a, b) => b.length - a.length);
  return [...new Set([whole.length >= 6 ? whole : '', ...pieces].filter(Boolean))].slice(0, 6);
}

const dmText = new Map<string, { modified: string; text: string }>();
function compactDm(projectId: string, file: string, modified: string): string {
  const k = `${projectId}/${file}`; const hit = dmText.get(k);
  if (hit && hit.modified === modified) return hit.text;
  let text = '';
  try { text = foldCompact(xmlWords(readDm(projectId, file).xml)); } catch { text = ''; }
  if (dmText.size > 5000) dmText.clear();
  dmText.set(k, { modified, text });
  return text;
}

const kids = (e: Element): Element[] => { const o: Element[] = []; for (let n = e.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) o.push(n as Element); return o; };
/** Text of an element and the titles in its attributes (JSG keeps titles in attributes), without the children `skip` names. */
function textOf(e: Element, skip?: (c: Element) => boolean): string {
  let s = e.getAttribute?.('title') ? ` ${e.getAttribute('title')} ` : '';
  for (let n = e.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 3 || n.nodeType === 4) s += n.nodeValue ?? '';
    else if (n.nodeType === 1 && !(skip && skip(n as Element))) s += ` ${textOf(n as Element)} `;
  }
  return s;
}

/** The module elements of a JSS / JSG document in the outline's order (outline.ts), each with its folded text. */
function moduleTexts(format: 'jss' | 'jsg', xml: string): Array<{ key: string; title: string; text: string }> {
  const outline = format === 'jsg' ? outlineOfJsg(xml) : outlineOfJss(xml);
  const root = new DOMParser({ onError: () => undefined }).parseFromString(xml, 'text/xml').documentElement as unknown as Element;
  const els: Array<{ el: Element; skip?: (c: Element) => boolean }> = [];
  if (format === 'jss') {
    const body = kids(root).find((c) => c.tagName === 'body');
    for (const ch of body ? kids(body).filter((c) => c.tagName === 'chapter') : []) {
      if (kids(ch).some((c) => c.tagName !== 'title' && c.tagName !== 'section')) els.push({ el: ch, skip: (c) => c.tagName === 'section' });
      for (const s of kids(ch).filter((c) => c.tagName === 'section')) els.push({ el: s });
    }
  } else {
    for (const ch of kids(root).filter((c) => c.tagName === 'chapter')) for (const s of kids(ch).filter((c) => c.tagName === 'section')) els.push({ el: s });
    const apps = kids(root).find((c) => c.tagName === 'appendices'); for (const a of apps ? kids(apps).filter((c) => c.tagName === 'appendix') : []) els.push({ el: a });
    const plates = kids(root).find((c) => c.tagName === 'plates'); for (const p of plates ? kids(plates).filter((c) => c.tagName === 'plate') : []) els.push({ el: p });
  }
  if (els.length !== outline.modules.length) return [];       // the outline and this walk disagree: no link rather than a wrong one
  return outline.modules.map((m, i) => ({ key: m.key, title: m.title, text: foldCompact(textOf(els[i].el, els[i].skip)) }));
}

/** How far above the lowest line of a page the footer reaches (PDF points): the footer block of the layouts is two to four short lines. */
export const FOOTER_BAND = 50;

/** The text of a page's footer: the lines within FOOTER_BAND of its lowest line (PDF y grows upwards). */
export function footerText(ix: PageIndex | null | undefined): string | null {
  const runs = ix?.runs.filter((r) => r.str.trim()) ?? [];
  if (!runs.length) return null;
  const low = Math.min(...runs.map((r) => r.y));
  return runs.filter((r) => r.y <= low + FOOTER_BAND).sort((a, b) => b.y - a.y || a.x - b.x).map((r) => r.str).join(' ');
}

/** The data modules whose code is printed in a footer (its text). */
export function dmsOnPage<T extends { dmc: string }>(dms: T[], footer: string | null | undefined): T[] {
  const page = footer ? foldCompact(footer) : '';
  if (!page) return [];
  return dms.filter((d) => { const c = d.dmc ? foldCompact(d.dmc) : ''; return c.length >= 8 && page.includes(c); });
}

/** Where the words `quote` (on a page whose footer reads `footer`, when known: footerText) come from in the project's sources, or null. */
export function traceSource(projectId: string, quote: string | null | undefined, footer?: string | null): SourceRef | null {
  const probes = quote && quote.trim() ? probesOf(quote) : [];
  const fmt = projectFormat(projectId);
  try {
    if (fmt === 's1000d') {
      const dms = listDms(projectId);
      const ref = (d: (typeof dms)[number], by: 'page' | 'text'): SourceRef => ({ kind: 'dm', file: d.file, title: d.title || [d.techName, d.infoName].filter(Boolean).join(' - ') || d.file, by });
      const onPage = dmsOnPage(dms, footer);
      for (const p of probes) for (const d of onPage) if (compactDm(projectId, d.file, d.modified).includes(p)) return ref(d, 'page');
      if (onPage.length === 1) return ref(onPage[0], 'page');      // the footer's module: the words are generated, or changed since
      for (const p of probes) for (const d of dms) if (compactDm(projectId, d.file, d.modified).includes(p)) return ref(d, 'text');
      return null;
    }
    if (!probes.length) return null;
    const xml = (fmt === 'jsg' ? readJsg(projectId) : readJss(projectId)).xml;
    const mods = moduleTexts(fmt, xml);
    for (const p of probes) { const m = mods.find((x) => x.text.includes(p)); if (m) return { kind: 'module', key: m.key, title: m.title }; }
  } catch { /* a project without a readable source: no link */ }
  return null;
}
