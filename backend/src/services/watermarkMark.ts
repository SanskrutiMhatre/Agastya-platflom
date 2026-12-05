// =============================================================================
// Which watermark a PDF carries (owner's request of 2026-12-04), for all three formats.
//
//   auto          follows the release: an unreleased document is stamped NOT RELEASED, a released one carries the project's own text if it
//                 is switched on, and nothing otherwise (the behaviour before this choice existed, and the default)
//   not-released  NOT RELEASED, whatever the release state
//   draft         DRAFT, whatever the release state
//   none          no watermark, whatever the release state
//
// The choice is the project's setting (project.json `watermark.mark`), which one build may override. Every choice a build makes is recorded in
// its build state and in the audit trail. The mark is put on every page layout of the XSL-FO, covers and blank pages included.
// =============================================================================

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { vendor } from '../config';
import { bad } from './http';

const watermarkEngine = vendor('engine/watermark');

export const PDF_MARKS = ['auto', 'not-released', 'draft', 'none'] as const;
export type PdfMark = (typeof PDF_MARKS)[number];

export const isPdfMark = (v: unknown): v is PdfMark => (PDF_MARKS as readonly string[]).includes(v as string);

/** The mark a request asks for: undefined when it asks for none in particular (the project's setting then applies); anything unknown is refused. */
export function readMark(v: unknown): PdfMark | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (!isPdfMark(v)) throw bad(`Unknown watermark "${String(v).slice(0, 40)}". Use one of: ${PDF_MARKS.join(', ')}.`, 'BAD_WATERMARK');
  return v;
}

/** The mark of one build: its own choice, else the project's setting, else automatic. */
export function markFor(project: { watermark?: { mark?: unknown } } | null | undefined, asked?: PdfMark): PdfMark {
  const own = project?.watermark?.mark;
  return asked ?? (isPdfMark(own) ? own : 'auto');
}

export interface ResolvedWatermark { enabled: boolean; text?: string; style?: string; color?: string; opacity?: number; forced?: boolean }

const STAMP = { enabled: true, style: 'diagonal', forced: true, color: '#C2410C', opacity: 0.3 } as const;

/** What the engine's watermark writer is given. */
export function resolveMarkWatermark(mark: PdfMark, settings: { enabled?: boolean; text?: string; style?: string }, released: boolean): ResolvedWatermark {
  if (mark === 'none') return { enabled: false };
  if (mark === 'draft') return { ...STAMP, text: 'DRAFT' };
  if (mark === 'not-released') return { ...STAMP, text: 'NOT RELEASED' };
  return watermarkEngine.resolveWatermark({ settings: { enabled: !!settings.enabled, text: settings.text, style: settings.style }, released }) as ResolvedWatermark;
}

interface Picture { width: number; height: number; viewBox: string; inner: string }

/** An SVG file as a picture that can be placed inside another one, sizes in millimetres. Null when it is not an SVG sized in millimetres. */
function readPicture(abs: string): Picture | null {
  let text: string;
  try { text = fs.readFileSync(abs, 'utf8'); } catch { return null; }
  const m = /<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/.exec(text.replace(/<!--[\s\S]*?-->/g, ''));
  if (!m) return null;
  const attr = (n: string): string => new RegExp(`(?:^|\\s)${n}\\s*=\\s*"([^"]*)"`).exec(m[1])?.[1] ?? '';
  const width = /^([\d.]+)mm$/.exec(attr('width')); const height = /^([\d.]+)mm$/.exec(attr('height'));
  if (!width || !height) return null;
  return { width: Number(width[1]), height: Number(height[1]), viewBox: attr('viewBox') || `0 0 ${width[1]} ${height[1]}`, inner: m[2] };
}

/** The file an FO background address names: a file URL or a path relative to the FO, either of them percent-encoded (an install folder with a space). */
function fileOf(dir: string, address: string): string {
  if (/^file:/i.test(address)) { try { return fileURLToPath(address); } catch { return ''; } }
  let plain = address; try { plain = decodeURIComponent(address); } catch { /* a name with a bare "%": as written */ }
  return path.resolve(dir, plain);
}

const place = (p: Picture, x: number, y: number): string => `<svg x="${x}" y="${y}" width="${p.width}" height="${p.height}" viewBox="${p.viewBox}">${p.inner}</svg>`;

/**
 * A page layout can have one background picture. A layout that already has one (the "intentionally left blank" legend of a blank page) gets one
 * picture holding both, each centred as it was; a tiled watermark is laid out over the whole printable box. Null when the two cannot be combined.
 */
function combined(dir: string, name: string, own: string, uri: string, repeat: string, box: { w: number; h: number }): string | null {
  const base = readPicture(fileOf(dir, own)); const mark = readPicture(fileOf(dir, uri));
  if (!base || !mark) return null;
  const width = Math.max(base.width, repeat === 'repeat' ? box.w : mark.width);
  const height = Math.max(base.height, repeat === 'repeat' ? box.h : mark.height);
  const marks: string[] = [];
  if (repeat === 'repeat') for (let y = 0; y + mark.height <= height; y += mark.height) for (let x = 0; x + mark.width <= width; x += mark.width) marks.push(place(mark, x, y));
  else marks.push(place(mark, (width - mark.width) / 2, (height - mark.height) / 2));
  fs.writeFileSync(path.join(dir, name), `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">${marks.join('')}${place(base, (width - base.width) / 2, (height - base.height) / 2)}</svg>\n`, 'utf8');
  return name;
}

/**
 * The watermark on the FO: the region-body of every page layout gets the picture as its centred background. A layout the stylesheet already marked is
 * left as it is; one with a background picture of its own keeps it, with the watermark drawn behind it. Returns the number of layouts marked here.
 */
export function stampFo(foAbs: string, uri: string, repeat: string, box: { w: number; h: number } = { w: 170, h: 220 }): number {
  const fo = fs.readFileSync(foAbs, 'utf8');
  const dir = path.dirname(foAbs);
  const safe = uri.replace(/[&"'<>]/g, '');
  const attrs = (u: string, r: string): string => ` background-image="url('${u}')" background-repeat="${r}" background-position-horizontal="center" background-position-vertical="center"`;
  const both = new Map<string, string | null>();
  let n = 0;
  const out = fo.replace(/(<fo:simple-page-master\b[^>]*>)([\s\S]*?)(<\/fo:simple-page-master>)/g, (all, open: string, body: string, close: string) => {
    const region = /<fo:region-body\b[^>]*?\/?>/.exec(body)?.[0];
    if (!region) return all;
    const own = /\sbackground-image="url\(&apos;([^"]*?)&apos;\)"|\sbackground-image="url\('([^']*)'\)"/.exec(region);
    let next: string;
    if (!own) next = region.replace(/<fo:region-body\b/, `<fo:region-body${attrs(safe, repeat === 'repeat' ? 'repeat' : 'no-repeat')}`);
    else {
      const file = own[1] ?? own[2];
      if (file === safe) return all;
      if (!both.has(file)) both.set(file, combined(dir, `_watermark-with-${both.size + 1}.svg`, file, safe, repeat, box));
      const merged = both.get(file);
      if (!merged) return all;
      next = region.replace(own[0], () => ` background-image="url('${merged}')"`);
    }
    n++;
    return `${open}${body.replace(region, () => next)}${close}`;
  });
  if (n) fs.writeFileSync(foAbs, out, 'utf8');
  return n;
}
