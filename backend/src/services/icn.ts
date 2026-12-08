// Information control numbers (ICN, S1000D Chap 4.4), in both codings the default BREX of every issue accepts (rule BREX-S1-00142):
//   model identification code based
//     ICN-<model identification code>-<system difference code>-<SNS: system, sub-system, sub-sub-system, assembly>
//        -<responsible partner company code>-<originator CAGE>-<unique identifier>-<ICN variant code>-<issue number>-<security classification>
//     ICN-S1KSTUDIO-A-291000-A-00001-00001-A-001-01
//   CAGE code based
//     ICN-<originator CAGE>-<unique identifier>-<issue number>-<security classification>
//     ICN-00001-00001-001-01
// The unique identifier is the next one no graphic of the project uses under the same originator in that coding. One ICN names one
// picture in a project, whatever its file type.

import fs from 'fs';
import path from 'path';
import { projectDirFor } from '../context';
import { bad, forbidden, notFound } from './http';
import { csdbDir } from './csdb';
import { readProjectJson, mediaRel } from './projectRecord';
import { readManager, writeManager, type ReservedIcn } from './dmManagerStore';

export const MAX_RESERVE = 100;
const MAX_OPEN = 5000;

export type IcnMethod = 'mic' | 'cage';
export interface IcnParts { method: IcnMethod; mic: string; sdc: string; system: string; subSystem: string; subSubSystem: string; assy: string; rpc: string; originator: string; variant: string; issue: string; security: string }
type Field = Exclude<keyof IcnParts, 'method'>;

const RULES: Array<[Field, RegExp, string, boolean]> = [          // the last column: part of a CAGE code based ICN too
  ['mic', /^[A-Z0-9]{2,14}$/, 'Model identification code: 2 to 14 capital letters or digits.', false],
  ['sdc', /^[A-Z0-9]{1,4}$/, 'System difference code: 1 to 4 capital letters or digits.', false],
  ['system', /^[A-Z0-9]{2,3}$/, 'System code: 2 or 3 capital letters or digits.', false],
  ['subSystem', /^[A-Z0-9]$/, 'Sub-system code: 1 capital letter or digit.', false],
  ['subSubSystem', /^[A-Z0-9]$/, 'Sub-sub-system code: 1 capital letter or digit.', false],
  ['assy', /^(?:[A-Z0-9]{2}|[A-Z0-9]{4})$/, 'Assembly code: 2 or 4 capital letters or digits.', false],
  ['rpc', /^[A-Z0-9]$/, 'Responsible partner company code in an ICN: 1 capital letter or digit.', false],
  ['originator', /^[A-Z0-9]{5}$/, 'Originator: the 5-character CAGE code.', true],
  ['variant', /^[A-Z]$/, 'ICN variant code: 1 capital letter.', false],
  ['issue', /^\d{3}$/, 'Issue number: 3 digits.', true],
  ['security', /^\d{2}$/, 'Security classification: 2 digits.', true],
];

export function icnParts(v: Record<string, unknown>): IcnParts {
  const method: IcnMethod = v?.method === 'cage' ? 'cage' : 'mic';
  const out = { method } as IcnParts; const problems: string[] = [];
  for (const [k, re, why, both] of RULES) {
    const s = String(v?.[k] ?? '').trim().toUpperCase();
    if ((method === 'mic' || both) && !re.test(s)) problems.push(why);
    out[k] = s;
  }
  if (problems.length) throw bad(problems.join(' '), 'BAD_ICN');
  return out;
}

/** The pattern of the default BREX, anchored: what an ICN has to look like in every S1000D issue the platform offers. */
const ICN_PATTERN = /^(?:ICN-[A-Z0-9]{5}-[A-Z0-9]{5,10}-\d{3}-\d{2}|ICN-[A-Z0-9]{2,14}-[A-Z0-9]{1,4}-[A-Z0-9]{6,9}-[A-Z0-9]-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z]-\d{2,3}-\d{1,2})$/;
export const icnProblem = (icn: string): string | null => (ICN_PATTERN.test(icn) ? null
  : 'Not a valid S1000D ICN. Model identification code based: ICN-<model>-<system difference>-<SNS>-<partner>-<originator>-<unique identifier>-<variant>-<issue>-<security>; CAGE code based: ICN-<originator>-<unique identifier>-<issue>-<security>.');

/** Every picture and object file of the project that could carry an ICN. */
function graphicFiles(projectId: string): string[] {
  const dirs = [csdbDir(projectId), path.join(projectDirFor(projectId), mediaRel(readProjectJson(projectId)))];
  return dirs.flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d) : [])).filter((f) => /^ICN-/i.test(f) && !/\.xml$/i.test(f));
}

/** The file already carrying this ICN (any file type, letter case ignored), or null. */
export function icnHolder(projectId: string, icn: string): string | null {
  const want = icn.toLowerCase();
  return graphicFiles(projectId).find((f) => f.replace(/\.[^.]+$/, '').toLowerCase() === want) ?? null;
}

const MIC_SEQ = /^ICN-[A-Z0-9]{2,14}-[A-Z0-9]{1,4}-[A-Z0-9]{6,9}-[A-Z0-9]-([A-Z0-9]{5})-(\d{5})-[A-Z]-\d{2,3}-\d{1,2}\./i;
const CAGE_SEQ = /^ICN-([A-Z0-9]{5})-(\d{5,10})-\d{3}-\d{2}\./i;

/** The next ICN (without file extension) for these parts. */
export function nextIcn(projectId: string, p: IcnParts): { icn: string; sequence: string } {
  const re = p.method === 'cage' ? CAGE_SEQ : MIC_SEQ; let max = 0;
  // a number set aside for a picture still to come is taken, like one a picture carries
  for (const f of [...graphicFiles(projectId), ...readManager(projectId).reserved.map((r) => `${r.icn}.x`)]) {
    const m = re.exec(f);
    if (m && m[1].toUpperCase() === p.originator) max = Math.max(max, Number(m[2]));
  }
  if (max >= 99999) throw bad('Every ICN unique identifier of this originator is used.', 'ICN_FULL');
  const sequence = String(max + 1).padStart(5, '0');
  const icn = p.method === 'cage' ? `ICN-${p.originator}-${sequence}-${p.issue}-${p.security}`
    : `ICN-${p.mic}-${p.sdc}-${p.system}${p.subSystem}${p.subSubSystem}${p.assy}-${p.rpc}-${p.originator}-${sequence}-${p.variant}-${p.issue}-${p.security}`;
  return { icn, sequence };
}

export const reservationOf = (projectId: string, icn: string): ReservedIcn | null => readManager(projectId).reserved.find((r) => r.icn.toLowerCase() === icn.toLowerCase()) ?? null;

/** What stands against using an ICN the author wrote. `reserved`: it is set aside and waits for its picture, which may be added under it. */
export function checkIcn(projectId: string, raw: unknown): { icn: string; problem: string | null; usedBy: string | null; reserved: boolean } {
  const icn = String(raw ?? '').trim().toUpperCase();
  return { icn, problem: icnProblem(icn), usedBy: icn ? icnHolder(projectId, icn) : null, reserved: !!icn && !!reservationOf(projectId, icn) };
}

/** Set aside the next `quantity` ICNs for these parts. All or none. */
export function reserveIcns(projectId: string, parts: IcnParts, quantity: unknown, meta: { setId: string; path: string; note: string; /** one title per number, in order; a number without one has none */ titles?: string[] }, who: { id: string; name: string }): ReservedIcn[] {
  const n = Number(quantity);
  if (!Number.isInteger(n) || n < 1 || n > MAX_RESERVE) throw bad(`The quantity is a whole number from 1 to ${MAX_RESERVE}.`, 'BAD_QUANTITY');
  const data = readManager(projectId);
  if (data.reserved.length + n > MAX_OPEN) throw bad(`A project holds at most ${MAX_OPEN} reserved ICNs without a picture: release some first.`, 'ICN_FULL');
  const first = nextIcn(projectId, parts);
  const start = Number(first.sequence);
  if (start + n - 1 > 99999) throw bad('This originator does not have that many unique identifiers left.', 'ICN_FULL');
  const at = new Date().toISOString();
  const made: ReservedIcn[] = [];
  for (let i = 0; i < n; i++) {
    const icn = first.icn.replace(`-${first.sequence}-`, `-${String(start + i).padStart(5, '0')}-`);
    if (icnHolder(projectId, icn)) throw bad(`${icn} is already used.`, 'DUPLICATE');
    const title = String(meta.titles?.[i] ?? '').trim().slice(0, 120);
    made.push({ icn, setId: meta.setId.slice(0, 40), path: meta.path.slice(0, 20), note: meta.note.slice(0, 200), ...(title ? { title } : {}), byId: who.id, byName: who.name, at });
  }
  data.reserved.push(...made);
  writeManager(projectId, data);
  return made;
}

export const listReserved = (projectId: string): ReservedIcn[] => readManager(projectId).reserved;

/** Give numbers back (those that never got a picture). An author gives back their own; `manage` any. */
export function releaseIcns(projectId: string, icns: string[], who: { id: string; manage: boolean }): number {
  const data = readManager(projectId);
  const want = new Set(icns.map((s) => s.toLowerCase()));
  const hit = data.reserved.filter((r) => want.has(r.icn.toLowerCase()));
  if (!hit.length) throw notFound('No such reserved ICN.');
  if (!who.manage && hit.some((r) => r.byId !== who.id)) throw forbidden('An ICN someone else reserved is released by them, a Project Manager or an administrator.');
  data.reserved = data.reserved.filter((r) => !hit.includes(r));
  writeManager(projectId, data);
  return hit.length;
}

const stemOf = (icn: string): string => icn.replace(/\.[^.]+$/, '').toLowerCase();
const cleanTitle = (t: unknown): string => String(t ?? '').trim().slice(0, 120);

/** The titles of the project's pictures, by ICN (lower case, no extension). */
export const icnTitles = (projectId: string): Record<string, string> => readManager(projectId).icnTitles ?? {};

/**
 * Name (or rename) an ICN: a reserved number, or a picture the project already has. The one who reserved the number may; for a picture, anyone who
 * adds graphics; a Project Manager or administrator always. An empty title takes it away.
 */
export function setIcnTitle(projectId: string, icn: string, title: unknown, who: { id: string; manage: boolean }): { icn: string; title: string } {
  const data = readManager(projectId);
  const key = stemOf(String(icn ?? ''));
  const text = cleanTitle(title);
  const hit = data.reserved.find((r) => r.icn.toLowerCase() === key);
  if (hit) {
    if (!who.manage && hit.byId !== who.id) throw forbidden('A title is set by the one who reserved the number, a Project Manager or an administrator.');
    if (text) hit.title = text; else delete hit.title;
    writeManager(projectId, data);
    return { icn: hit.icn, title: text };
  }
  if (!key || !icnHolder(projectId, key)) throw notFound('No such ICN in this project.');
  const titles = { ...(data.icnTitles ?? {}) };
  if (text) titles[key] = text; else delete titles[key];
  data.icnTitles = titles;
  writeManager(projectId, data);
  return { icn: key.toUpperCase(), title: text };
}

/** A picture arrived under these ICNs (or they are symbols): reservations end, symbols are remembered. */
export function picturesStored(projectId: string, names: string[], symbol = false, given: Record<string, string> = {}): void {
  const stems = names.map((f) => f.replace(/\.[^.]+$/, '').toLowerCase()).filter((s) => s.startsWith('icn-'));
  if (!stems.length) return;
  const data = readManager(projectId);
  const left = data.reserved.filter((r) => !stems.includes(r.icn.toLowerCase()));
  const symbols = symbol ? [...new Set([...data.symbols, ...stems])] : data.symbols;
  // a title typed with the picture, or the one the number was reserved with, stays with the picture
  const titles = { ...(data.icnTitles ?? {}) };
  for (const stem of stems) {
    const t = cleanTitle(given[stem]) || data.reserved.find((r) => r.icn.toLowerCase() === stem)?.title || '';
    if (t) titles[stem] = t;
  }
  const titled = JSON.stringify(titles) !== JSON.stringify(data.icnTitles ?? {});
  if (left.length === data.reserved.length && symbols.length === data.symbols.length && !titled) return;
  data.reserved = left; data.symbols = symbols; data.icnTitles = titles;
  writeManager(projectId, data);
}
