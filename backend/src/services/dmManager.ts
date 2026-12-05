// The Data Module Manager of an S1000D project: one list of every data module with where it sits (SNS structure), its labels (which
// manuals it belongs to) and the publications that contain it. Labels and additional SNS structures are the project's own; a module is
// reused by labelling or referencing it, never by copying it.

import crypto from 'crypto';
import { bad, conflict, forbidden, notFound } from './http';
import { listDms, type DmSummary } from './csdb';
import { listProjectSns, normalisePath, parseImport, presetEntries } from './sns';
import { canSeeSet, readManager, writeManager, type Actor, type Label, type LabelColor, type ManagerData, type SnsNodeLite, type SnsSet } from './dmManagerStore';
import { publicationIndex } from './publications';

export type { Actor };
export { canSeeSet };
export const canChangeSet = (s: SnsSet, who: Actor): boolean => who.manage || (!!s.ownerId && s.ownerId === who.id);
export const visibleSets = (data: ManagerData, who: Actor): SnsSet[] => data.snsSets.filter((s) => canSeeSet(s, who));

/** The structure with this id, for someone who may see it; a structure they may not see does not exist for them. */
function setFor(data: ManagerData, setId: string, who: Actor, change = false): SnsSet {
  const set = data.snsSets.find((s) => s.id === setId);
  if (!set || !canSeeSet(set, who)) throw notFound('No such SNS structure.');
  if (change && !canChangeSet(set, who)) throw forbidden('This structure is shared by the project: only a Project Manager, owner or administrator changes it.');
  return set;
}

export const setView = (s: SnsSet, who: Actor) => ({ id: s.id, name: s.name, description: s.description, nodes: s.nodes, ownerName: s.ownerName ?? '', shared: !s.ownerId || !!s.shared, mine: s.ownerId === who.id, editable: canChangeSet(s, who) });

const COLORS: LabelColor[] = ['accent', 'info', 'success', 'warning', 'danger'];
const id = () => crypto.randomBytes(6).toString('hex');
const name = (v: unknown, what: string, max = 80): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) throw bad(`${what} is required.`);
  if (s.length > max) throw bad(`${what} may be at most ${max} characters.`);
  return s;
};

/** The paths of a module's code in an SNS: system, system/subsystem, system/subsystem/assembly. */
const pathsOf = (d: DmSummary): string[] => {
  const a = d.dmCodeAttrs ?? {}; const sys = a.systemCode ?? ''; const sub = `${a.subSystemCode ?? ''}${a.subSubSystemCode ?? ''}`;
  return [sys, `${sys}/${sub}`, `${sys}/${sub}/${a.assyCode ?? ''}`];
};
export const MAIN_SET = 'project';

/** The structure a module belongs to: the one chosen for it, else the first that holds its system and subsystem (the project's SNS first). */
function setOf(d: DmSummary, data: ManagerData, main: SnsNodeLite[]): string | null {
  const chosen = data.dmSns[d.dmc];
  if (chosen && (chosen === MAIN_SET || data.snsSets.some((s) => s.id === chosen))) return chosen;
  const [sys, sub] = pathsOf(d);
  const all: Array<[string, SnsNodeLite[]]> = [[MAIN_SET, main], ...data.snsSets.map((s): [string, SnsNodeLite[]] => [s.id, s.nodes])];
  return (all.find(([, n]) => n.some((x) => x.path === sub)) ?? all.find(([, n]) => n.some((x) => x.path === sys)))?.[0] ?? null;
}

/** The titles of a module's code in a structure: "system / subsystem / assembly", as far as the structure names them. */
const titlesIn = (d: DmSummary, nodes: SnsNodeLite[]): string => pathsOf(d).map((p) => nodes.find((n) => n.path === p)?.title ?? '').filter(Boolean).join(' / ');

export function overview(projectId: string, who: Actor) {
  const data = readManager(projectId);
  const main = listProjectSns(projectId).map(({ path, level, code, title }) => ({ path, level, code, title }));
  const pubs = publicationIndex(projectId);
  const seen = new Set([MAIN_SET, ...visibleSets(data, who).map((s) => s.id)]);
  const dms = listDms(projectId).map((d) => {
    const setId = setOf(d, data, main);
    const set = data.snsSets.find((s) => s.id === setId);
    return {
      file: d.file, dmc: d.dmc, techName: d.techName, infoName: d.infoName, issueNumber: d.issueNumber, inWork: d.inWork, schema: d.schema, code: d.dmCodeAttrs,
      snsSet: setId, snsChosen: !!data.dmSns[d.dmc], snsTitle: titlesIn(d, set?.nodes ?? (setId === MAIN_SET ? main : [])),
      // a module numbered from a structure this person may not see: they are told whose it is and read its titles, nothing more
      snsPrivate: setId && !seen.has(setId) ? { name: set?.name ?? '', owner: set?.ownerName ?? '' } : null,
      labels: (data.assigned[d.dmc] ?? []).filter((l) => data.labels.some((x) => x.id === l)),
      publications: pubs.filter((p) => p.files.includes(d.file)).map((p) => p.id),
    };
  });
  return {
    dms, labels: data.labels.map((l) => ({ ...l, count: dms.filter((d) => d.labels.includes(l.id)).length })),
    snsSets: [{ id: MAIN_SET, name: 'Project SNS', description: 'The numbering of the S1000D configuration.', nodes: main, ownerName: '', shared: true, mine: false, editable: who.manage }, ...visibleSets(data, who).map((s) => setView(s, who))],
    publications: pubs.map(({ id: pid, title, main: isMain }) => ({ id: pid, title, main: isMain })),
  };
}

// ── labels ───────────────────────────────────────────────────────────────
function labelOf(data: ManagerData, body: Record<string, unknown>, self?: string): Omit<Label, 'id'> {
  const n = name(body.name, 'The label name', 60);
  if (data.labels.some((l) => l.id !== self && l.name.toLowerCase() === n.toLowerCase())) throw conflict(`There is already a label "${n}".`, 'DUPLICATE');
  const color = COLORS.includes(body.color as LabelColor) ? body.color as LabelColor : 'accent';
  return { name: n, color };
}
export function createLabel(projectId: string, body: Record<string, unknown>): Label {
  const data = readManager(projectId);
  if (data.labels.length >= 100) throw bad('A project holds at most 100 labels.');
  const label = { id: id(), ...labelOf(data, body) };
  data.labels.push(label); writeManager(projectId, data);
  return label;
}
export function updateLabel(projectId: string, labelId: string, body: Record<string, unknown>): Label {
  const data = readManager(projectId);
  const l = data.labels.find((x) => x.id === labelId);
  if (!l) throw notFound('No such label.');
  Object.assign(l, labelOf(data, { name: body.name ?? l.name, color: body.color ?? l.color }, labelId));
  writeManager(projectId, data);
  return l;
}
export function deleteLabel(projectId: string, labelId: string): void {
  const data = readManager(projectId);
  if (!data.labels.some((x) => x.id === labelId)) throw notFound('No such label.');
  data.labels = data.labels.filter((x) => x.id !== labelId);
  for (const k of Object.keys(data.assigned)) { data.assigned[k] = data.assigned[k].filter((x) => x !== labelId); if (!data.assigned[k].length) delete data.assigned[k]; }
  writeManager(projectId, data);
}

/** The data module codes a request names, each one a module of the project. */
function known(projectId: string, v: unknown): string[] {
  if (!Array.isArray(v) || !v.length) throw bad('dmcs: the data module codes to change.');
  const have = new Set(listDms(projectId).map((d) => d.dmc));
  const out = [...new Set(v.map(String))];
  const missing = out.filter((c) => !have.has(c));
  if (missing.length) throw bad(`Not a data module of this project: ${missing.slice(0, 3).join(', ')}.`, 'NO_SUCH_DM');
  return out;
}

export function assertSnsSet(projectId: string, setId: string, who: Actor): void {
  if (setId !== MAIN_SET && !visibleSets(readManager(projectId), who).some((s) => s.id === setId)) throw bad('No such SNS structure.', 'NO_SUCH_SET');
}

/** Add and remove labels on several modules, and/or set their SNS structure ('' = decide from the code again). */
export function assign(projectId: string, body: Record<string, unknown>, who: Actor): { changed: number } {
  const data = readManager(projectId);
  const dmcs = known(projectId, body.dmcs);
  const ids = (v: unknown): string[] => {
    const list = Array.isArray(v) ? v.map(String) : [];
    const bogus = list.find((x) => !data.labels.some((l) => l.id === x));
    if (bogus) throw bad('No such label.', 'NO_SUCH_LABEL');
    return list;
  };
  const add = ids(body.add); const remove = ids(body.remove);
  const set = body.snsSet === undefined ? undefined : String(body.snsSet);
  if (set) assertSnsSet(projectId, set, who);
  for (const c of dmcs) {
    const next = [...new Set([...(data.assigned[c] ?? []), ...add])].filter((x) => !remove.includes(x));
    if (next.length) data.assigned[c] = next; else delete data.assigned[c];
    if (set === '') delete data.dmSns[c]; else if (set !== undefined) data.dmSns[c] = set;
  }
  writeManager(projectId, data);
  return { changed: dmcs.length };
}

// ── additional SNS structures ────────────────────────────────────────────
function cleanNodes(raw: Array<{ path: string; title: string }>): SnsNodeLite[] {
  const out = new Map<string, SnsNodeLite>();
  for (const n of raw) {
    const p = normalisePath(n.path);
    out.set(p.path, { path: p.path, level: p.level, code: p.codes[p.level - 1], title: String(n.title ?? '').trim().slice(0, 300) });
  }
  const nodes = [...out.values()].sort((a, b) => a.path.localeCompare(b.path));
  const orphan = nodes.find((n) => n.level > 1 && !out.has(n.path.slice(0, n.path.lastIndexOf('/'))));
  if (orphan) throw bad(`${orphan.path} has no parent in this structure: add the level above it first.`, 'NO_PARENT');
  if (nodes.length > 5000) throw bad('An SNS structure holds at most 5000 entries.');
  return nodes;
}
function imported(body: Record<string, unknown>): Array<{ path: string; title: string }> {
  const r = parseImport(body.format === 'json' ? 'json' : 'csv', String(body.text ?? ''));
  if (r.errors.length) throw bad(`The SNS was not imported: ${r.errors.slice(0, 3).map((e) => `${e.line}: ${e.message}`).join('; ')}`, 'BAD_SNS_FILE');
  return r.nodes;
}
/** The entries of a preset as a structure holds them: those whose parent is there too. */
function fromPreset(presetId: string): SnsNodeLite[] {
  const { take } = presetEntries(presetId);
  const paths = new Set(take.map((n) => normalisePath(n.path).path));
  return cleanNodes(take.filter((n) => { const p = normalisePath(n.path); return p.level === 1 || paths.has(p.path.slice(0, p.path.lastIndexOf('/'))); }));
}

/**
 * A new structure: empty, imported from CSV/JSON text, copied from a preset, the project's SNS or another structure.
 * `dryRun` checks and answers what would be created, writing nothing.
 */
export function createSet(projectId: string, body: Record<string, unknown>, who: Actor): SnsSet {
  const data = readManager(projectId);
  if (data.snsSets.length >= 200) throw bad('A project holds at most 200 additional SNS structures.');
  if (!who.manage && data.snsSets.filter((s) => s.ownerId === who.id).length >= 30) throw bad('You hold 30 structures of your own in this project: delete one first.');
  const n = name(body.name, 'The structure name');
  if (n.toLowerCase() === 'project sns' || visibleSets(data, who).some((s) => s.name.toLowerCase() === n.toLowerCase())) throw conflict(`There is already a structure "${n}".`, 'DUPLICATE');
  let nodes: SnsNodeLite[] = [];
  if (typeof body.text === 'string' && body.text.trim()) nodes = cleanNodes(imported(body));
  else if (body.presetId) nodes = fromPreset(String(body.presetId));
  else if (body.copyOf === MAIN_SET) nodes = cleanNodes(listProjectSns(projectId));
  else if (body.copyOf) {
    nodes = setFor(data, String(body.copyOf), who).nodes.map((x) => ({ ...x }));
  }
  const set: SnsSet = { id: id(), name: n, description: typeof body.description === 'string' ? body.description.trim().slice(0, 300) : '', nodes, ownerId: who.id, ownerName: who.name, shared: who.manage, createdAt: new Date().toISOString() };
  if (body.dryRun === true) return set;
  data.snsSets.push(set); writeManager(projectId, data);
  return set;
}

/** An entry that data modules of this structure are numbered from stays: removing it (or changing its code) would leave them outside it. */
function assertUnused(projectId: string, data: ManagerData, set: SnsSet, next: SnsNodeLite[]): void {
  const kept = new Set(next.map((x) => x.path));
  const gone = set.nodes.filter((x) => !kept.has(x.path));
  if (!gone.length) return;
  const main = listProjectSns(projectId);
  const mine = listDms(projectId).filter((d) => setOf(d, data, main) === set.id);
  for (const g of gone) {
    const used = mine.filter((d) => pathsOf(d)[g.level - 1] === g.path).length;
    if (used) throw conflict(`${g.path} is used by ${used} data module${used === 1 ? '' : 's'} of this structure. Associate them with another structure first.`, 'IN_USE');
  }
}

/** Rename, describe, replace the entries, or merge an imported file into a structure (`dryRun`: answer the result, write nothing). */
export function updateSet(projectId: string, setId: string, body: Record<string, unknown>, who: Actor): SnsSet {
  const data = readManager(projectId);
  const set = setFor(data, setId, who, true);
  if (body.name !== undefined) {
    const n = name(body.name, 'The structure name');
    if (n.toLowerCase() === 'project sns' || visibleSets(data, who).some((s) => s !== set && s.name.toLowerCase() === n.toLowerCase())) throw conflict(`There is already a structure "${n}".`, 'DUPLICATE');
    set.name = n;
  }
  // a Project Manager may offer an author's structure to everyone, or take it back
  if (body.shared !== undefined) {
    if (!who.manage) throw forbidden('Only a Project Manager, owner or administrator shares a structure with the project.');
    set.shared = body.shared === true;
  }
  if (body.description !== undefined) set.description = String(body.description).trim().slice(0, 300);
  let next: SnsNodeLite[] | null = null;
  if (Array.isArray(body.nodes)) next = cleanNodes(body.nodes as Array<{ path: string; title: string }>);
  else if (typeof body.text === 'string' && body.text.trim()) next = cleanNodes([...set.nodes, ...imported(body)]);
  if (next) { assertUnused(projectId, data, set, next); set.nodes = next; }
  if (body.dryRun === true) return set;
  writeManager(projectId, data);
  return set;
}
export function deleteSet(projectId: string, setId: string, who: Actor): void {
  const data = readManager(projectId);
  setFor(data, setId, who, true);
  data.snsSets = data.snsSets.filter((s) => s.id !== setId);
  for (const [k, v] of Object.entries(data.dmSns)) if (v === setId) delete data.dmSns[k];
  writeManager(projectId, data);
}
