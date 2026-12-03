// Several publication modules in one S1000D project. The MAIN one is publication.xml (the Publication page, review and release work on
// it, unchanged). Every other publication is publications/<id>.xml: created, edited, imported, exported and built on its own, and any of
// them can be made the main one. They all reference the project's data modules; nothing is copied.

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { content, projectDirFor } from '../context';
import { HttpError, bad, conflict, notFound } from './http';
import { listDms, type DmSummary } from './csdb';
import { assertS1000dPublication, csdbRel, pmRel, readProjectJson } from './projectRecord';
import { parseModel, pmPath, pmWriter as pmc, unplaced, type PmEntry } from './pm';
import { completePmStatus } from './pmHeader';
import { escText } from '../lib/xml';
import { sha256 as sha } from '../lib/hash';
import { readManager } from './dmManagerStore';

export const PUB_DIR = 'publications';
export const MAIN_PUB = 'main';
export interface PublicationMeta { title: string; modelIdentCode: string; pmIssuer: string; pmNumber: string; pmVolume: string; issueNumber: string; inWork: string; language: string; country: string }
export interface PublicationInfo extends PublicationMeta { id: string; main: boolean; modules: number; chapters: number; updatedAt: string; hasPdf: boolean }

const dirOf = (projectId: string) => path.join(projectDirFor(projectId), PUB_DIR);

export function publicationFile(projectId: string, pubId: string): string {
  if (pubId === MAIN_PUB) return pmPath(projectId);
  if (!/^[a-f0-9]{12}$/.test(pubId)) throw notFound('No such publication.');
  const f = path.join(dirOf(projectId), `${pubId}.xml`);
  if (!fs.existsSync(f)) throw notFound('No such publication.');
  return f;
}
export const publicationPdf = (projectId: string, pubId: string): string => path.join(dirOf(projectId), `${pubId}.pdf`);

const attr = (xml: string, element: string, a: string): string => {
  const m = new RegExp(`<${element}\\b([^>]*?)/?>`).exec(xml);
  return m ? new RegExp(`\\b${a}\\s*=\\s*"([^"]*)"`).exec(m[1])?.[1] ?? '' : '';
};
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function metaOf(xml: string): PublicationMeta {
  return {
    title: unesc(/<pmTitle\b[^>]*>([\s\S]*?)<\/pmTitle>/.exec(xml)?.[1]?.trim() ?? ''),
    modelIdentCode: attr(xml, 'pmCode', 'modelIdentCode'), pmIssuer: attr(xml, 'pmCode', 'pmIssuer'), pmNumber: attr(xml, 'pmCode', 'pmNumber'), pmVolume: attr(xml, 'pmCode', 'pmVolume'),
    issueNumber: attr(xml, 'issueInfo', 'issueNumber'), inWork: attr(xml, 'issueInfo', 'inWork'),
    language: attr(xml, 'language', 'languageIsoCode'), country: attr(xml, 'language', 'countryIsoCode'),
  };
}

const RULES: Array<[keyof PublicationMeta, RegExp, string]> = [
  ['title', /^[\s\S]{1,200}$/, 'A title of at most 200 characters is required.'],
  ['modelIdentCode', /^[A-Z0-9]{2,14}$/, 'Model code: 2 to 14 capital letters or digits.'],
  ['pmIssuer', /^[A-Z0-9]{5}$/, 'Issuing authority: the 5-character CAGE code.'],
  ['pmNumber', /^[A-Z0-9]{5}$/, 'Publication number: 5 capital letters or digits.'],
  ['pmVolume', /^\d{2}$/, 'Volume: 2 digits.'],
  ['issueNumber', /^\d{3}$/, 'Issue number: 3 digits.'],
  ['inWork', /^\d{2}$/, 'In work: 2 digits.'],
  ['language', /^[a-z]{2,3}$/, 'Language: an ISO 639 code.'],
  ['country', /^[A-Z]{2}$/, 'Country: an ISO 3166 code.'],
];
function checkMeta(v: Record<string, unknown>, base: PublicationMeta): PublicationMeta {
  const out = { ...base }; const problems: string[] = [];
  for (const [k, re, why] of RULES) {
    if (v[k] !== undefined) out[k] = k === 'title' ? String(v[k]).trim() : k === 'language' ? String(v[k]).trim().toLowerCase() : String(v[k]).trim().toUpperCase();
    if (!re.test(out[k])) problems.push(why);
  }
  if (problems.length) throw bad(problems.join(' '), 'BAD_METADATA');
  return out;
}

/** The identification of a publication module text, replaced; nothing else in it changes. */
function withMeta(xml: string, m: PublicationMeta): string {
  return xml
    .replace(/<pmCode\b[^>]*?\/>/, `<pmCode modelIdentCode="${m.modelIdentCode}" pmIssuer="${m.pmIssuer}" pmNumber="${m.pmNumber}" pmVolume="${m.pmVolume}"/>`)
    .replace(/<language\b[^>]*?\/>/, `<language countryIsoCode="${m.country}" languageIsoCode="${m.language}"/>`)
    .replace(/<issueInfo\b[^>]*?\/>/, `<issueInfo issueNumber="${m.issueNumber}" inWork="${m.inWork}"/>`)
    .replace(/<pmTitle\b[^>]*>[\s\S]*?<\/pmTitle>/, () => `<pmTitle>${escText(m.title)}</pmTitle>`);
}

/** `xml` with these entries as its content. The identification of `xml` is kept. */
function withEntries(xml: string, entries: PmEntry[]): string {
  const parsed = pmc.parsePm(xml);
  let out: string = pmc.serialisePm({ ...parsed, entries });
  const count = pmc.countEntries(entries); const read = pmc.countEntries(pmc.parsePm(out).entries);
  if (count.total !== read.total || count.dms !== read.dms) throw new Error('The publication would not read back identically. Nothing was written.');
  out = completePmStatus(out, xml, {});
  return withMeta(out, metaOf(xml));
}

const dmEntry = (d: DmSummary): PmEntry => ({ type: 'dm', title: d.techName || d.dmc, dmCode: d.dmCodeAttrs, techName: d.techName, infoName: d.infoName });

/** The files of the data modules a publication references (the highest issue of each code). */
function filesOf(entries: PmEntry[], dms: DmSummary[]): string[] {
  const latest = new Map<string, DmSummary>();
  for (const d of dms) { const h = latest.get(d.dmc); if (!h || `${d.issueNumber}${d.inWork}` > `${h.issueNumber}${h.inWork}`) latest.set(d.dmc, d); }
  const list = [...latest.values()]; const left = new Set(unplaced(entries, list).map((d) => d.file));
  return list.filter((d) => !left.has(d.file)).map((d) => d.file);
}

function ids(projectId: string): string[] {
  const d = dirOf(projectId);
  const others = fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /^[a-f0-9]{12}\.xml$/.test(f)).map((f) => f.slice(0, -4)) : [];
  return [...(fs.existsSync(pmPath(projectId)) ? [MAIN_PUB] : []), ...others];
}

/** Every publication of the project with the module files it contains. An unreadable one is listed with none. */
export function publicationIndex(projectId: string): Array<PublicationInfo & { files: string[] }> {
  const dms = listDms(projectId);
  return ids(projectId).map((pid) => {
    const file = publicationFile(projectId, pid);
    const xml = fs.readFileSync(file, 'utf8');
    let entries: PmEntry[] = []; try { entries = parseModel(xml).entries; } catch { /* the validation reports it */ }
    const files = filesOf(entries, dms);
    return { id: pid, main: pid === MAIN_PUB, ...metaOf(xml), modules: files.length, chapters: entries.filter((e) => e.type === 'folder').length, updatedAt: fs.statSync(file).mtime.toISOString(), hasPdf: pid !== MAIN_PUB && fs.existsSync(publicationPdf(projectId, pid)), files };
  }).sort((a, b) => Number(b.main) - Number(a.main) || a.title.localeCompare(b.title));
}
export const listPublications = (projectId: string): PublicationInfo[] => publicationIndex(projectId).map(({ files: _files, ...p }) => p);

export function readPublication(projectId: string, pubId: string) {
  const xml = fs.readFileSync(publicationFile(projectId, pubId), 'utf8');
  return { id: pubId, main: pubId === MAIN_PUB, meta: metaOf(xml), entries: parseModel(xml).entries, hash: sha(xml) };
}

function store(projectId: string, pubId: string, xml: string): string {
  content.writeText(projectId, path.join(dirOf(projectId), `${pubId}.xml`), xml);
  return pubId;
}
const newId = () => crypto.randomBytes(6).toString('hex');

/**
 * A new publication: empty, with the modules of a label, as a copy of an existing publication, or from an imported publication module.
 * Identification not given is taken from the main publication.
 */
export function createPublication(projectId: string, body: Record<string, unknown>, imported?: string): string {
  assertS1000dPublication(projectId);
  if (ids(projectId).length > 50) throw bad('A project holds at most 50 publications.');
  fs.mkdirSync(dirOf(projectId), { recursive: true });
  if (imported !== undefined) {
    if (!/<pm\b/.test(imported)) throw bad('This file is not an S1000D publication module (<pm>).', 'NOT_A_PM');
    try { parseModel(imported); } catch (e) { throw bad(`The publication module cannot be read: ${(e as Error).message}`, 'NOT_A_PM'); }
    return store(projectId, newId(), imported);
  }
  const from = body.copyOf ? String(body.copyOf) : '';
  const baseFile = publicationFile(projectId, from || MAIN_PUB);
  if (!fs.existsSync(baseFile)) throw bad('This project has no publication module yet.', 'NO_PM');
  const base = fs.readFileSync(baseFile, 'utf8');
  const meta = checkMeta(body, metaOf(base));
  let entries: PmEntry[] = from ? parseModel(base).entries : [];
  if (body.labelId) {
    const data = readManager(projectId);
    const label = data.labels.find((l) => l.id === body.labelId);
    if (!label) throw notFound('No such label.');
    const chosen = listDms(projectId).filter((d) => data.assigned[d.dmc]?.includes(label.id));
    if (!chosen.length) throw bad(`No data module carries the label "${label.name}" yet.`, 'EMPTY_LABEL');
    entries = [{ type: 'folder', title: label.name, children: chosen.map(dmEntry) }];
  }
  const pmcodeTaken = publicationIndex(projectId).some((p) => p.pmIssuer === meta.pmIssuer && p.pmNumber === meta.pmNumber && p.pmVolume === meta.pmVolume && p.modelIdentCode === meta.modelIdentCode && p.language === meta.language);
  if (pmcodeTaken) throw conflict('Another publication of this project has the same publication module code. Give it its own number or volume.', 'DUPLICATE_PMC');
  return store(projectId, newId(), withEntries(withMeta(base, meta), entries));
}

/** Change the identification and/or the chapters and modules of a publication other than the main one. */
export function updatePublication(projectId: string, pubId: string, body: Record<string, unknown>): { hash: string } {
  if (pubId === MAIN_PUB) throw bad('The main publication is edited on the Publication page.', 'MAIN_PUBLICATION');
  const file = publicationFile(projectId, pubId);
  const before = fs.readFileSync(file, 'utf8');
  if (body.baseHash !== sha(before)) throw conflict('This publication was changed since you opened it. Reload it and apply your change again.', 'EDIT_CONFLICT', { currentHash: sha(before) });
  let xml = before;
  if (body.meta && typeof body.meta === 'object') xml = withMeta(xml, checkMeta(body.meta as Record<string, unknown>, metaOf(xml)));
  if (Array.isArray(body.entries)) xml = withEntries(xml, body.entries as PmEntry[]);
  if (Array.isArray(body.addModules)) {
    const dms = listDms(projectId);
    const add = (body.addModules as unknown[]).map((f) => { const d = dms.find((x) => x.file === f); if (!d) throw bad(`Not a data module of this project: ${String(f)}`, 'NO_SUCH_DM'); return d; });
    const entries = structuredClone(parseModel(xml).entries);
    const folder = typeof body.chapter === 'number' ? entries.filter((e) => e.type === 'folder')[body.chapter] : undefined;
    const into = folder ? (folder.children ??= []) : entries;
    into.push(...unplaced(entries, add).map(dmEntry));
    xml = withEntries(xml, entries);
  }
  content.writeText(projectId, file, xml);
  return { hash: sha(xml) };
}

export function deletePublication(projectId: string, pubId: string): void {
  if (pubId === MAIN_PUB) throw bad('The main publication cannot be deleted: make another one the main publication first.', 'MAIN_PUBLICATION');
  content.remove(projectId, publicationFile(projectId, pubId));
  fs.rmSync(publicationPdf(projectId, pubId), { force: true });
}

/** Make a publication the main one; the previous main publication is kept as an ordinary one. Returns the previous one's new id. */
export function makeMain(projectId: string, pubId: string): { previous: string | null } {
  if (pubId === MAIN_PUB) throw bad('This is the main publication already.', 'MAIN_PUBLICATION');
  assertS1000dPublication(projectId);
  const file = publicationFile(projectId, pubId);
  const main = pmPath(projectId);
  const next = fs.readFileSync(file, 'utf8');
  const previous = fs.existsSync(main) ? store(projectId, newId(), fs.readFileSync(main, 'utf8')) : null;
  content.writeText(projectId, main, next);
  content.remove(projectId, file);
  fs.rmSync(publicationPdf(projectId, pubId), { force: true });
  return { previous };
}

/** What a build of one publication reads: its file, the name the engine expects it under, and the project-relative module files. */
export function buildInputs(projectId: string, pubId: string): { file: string; pmRelPath: string; modules: string[] } {
  if (pubId === MAIN_PUB) throw new HttpError(400, 'The main publication is built on the Publication page.', 'MAIN_PUBLICATION');
  const file = publicationFile(projectId, pubId);
  const pj = readProjectJson(projectId);
  const csdb = csdbRel(pj).replace(/\/+$/, '');
  const modules = filesOf(parseModel(fs.readFileSync(file, 'utf8')).entries, listDms(projectId)).map((f) => `${csdb}/${f}`);
  if (!modules.length) throw bad('This publication has no data modules yet: add some before building it.', 'EMPTY_PM');
  return { file, pmRelPath: pmRel(pj), modules };
}
