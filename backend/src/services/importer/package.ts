// =============================================================================
// Loading and classifying an import package.
//
// A package is just a list of files - a folder's contents, several multipart uploads, or the entries of one
// or more zips. Classification looks at the CONTENT (the root element), not only the name, because plugin
// output is not consistent: the Vektra plugin writes `DMC-GAV-A-00-00-00-01A-040A-D.xml` with no issue or
// language suffix, and a PMC called `PMC-IETM.xml`.
// =============================================================================

import { parseDmIdent, isPlaceholderPmCode, pmCodesInBody } from './identity';
import { parsePmComplete, type CompletePm } from './pmComplete';
import { rootTag } from './xmlScan';
import { entityDecls, baseOf } from './repairs/icn';
import { isZip, readZip, ZipError } from './zipRead';
import type { DmIdent, FileKind, PackageEntry, PmModel } from './types';

const IMAGE_EXT = /\.(png|jpe?g|gif|svg|bmp|webp|tiff?)$/i;
const JUNK = /(^|\/)(__MACOSX\/|\.DS_Store$|Thumbs\.db$|desktop\.ini$|\._)/i;

export interface PkgFile {
  path: string;
  base: string;
  kind: FileKind;
  bytes: Buffer;
  /** Set when the file is text the importer cannot safely edit (UTF-16, ...). */
  encodingProblem?: string;
}

export interface DmRec {
  file: PkgFile;
  text: string;
  ident: DmIdent;
  isBrex: boolean;
  /** `<pmCode>` elements quoted in the module's body. */
  bodyPmCodes: Array<Record<string, string>>;
}

export interface PmcRec {
  file: PkgFile;
  text: string;
  model: CompletePm | null;
  parseError?: string;
  placeholder: boolean;
  /** Written by this importer (the marker comment survives a re-scan of repaired output). */
  reconstructedMarker: boolean;
}

export interface Package {
  files: PkgFile[];
  dms: DmRec[];
  pmcs: PmcRec[];
  icns: PkgFile[];
  images: PkgFile[];
  others: PkgFile[];
  ignored: PkgFile[];
  /** Problems met while unpacking (unsafe zip entries, damaged zips). */
  loadNotes: Array<{ severity: 'error' | 'warning' | 'info'; message: string }>;
}

export const RECONSTRUCTED_MARKER = 'agastya-import: reconstructed';

export const normPath = (name: string): string => name.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
export const baseName = (p: string): string => p.slice(p.lastIndexOf('/') + 1);

/** Expand zips found among the entries (the Vektra plugin ships `XML.zip` + `ICN.zip`), one level deep. */
export function expandZips(entries: PackageEntry[]): { entries: PackageEntry[]; notes: Package['loadNotes'] } {
  const out: PackageEntry[] = [];
  const notes: Package['loadNotes'] = [];
  for (const e of entries) {
    const buf = Buffer.from(e.bytes.buffer, e.bytes.byteOffset, e.bytes.byteLength);
    if (/\.zip$/i.test(e.name) || isZip(buf)) {
      try {
        const { entries: inner, skipped } = readZip(buf);
        const stem = baseName(normPath(e.name)).replace(/\.zip$/i, '');
        for (const s of skipped) notes.push({ severity: 'warning', message: `${e.name}: entry ${s.name} was skipped (${s.reason}).` });
        for (const i of inner) {
          const first = i.name.split('/')[0];
          out.push({ name: first.toLowerCase() === stem.toLowerCase() ? i.name : `${stem}/${i.name}`, bytes: i.bytes });
        }
        continue;
      } catch (err) {
        notes.push({ severity: 'error', message: `${e.name}: ${err instanceof ZipError ? err.message : `could not be read as a zip (${(err as Error).message})`}` });
        continue;
      }
    }
    out.push(e);
  }
  return { entries: out, notes };
}

function decode(bytes: Buffer): { text: string; problem?: string } {
  if (bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))) {
    return { text: bytes.toString('utf16le'), problem: 'The file is UTF-16 encoded; the importer reads it but does not rewrite it.' };
  }
  return { text: bytes.toString('utf8') };
}

/**
 * S1000D tools often declare a graphic as SYSTEM "../Media/ICN-x.png". The project keeps graphics flat beside the modules and the
 * XML guard refuses any `..` step, so a relative path that climbs out of the module's folder but STAYS INSIDE the package and
 * names a file the package ships is reduced to that file's name. A path that leaves the package, names a file it does not hold,
 * or is a URL / drive / absolute / backslash path is not touched: it stays refused.
 */
export function flattenParentEntityTargets(text: string, dir: string, has: (path: string) => boolean): { text: string; count: number } {
  const edits = entityDecls(text).filter((d) => {
    const t = d.target.trim();
    if (!/(^|\/)\.\.(\/|$)/.test(t) || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(t) || /^[\/~]/.test(t) || t.includes('\\') || /%2e/i.test(t)) return false;
    const stack = dir ? dir.split('/') : [];
    for (const seg of t.split('/')) {
      if (seg === '..') { if (!stack.length) return false; stack.pop(); } else if (seg && seg !== '.') stack.push(seg);
    }
    return has(stack.join('/').toLowerCase());
  });
  if (!edits.length) return { text, count: 0 };
  let out = text;
  for (const d of edits.sort((x, y) => y.targetStart - x.targetStart)) out = out.slice(0, d.targetStart) + baseOf(d.target.trim()) + out.slice(d.targetEnd);
  return { text: out, count: edits.length };
}

/** A SYSTEM target that contains a line break or tab (an editor wrapped the declaration) names no file; the whitespace is removed, nothing else changes. */
export function unwrapEntityTargets(text: string): { text: string; count: number } {
  const bad = entityDecls(text).filter((d) => /[\r\n\t]/.test(d.target));
  if (!bad.length) return { text, count: 0 };
  let out = text;
  for (const d of bad.sort((x, y) => y.targetStart - x.targetStart)) out = out.slice(0, d.targetStart) + d.target.replace(/\s+/g, '') + out.slice(d.targetEnd);
  return { text: out, count: bad.length };
}

function flattenInPackageParentTargets(pkg: Package, notes: Package['loadNotes']): void {
  const paths = new Set(pkg.files.map((f) => f.path.toLowerCase()));
  let n = 0; let wrapped = 0;
  for (const d of pkg.dms) {
    if (d.file.encodingProblem) continue;
    const dir = d.file.path.includes('/') ? d.file.path.slice(0, d.file.path.lastIndexOf('/')) : '';
    const r = flattenParentEntityTargets(d.text, dir, (p) => paths.has(p));
    if (r.count) { d.text = r.text; d.file.bytes = Buffer.from(r.text, 'utf8'); n += r.count; }
    const w = unwrapEntityTargets(d.text);
    if (w.count) { d.text = w.text; d.file.bytes = Buffer.from(w.text, 'utf8'); wrapped += w.count; }
  }
  if (wrapped) notes.push({ severity: 'info', message: `${wrapped} graphic file name${wrapped === 1 ? ' was' : 's were'} broken across lines inside the DOCTYPE (a line break in the middle of the name); the line break was removed so the name matches the file.` });
  if (n) notes.push({ severity: 'info', message: `${n} graphic reference${n === 1 ? '' : 's'} written as "../Media/<file>" ${n === 1 ? 'was' : 'were'} changed to the bare file name, because graphics are stored beside the modules in the project.` });
}

export function loadPackage(input: PackageEntry[]): Package {
  const { entries, notes } = expandZips(input);
  const pkg: Package = { files: [], dms: [], pmcs: [], icns: [], images: [], others: [], ignored: [], loadNotes: notes };
  const seen = new Map<string, Buffer>();
  const sameCopies: string[] = [];
  const differentCopies: string[] = [];

  for (const e of entries) {
    const path = normPath(e.name);
    if (!path || path.endsWith('/')) continue;
    const bytes = Buffer.from(e.bytes.buffer, e.bytes.byteOffset, e.bytes.byteLength);
    const base = baseName(path);
    const dupKey = path.toLowerCase();
    const first = seen.get(dupKey);
    if (first) {
      // A vendor tool often ships both the folder and a zip of it. Identical copies are harmless and are said once; differing ones are not.
      (first.equals(bytes) ? sameCopies : differentCopies).push(path);
      continue;
    }
    seen.set(dupKey, bytes);

    const f: PkgFile = { path, base, kind: 'other', bytes };
    if (JUNK.test(path)) { f.kind = 'ignored'; pkg.ignored.push(f); pkg.files.push(f); continue; }

    if (/\.xml$/i.test(base)) {
      const { text, problem } = decode(bytes);
      if (problem) f.encodingProblem = problem;
      const root = rootTag(text);
      if (root?.name === 'dmodule') {
        const ident = parseDmIdent(text);
        const isBrex = /<content\b[^>]*>\s*<brex\b/.test(text) || ident.infoCode === '022' && /<brex\b/.test(text);
        f.kind = isBrex ? 'brex' : 'dm';
        pkg.dms.push({ file: f, text, ident, isBrex, bodyPmCodes: ident.infoCode === '001' || /^DMC-/i.test(base) ? pmCodesInBody(text) : [] });
      } else if (root?.name === 'pm') {
        f.kind = 'pmc';
        let model: PmcRec['model'] = null;
        let parseError: string | undefined;
        try { model = parsePmComplete(text); } catch (err) { parseError = (err as Error).message; }
        pkg.pmcs.push({
          file: f, text, model, parseError,
          placeholder: !!model && isPlaceholderPmCode(model.meta.pmCode),
          reconstructedMarker: text.includes(RECONSTRUCTED_MARKER),
        });
      } else { f.kind = 'other'; pkg.others.push(f); }
    } else if (IMAGE_EXT.test(base)) {
      f.kind = /^ICN-/i.test(base) ? 'icn' : 'image';
      (f.kind === 'icn' ? pkg.icns : pkg.images).push(f);
    } else pkg.others.push(f);
    pkg.files.push(f);
  }
  flattenInPackageParentTargets(pkg, notes);
  // Graphics land flat beside the modules, so two files of one name from different folders would collide there.
  const byBase = new Map<string, PkgFile[]>();
  for (const f of [...pkg.icns, ...pkg.images]) (byBase.get(f.base.toLowerCase()) ?? byBase.set(f.base.toLowerCase(), []).get(f.base.toLowerCase()) as PkgFile[]).push(f);
  for (const group of byBase.values()) {
    if (group.length > 1 && group.some((g) => !g.bytes.equals(group[0].bytes))) {
      notes.push({ severity: 'warning', message: `${group[0].base} appears in ${group.length} folders (${group.map((g) => g.path).join(', ')}) with different content; graphics are stored side by side, so only one of them can be used.` });
    }
  }
  if (sameCopies.length) notes.push({ severity: 'info', message: `${sameCopies.length} file${sameCopies.length === 1 ? '' : 's'} appear${sameCopies.length === 1 ? 's' : ''} twice with identical content (for example loose and inside a zip); each is used once.` });
  for (const p of differentCopies.slice(0, 25)) notes.push({ severity: 'warning', message: `${p} appears twice with different content; the first copy is used.` });
  if (differentCopies.length > 25) notes.push({ severity: 'warning', message: `${differentCopies.length - 25} more files appear twice with different content.` });
  return pkg;
}

/** Latest issue wins when the package holds several issues of one module (a project holds each module once). */
export const issueRank = (d: DmRec): string => `${d.ident.issueNumber}-${d.ident.inWork}`;
