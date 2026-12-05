// =============================================================================
// Publication modules inside publication modules (owner's request of 2026-12-04).
//
// S1000D allows a <pmRef> inside a <pmEntry>: a reference to another publication module, whole. Nothing is copied into the referencing
// publication: the reference stays a reference, and what it prints is what the referenced publication holds at the moment of the build.
//
// A reference names a publication by its publication module code (and language, when it states one). It is looked for among the other
// publications of the same project first, then among the publications of the other S1000D projects of the workspace.
//
// At build time the references are expanded into a COPY of the publication, rendered from a work directory: the referenced publication's
// entries take the place of the <pmRef> (as a nested chapter), and the data modules and pictures they need are copied beside it. No file of
// either project is changed. Rules:
//   * a circle of references is refused (PM_CYCLE), when it is saved and when it is built;
//   * a reference to a publication that does not exist prints nothing and is named in the build log;
//   * a reference into a project the person building may not read refuses the build (PM_REF_FORBIDDEN): a PDF never silently lacks a part,
//     and never carries content its builder could not open;
//   * the referenced modules pass the same schema and business-rule gate as the publication's own.
// =============================================================================

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { vendor } from '../config';
import { authz, projectDirFor, store, workspaceDir } from '../context';
import { HttpError, bad } from './http';
import { scanTags, parseAttrs } from './importer/xmlScan';
import { listDms, type DmSummary } from './csdb';
import { csdbRel, isS1000dProject, mediaRel, pmRel, readProjectJson } from './projectRecord';
import { metaOf, publicationFile, publicationIds, MAIN_PUB, type PublicationMeta } from './publicationFiles';
import { escText } from '../lib/xml';

const { dmCodeString } = vendor('engine/resolveDmRefs');
const workspace = vendor('engine/workspace');

export const MAX_DEPTH = 8;
const XI_NS = 'http://www.w3.org/2001/XInclude';

export interface PmKey { modelIdentCode: string; pmIssuer: string; pmNumber: string; pmVolume: string }
export interface PubTarget extends PublicationMeta { projectId: string; pubId: string; projectName: string; file: string }
export interface Reference {
  code: PmKey; language?: { languageIsoCode?: string; countryIsoCode?: string }; issue?: { issueNumber?: string; inWork?: string }; title: string;
  /** What the publication itself calls the reference: the entry's title, else the referenced publication's. */
  label: string;
  /** The span of the <pmRef> element in the text it was read from. */
  start: number; end: number;
  /** The <pmEntry> around it has a title of its own and refers to nothing else: the referenced chapters go straight into it. */
  titledAlone: boolean;
}
export type RefState = 'resolved' | 'missing' | 'cycle' | 'forbidden';
export interface RefStatus {
  code: string; title: string; state: RefState;
  target?: { projectId: string; projectName: string; publication: string; title: string; issue: string; own: boolean };
  note?: string;
}

export const codeText = (k: PmKey): string => `PMC-${k.modelIdentCode}-${k.pmIssuer}-${k.pmNumber}-${k.pmVolume}`;
const sameCode = (a: PmKey, b: PmKey): boolean => a.modelIdentCode === b.modelIdentCode && a.pmIssuer === b.pmIssuer && a.pmNumber === b.pmNumber && a.pmVolume === b.pmVolume;
const keyOf = (t: { projectId: string; pubId: string }): string => `${t.projectId}/${t.pubId}`;

const decode = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const plain = (s: string): string => decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

interface Node { name: string; attrs: string; start: number; openEnd: number; closeStart: number; end: number; children: Node[]; parent: Node | null }

/** The element tree of a text, with the offsets of every element. */
function tree(xml: string): Node {
  const root: Node = { name: '', attrs: '', start: 0, openEnd: 0, closeStart: xml.length, end: xml.length, children: [], parent: null };
  let at = root;
  for (const t of scanTags(xml)) {
    if (t.kind === 'close') {
      let n: Node | null = at;
      while (n && n !== root && n.name !== t.name) n = n.parent;
      if (n && n !== root) { n.closeStart = t.start; n.end = t.end; at = n.parent ?? root; }
      continue;
    }
    const node: Node = { name: t.name, attrs: t.rawAttrs, start: t.start, openEnd: t.end, closeStart: t.end, end: t.end, children: [], parent: at };
    at.children.push(node);
    if (t.kind === 'open') at = node;
  }
  return root;
}
function all(n: Node, name: string, out: Node[] = []): Node[] { for (const c of n.children) { if (c.name === name) out.push(c); all(c, name, out); } return out; }
const kid = (n: Node | undefined, name: string): Node | undefined => n?.children.find((c) => c.name === name);
const attrsOf = (n: Node | undefined): Record<string, string> | undefined => (n ? parseAttrs(n.attrs) : undefined);
const textOf = (xml: string, n: Node | undefined): string => (n ? plain(xml.slice(n.openEnd, n.closeStart)) : '');

const REF_KINDS = new Set(['pmRef', 'dmRef', 'externalPubRef', 'xi:include']);

/** Every <pmRef> that stands in a <pmEntry> of the publication, in document order. */
export function referencesIn(xml: string): Reference[] {
  if (!xml.includes('<pmRef')) return [];
  const out: Reference[] = [];
  for (const ref of all(tree(xml), 'pmRef')) {
    const entry = ref.parent;
    if (!entry || entry.name !== 'pmEntry') continue;             // a cross-reference elsewhere is not a part of the publication
    const ident = kid(ref, 'pmRefIdent'); const addr = kid(ref, 'pmRefAddressItems');
    const code = attrsOf(kid(ident, 'pmCode'));
    if (!code) continue;
    const entryTitle = textOf(xml, kid(entry, 'pmEntryTitle'));
    out.push({
      code: { modelIdentCode: code.modelIdentCode ?? '', pmIssuer: code.pmIssuer ?? '', pmNumber: code.pmNumber ?? '', pmVolume: code.pmVolume ?? '' },
      language: attrsOf(kid(ident, 'language')), issue: attrsOf(kid(ident, 'issueInfo')),
      title: textOf(xml, kid(addr, 'pmTitle')) || entryTitle,
      label: entryTitle || textOf(xml, kid(addr, 'pmTitle')),
      start: ref.start, end: ref.end,
      titledAlone: !!entryTitle && entry.children.filter((c) => REF_KINDS.has(c.name) || c.name === 'pmEntry').length === 1,
    });
  }
  return out;
}

export const hasReferences = (xml: string): boolean => referencesIn(xml).length > 0;

const isS1000d = (projectId: string): boolean => { try { return isS1000dProject(projectId); } catch { return false; } };

/** The publications of one project, as targets. */
function publicationsOf(projectId: string): PubTarget[] {
  if (!isS1000d(projectId)) return [];
  let name = projectId; try { name = String(readProjectJson(projectId).name ?? projectId); } catch { return []; }
  const out: PubTarget[] = [];
  for (const pubId of publicationIds(projectId)) {
    try {
      const file = publicationFile(projectId, pubId);
      const xml = fs.readFileSync(file, 'utf8');
      if (!/<pm[\s>]/.test(xml)) continue;
      out.push({ ...metaOf(xml), projectId, pubId, projectName: name, file });
    } catch { /* an unreadable publication is nobody's target */ }
  }
  return out;
}

/** Every publication of the workspace: the project's own first, then the other projects' in a stable order. */
export function allPublications(projectId: string): PubTarget[] {
  const others = (workspace.listProjects(workspaceDir) as Array<{ id: string }>).map((p) => p.id).filter((id) => id !== projectId).sort();
  return [...publicationsOf(projectId), ...others.flatMap((id) => publicationsOf(id))];
}

/** The publication a reference names: the same code (and language, when it states one); the project's own before another project's. */
function findTarget(ref: Reference, pool: PubTarget[], projectId: string): { target?: PubTarget; ambiguous: boolean } {
  let hits = pool.filter((p) => sameCode(p, ref.code));
  const lang = ref.language?.languageIsoCode?.toLowerCase();
  if (lang) hits = hits.filter((p) => p.language.toLowerCase() === lang);
  const own = hits.filter((p) => p.projectId === projectId);
  const list = own.length ? own : hits;
  const issue = ref.issue?.issueNumber;
  const target = list.find((p) => !!issue && p.issueNumber === issue && p.inWork === (ref.issue?.inWork ?? p.inWork)) ?? list[0];
  return { target, ambiguous: new Set(list.map((p) => p.projectId)).size > 1 };
}

/** Whether a user may read a project. */
export type CanRead = (projectId: string) => boolean;
export function canReadAs(userId: string | null | undefined, ownProject: string): CanRead {
  const user = userId ? store.getUser(userId) : null;
  return (pid) => pid === ownProject || (!!user && (authz as { evaluate: (u: unknown, p: string, o: unknown) => { ok: boolean } }).evaluate(user, pid, { minRole: 'viewer', cap: 'project.read' }).ok);
}

/** A data module a referenced publication needs, taken from the project that holds that publication. */
export interface NestedModule { projectId: string; file: string; abs: string; rel: string; /** the name it has beside the composed publication */ as: string }
export interface Composition {
  /** The publication with every reference that can be followed expanded in place. */
  xml: string;
  references: number;
  statuses: RefStatus[];
  /** Modules to put beside the composed publication. A module of the publication's own project keeps its name and place. */
  modules: NestedModule[];
  pictures: Array<{ projectId: string; abs: string; folder: 'csdb' | 'media'; name: string }>;
  /** Every file read from a referenced publication: its module file and the data modules. */
  sources: Array<{ projectId: string; abs: string }>;
  warnings: string[];
}

interface Walk { projectId: string; pool: PubTarget[]; canRead: CanRead | null; out: Composition; dms: Map<string, DmSummary[]>; names: Map<string, string>; seen: Set<string> }

const dmsOf = (w: Walk, projectId: string): DmSummary[] => { let d = w.dms.get(projectId); if (!d) { d = listDms(projectId); w.dms.set(projectId, d); } return d; };
const rank = (d: DmSummary): number => Number(d.issueNumber || 0) * 1000 + Number(d.inWork || 0);
const sameFile = (a: string, b: string): boolean => { try { return fs.readFileSync(a).equals(fs.readFileSync(b)); } catch { return false; } };

/** The pictures a module names: its entity files and its ICN identifiers (lower case, without extension). */
function picturesOf(xml: string): Set<string> {
  const names = new Set<string>();
  for (const m of xml.matchAll(/infoEntityIdent\s*=\s*"([^"]+)"/g)) names.add(m[1].toLowerCase());
  for (const m of xml.matchAll(/<!ENTITY\s+\S+\s+SYSTEM\s+"([^"]+)"/g)) names.add(path.posix.basename(m[1]).replace(/\.[^.]*$/, '').toLowerCase());
  return names;
}

function takePictures(w: Walk, projectId: string, moduleXml: string): void {
  if (projectId === w.projectId) return;
  const wanted = picturesOf(moduleXml);
  if (!wanted.size) return;
  const pj = readProjectJson(projectId); const mine = readProjectJson(w.projectId);
  for (const folder of ['csdb', 'media'] as const) {
    const dir = path.join(projectDirFor(projectId), folder === 'csdb' ? csdbRel(pj) : mediaRel(pj));
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!f.isFile() || /\.xml$/i.test(f.name) || !wanted.has(f.name.replace(/\.[^.]*$/, '').toLowerCase())) continue;
      const key = `${folder}/${f.name.toLowerCase()}`;
      if (w.seen.has(key)) continue;
      w.seen.add(key);
      const abs = path.join(dir, f.name);
      const own = path.join(projectDirFor(w.projectId), folder === 'csdb' ? csdbRel(mine) : mediaRel(mine), f.name);
      if (fs.existsSync(own)) { if (!sameFile(own, abs)) w.out.warnings.push(`The picture ${f.name} exists in both projects and differs: this project's own is printed.`); continue; }
      w.out.pictures.push({ projectId, abs, folder, name: f.name });
    }
  }
}

/** The name a referenced module is included under (the xi:include of the composed publication), registered for copying. */
function includeModule(w: Walk, projectId: string, dm: DmSummary): string {
  const pj = readProjectJson(projectId);
  const rel = `${csdbRel(pj).replace(/\/+$/, '')}/${dm.file}`;
  const abs = path.join(projectDirFor(projectId), rel);
  const mine = csdbRel(readProjectJson(w.projectId)).replace(/\/+$/, '');
  const known = w.names.get(abs);
  if (known) return `${mine}/${known}`;
  let as = dm.file;
  if (projectId !== w.projectId) {
    const own = path.join(projectDirFor(w.projectId), mine, dm.file);
    // another module of the same file name here: the referenced one is copied under a name of its own
    if ((fs.existsSync(own) && !sameFile(own, abs)) || [...w.names.values()].some((n) => n.toLowerCase() === dm.file.toLowerCase())) as = `REF${w.names.size + 1}-${dm.file}`;
  }
  w.names.set(abs, as);
  w.out.sources.push({ projectId, abs });
  w.out.modules.push({ projectId, file: dm.file, abs, rel, as });
  takePictures(w, projectId, fs.readFileSync(abs, 'utf8'));
  return `${mine}/${as}`;
}

/** Every module reference of a referenced publication's content, as an include of the file it means in the project that holds the publication. */
function includes(w: Walk, projectId: string, xml: string): Array<{ start: number; end: number; text: string }> {
  const dms = dmsOf(w, projectId);
  const out: Array<{ start: number; end: number; text: string }> = [];
  const root = tree(xml);
  for (const entry of all(root, 'pmEntry')) {
    for (const c of entry.children) {
      let dm: DmSummary | undefined; let label = '';
      if (c.name === 'dmRef') {
        const ident = kid(c, 'dmRefIdent');
        const code = attrsOf(kid(ident, 'dmCode'));
        if (!code) continue;
        label = dmCodeString(code, attrsOf(kid(ident, 'identExtension')) ?? null) as string;
        const hits = dms.filter((d) => d.dmc === label).sort((a, b) => rank(b) - rank(a));
        const pin = attrsOf(kid(ident, 'issueInfo'));
        dm = hits.find((d) => !!pin && d.issueNumber === pin.issueNumber && d.inWork === pin.inWork) ?? hits[0];
      } else if (c.name === 'xi:include') {
        label = path.posix.basename(String(parseAttrs(c.attrs).href ?? '').replace(/\\/g, '/'));
        dm = dms.find((d) => d.file.toLowerCase() === label.toLowerCase());
      } else continue;
      if (dm) out.push({ start: c.start, end: c.end, text: `<xi:include href="${escText(includeModule(w, projectId, dm)).replace(/"/g, '&quot;')}"/>` });
      else {
        w.out.warnings.push(`A referenced publication names ${label || 'a data module'}, which its project does not hold: nothing is printed for it.`);
        out.push({ start: c.start, end: c.end, text: '' });
      }
    }
  }
  return out;
}

const apply = (xml: string, edits: Array<{ start: number; end: number; text: string }>): string =>
  edits.sort((a, b) => b.start - a.start).reduce((s, e) => s.slice(0, e.start) + e.text + s.slice(e.end), xml);

/** The <pmEntry> elements of a publication's content, as text. */
function contentEntries(xml: string): string {
  const pm = all(tree(xml), 'pm')[0];
  const content = kid(pm, 'content');
  return (content?.children ?? []).filter((c) => c.name === 'pmEntry').map((c) => xml.slice(c.start, c.end)).join('\n');
}

/** One publication's text with its references expanded. `chain`: the publications on the way here, this one last. */
function expand(w: Walk, text: string, projectId: string, chain: string[]): string {
  const refs = referencesIn(text);
  const edits: Array<{ start: number; end: number; text: string }> = [];
  for (const ref of refs) {
    w.out.references++;
    const label = codeText(ref.code);
    const { target, ambiguous } = findTarget(ref, w.pool, projectId);
    const status: RefStatus = { code: label, title: ref.title, state: 'missing' };
    w.out.statuses.push(status);
    if (!target) { w.out.warnings.push(`Annexure${ref.label ? ` "${ref.label}"` : ''} (publication ${label.replace(/^PMC-/, '')}) refers to a publication that does not exist and is NOT part of this PDF: nothing is printed for it.`); continue; }
    if (w.canRead && !w.canRead(target.projectId)) {
      status.state = 'forbidden'; status.note = 'You may not read the project that holds this publication.';
      continue;
    }
    status.target = { projectId: target.projectId, projectName: target.projectName, publication: target.pubId, title: target.title, issue: `${target.issueNumber}-${target.inWork}`, own: target.projectId === w.projectId };
    if (chain.includes(keyOf(target))) { status.state = 'cycle'; status.note = 'This reference leads back to a publication that contains it.'; continue; }
    if (chain.length > MAX_DEPTH) throw bad(`Publications are referenced more than ${MAX_DEPTH} deep.`, 'PM_TOO_DEEP');
    status.state = 'resolved';
    if (ambiguous) w.out.warnings.push(`${label} exists in more than one project: the one of "${target.projectName}" is printed.`);
    if (ref.issue?.issueNumber && (ref.issue.issueNumber !== target.issueNumber || (ref.issue.inWork ?? target.inWork) !== target.inWork)) {
      status.note = `The reference names issue ${ref.issue.issueNumber}-${ref.issue.inWork ?? '??'}; the publication is at issue ${target.issueNumber}-${target.inWork}.`;
      w.out.warnings.push(`${label}: ${status.note} What it holds now is printed.`);
    }
    const source = fs.readFileSync(target.file, 'utf8');
    w.out.sources.push({ projectId: target.projectId, abs: target.file });
    // first the references inside the referenced publication (positions of its own text), then its module references, then its entries
    const inner = expand(w, source, target.projectId, [...chain, keyOf(target)]);
    const resolved = apply(inner, includes(w, target.projectId, inner).filter((e) => !isComposed(inner, e.start)));
    const entries = contentEntries(resolved);
    if (!entries) { w.out.warnings.push(`${label} has no content yet: nothing is printed for it.`); edits.push({ start: ref.start, end: ref.end, text: '' }); continue; }
    const wrapped = ref.titledAlone ? entries : `<pmEntry>\n<pmEntryTitle>${escText(ref.title || target.title)}</pmEntryTitle>\n${entries}\n</pmEntry>`;
    edits.push({ start: ref.start, end: ref.end, text: `${MARK_OPEN}${wrapped}${MARK_CLOSE}` });
  }
  return apply(text, edits);
}

// What an inner expansion put into a text is already resolved in ITS project: the outer pass must not resolve it again.
const MARK_OPEN = '<!--agastya:ref-->';
const MARK_CLOSE = '<!--/agastya:ref-->';
function isComposed(xml: string, at: number): boolean {
  let depth = 0;
  const re = /<!--(\/?)agastya:ref-->/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) && m.index < at) depth += m[1] ? -1 : 1;
  return depth > 0;
}

/**
 * Expand every reference of a publication. `pubId`: which publication of the project `text` is (a circle back to it is a circle).
 * `canRead`: who is asking; null only for what judges content and prints nothing (the release fingerprint).
 */
export function compose(projectId: string, text: string, pubId: string, canRead: CanRead | null): Composition {
  const out: Composition = { xml: text, references: 0, statuses: [], modules: [], pictures: [], sources: [], warnings: [] };
  if (!hasReferences(text)) return out;
  const self = `${projectId}/${pubId}`;
  // the publication being judged stands for itself with the text in hand (it may not be saved yet)
  const pool = allPublications(projectId).map((p) => (keyOf(p) === self ? { ...p, ...metaOf(text) } : p));
  if (!pool.some((p) => keyOf(p) === self)) pool.unshift({ ...metaOf(text), projectId, pubId, projectName: '', file: '' });
  const w: Walk = { projectId, pool, canRead, out, dms: new Map(), names: new Map(), seen: new Set() };
  let xml = expand(w, text, projectId, [self]);
  xml = xml.split(MARK_OPEN).join('').split(MARK_CLOSE).join('');
  if (xml.includes('<xi:include') && !/xmlns:xi\s*=/.test(xml)) xml = xml.replace(/<pm(?=[\s>])/, `<pm xmlns:xi="${XI_NS}"`);
  out.xml = xml;
  return out;
}

/** Refuses what a build must not do: a circle, or a project its builder may not read. */
export function assertBuildable(c: Composition): void {
  const cycle = c.statuses.find((s) => s.state === 'cycle');
  if (cycle) throw new HttpError(422, `The publication references itself through ${cycle.code}${cycle.title ? ` ("${cycle.title}")` : ''}. Remove that reference, then build.`, 'PM_CYCLE');
  const closed = c.statuses.find((s) => s.state === 'forbidden');
  if (closed) throw new HttpError(403, `The publication refers to ${closed.code}${closed.title ? ` ("${closed.title}")` : ''}, in a project you may not read. Ask for access to it, or remove the reference.`, 'PM_REF_FORBIDDEN');
}

/** Refuses saving a publication whose references would form a circle. */
export function assertNoCycle(projectId: string, text: string, pubId: string): void {
  const cycle = compose(projectId, text, pubId, null).statuses.find((s) => s.state === 'cycle');
  if (cycle) throw new HttpError(409, `This would make a circle: ${cycle.code}${cycle.title ? ` ("${cycle.title}")` : ''} already contains this publication.`, 'PM_CYCLE');
}

const readPub = (projectId: string, pubId: string): string | null => { try { return fs.readFileSync(publicationFile(projectId, pubId), 'utf8'); } catch { return null; } };

/** The composition of a stored publication, or null when it holds no reference. */
export function composeStored(projectId: string, pubId: string, canRead: CanRead | null): Composition | null {
  const text = readPub(projectId, pubId);
  return text && hasReferences(text) ? compose(projectId, text, pubId, canRead) : null;
}

/**
 * What the main publication takes from references: the project's own files (project-relative, for the release and the gate) and one digest of
 * everything taken from other projects (null when nothing is), so that a change there is a change of this publication too.
 */
export function referencedSources(projectId: string): { own: string[]; external: string | null } {
  let c: Composition | null = null;
  try { c = composeStored(projectId, MAIN_PUB, null); } catch { return { own: [], external: null }; }
  if (!c) return { own: [], external: null };
  const root = projectDirFor(projectId);
  const own = new Set<string>(); const h = crypto.createHash('sha256'); let outside = false;
  for (const s of [...c.sources].sort((a, b) => a.abs.localeCompare(b.abs))) {
    if (s.projectId === projectId) { own.add(path.relative(root, s.abs).replace(/\\/g, '/')); continue; }
    outside = true;
    h.update(`${s.projectId}/${path.relative(projectDirFor(s.projectId), s.abs).replace(/\\/g, '/')}\0`);
    try { h.update(crypto.createHash('sha256').update(fs.readFileSync(s.abs)).digest()); } catch { h.update('MISSING'); }
  }
  for (const p of c.pictures) { outside = true; h.update(`${p.projectId}/${p.name}\0`); try { h.update(crypto.createHash('sha256').update(fs.readFileSync(p.abs)).digest()); } catch { h.update('MISSING'); } }
  return { own: [...own], external: outside ? h.digest('hex') : null };
}

/** The modules a composition takes from other projects, by project: each must pass that project's publish gate. */
export function externalModules(projectId: string, c: Composition): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const m of c.modules) if (m.projectId !== projectId) out.set(m.projectId, [...(out.get(m.projectId) ?? []), m.rel]);
  return out;
}

const SKIP = /^(\..*|configurations|html|publications|jss-output\.(pdf|fo)|jsg-output\.(pdf|fo)|jss-preview\.(pdf|fo)|_.*|.*\.(bak|tmp|partial))$/i;

/**
 * The work directory a publication with references is rendered from: a copy of the project (copies, never links: the build writes into its
 * front-matter folders), the composed publication in the place of the publication module, and the referenced modules and pictures.
 */
export function writeComposition(projectId: string, c: Composition, work: string): void {
  const dir = projectDirFor(projectId);
  const pj = readProjectJson(projectId);
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.test(e.name)) continue;
    const from = path.join(dir, e.name); const to = path.join(work, e.name);
    if (e.isDirectory()) fs.cpSync(from, to, { recursive: true });
    else if (e.isFile()) fs.copyFileSync(from, to);
  }
  const csdb = path.join(work, csdbRel(pj)); const media = path.join(work, mediaRel(pj));
  fs.mkdirSync(csdb, { recursive: true }); fs.mkdirSync(media, { recursive: true });
  for (const m of c.modules) if (m.projectId !== projectId || m.as !== m.file) fs.copyFileSync(m.abs, path.join(csdb, m.as));
  for (const p of c.pictures) fs.copyFileSync(p.abs, path.join(p.folder === 'csdb' ? csdb : media, p.name));
  fs.mkdirSync(path.dirname(path.join(work, pmRel(pj))), { recursive: true });
  fs.writeFileSync(path.join(work, pmRel(pj)), c.xml, 'utf8');
}

export interface Candidate { projectId: string; publication: string; projectName: string; own: boolean; title: string; code: string; issue: string; language: string; pmCode: PmKey; issueInfo: { issueNumber: string; inWork: string }; languageAttrs: { languageIsoCode: string; countryIsoCode: string } }

/** The publications that publication `pubId` of a project may refer to: readable, not itself, and not one that (directly or not) contains it. */
export function candidates(projectId: string, pubId: string, canRead: CanRead): Candidate[] {
  const pool = allPublications(projectId);
  const self = `${projectId}/${pubId}`;
  const me = pool.find((p) => keyOf(p) === self);
  const leadsHere = (t: PubTarget, seen: Set<string>): boolean => {
    if (keyOf(t) === self) return true;
    if (seen.has(keyOf(t))) return false;
    seen.add(keyOf(t));
    let xml = ''; try { xml = fs.readFileSync(t.file, 'utf8'); } catch { return false; }
    return referencesIn(xml).some((r) => { const next = findTarget(r, pool, t.projectId).target; return !!next && leadsHere(next, seen); });
  };
  return pool
    .filter((p) => keyOf(p) !== self && canRead(p.projectId) && !(me && sameCode(me, p) && p.language === me.language) && !leadsHere(p, new Set()))
    .map((p) => ({
      projectId: p.projectId, publication: p.pubId, projectName: p.projectName, own: p.projectId === projectId, title: p.title,
      code: codeText(p), issue: `${p.issueNumber}-${p.inWork}`, language: `${p.language}-${p.country}`,
      pmCode: { modelIdentCode: p.modelIdentCode, pmIssuer: p.pmIssuer, pmNumber: p.pmNumber, pmVolume: p.pmVolume },
      issueInfo: { issueNumber: p.issueNumber, inWork: p.inWork }, languageAttrs: { languageIsoCode: p.language, countryIsoCode: p.country },
    }));
}

/** What a job that builds publication `pubId` has to be told: who asks, only when the publication refers to others (their access then decides). */
export function referenceActor(projectId: string, pubId: string, userId: string): { actorId?: string } {
  const text = readPub(projectId, pubId);
  return text && hasReferences(text) ? { actorId: userId } : {};
}
