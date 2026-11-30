// Adding one publication module (PMC) into another (owner's request of 2026-11-30). The added publication becomes a chapter of this one, named after its
// title, holding its own chapters and modules, so its content is printed with the book. It comes from another S1000D project of this workspace (the data
// modules it names, and their illustrations, are copied here; a module this project already holds is used as it is) or from an uploaded PMC file (its
// modules must already be in this project; the ones that are not are reported). The copies are ordinary modules of this project: they do not follow later
// changes in the project they came from.

import fs from 'fs';
import path from 'path';
import { vendor } from '../config';
import { projectDirFor, content } from '../context';
import { bad, conflict } from './http';
import { createDm } from './csdb';
import { identityKey, listDms } from './csdbIndex';
import { checkXmlSafetyOf } from './csdbGuard';
import { parseModel, pmFileHash, publicationSources, readPm, writePm, explore, type PmEntry } from './pm';
import { readProjectJson, csdbRel, mediaRel, pmRel } from './projects';
import { assertS1000dPublication } from './projectRecord';
type Actor = Parameters<typeof createDm>[3];

const { dmCodeString } = vendor('engine/resolveDmRefs');

export interface IncludeResult {
  title: string;
  /** Data modules referenced by the added publication. */
  references: number;
  /** Files copied from the source project. */
  modulesCopied: string[]; graphicsCopied: string[];
  /** What could not be copied, in words. */
  notes: string[];
  /** References this project still has no data module for: nothing is printed for them. */
  missingModules: string[];
  hash: string;
}

type Source = { projectId: string } | { text: string };

const decode = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const countRefs = (list: PmEntry[]): number => list.reduce((n, e) => n + (e.type === 'folder' ? countRefs(e.children ?? []) : e.type === 'pmRef' ? 0 : 1), 0);
const codesOf = (list: PmEntry[], out: string[] = []): string[] => {
  for (const e of list) {
    if (e.type === 'folder') codesOf(e.children ?? [], out);
    else if (e.type === 'dm' && e.dmCode) out.push(dmCodeString(e.dmCode, e.identExtension ?? null));
    else if (e.type === 'include' && e.href) out.push(String(e.href));
  }
  return out;
};

/** The pictures a module names: its entity files and its ICN identifiers (lower case, without extension). */
function picturesOf(xml: string): Set<string> {
  const names = new Set<string>();
  for (const m of xml.matchAll(/infoEntityIdent\s*=\s*"([^"]+)"/g)) names.add(m[1].toLowerCase());
  for (const m of xml.matchAll(/<!ENTITY\s+\S+\s+SYSTEM\s+"([^"]+)"/g)) names.add(path.posix.basename(m[1]).replace(/\.[^.]*$/, '').toLowerCase());
  return names;
}

async function copyModules(projectId: string, sourceId: string, actor: Actor, out: IncludeResult): Promise<void> {
  const from = projectDirFor(sourceId); const fromPj = readProjectJson(sourceId); const toPj = readProjectJson(projectId);
  const sourceDms = new Map(listDms(sourceId).map((d) => [`${csdbRel(fromPj)}/${d.file}`, d]));
  const held = new Set(listDms(projectId).map(identityKey));
  const pictures = new Set<string>();
  for (const rel of publicationSources(sourceId)) {
    const dm = sourceDms.get(rel);
    if (!dm) continue;                                              // the PM itself and the front-matter files
    const xml = content.readText(sourceId, path.join(from, rel));
    for (const n of picturesOf(xml)) pictures.add(n);
    if (held.has(identityKey(dm))) continue;
    try { await createDm(projectId, dm.file, xml, actor, true); out.modulesCopied.push(dm.file); held.add(identityKey(dm)); }
    catch (e) { out.notes.push(`${dm.file} was not copied: ${(e as Error).message}`); }
  }
  for (const [fromRel, toRel] of [[csdbRel(fromPj), csdbRel(toPj)], [mediaRel(fromPj), mediaRel(toPj)]]) {
    const dir = path.join(from, fromRel);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!f.isFile() || /\.xml$/i.test(f.name) || !pictures.has(f.name.replace(/\.[^.]*$/, '').toLowerCase())) continue;
      const target = path.join(projectDirFor(projectId), toRel, f.name);
      if (fs.existsSync(target)) continue;                          // this project's own picture of that name wins
      fs.mkdirSync(path.dirname(target), { recursive: true });
      content.writeBuffer(projectId, target, fs.readFileSync(path.join(dir, f.name)));
      out.graphicsCopied.push(f.name);
    }
  }
}

/** Add `source`'s publication to the end of this project's publication. `baseHash`: the version of this publication the caller loaded ('new' when none). */
export async function includePublication(projectId: string, source: Source, actor: Actor, baseHash?: string): Promise<IncludeResult> {
  assertS1000dPublication(projectId);
  let text: string;
  if ('projectId' in source) {
    if (source.projectId === projectId) throw bad('A publication cannot be added into itself.', 'SAME_PUBLICATION');
    assertS1000dPublication(source.projectId);
    const abs = path.join(projectDirFor(source.projectId), pmRel(readProjectJson(source.projectId)));
    if (!fs.existsSync(abs)) throw bad('That project has no publication module yet.', 'NO_PM');
    text = content.readText(source.projectId, abs);
  } else {
    text = source.text;
    checkXmlSafetyOf(text);
  }
  if (!/<pm[\s>]/.test(text)) throw bad('That is not a publication module (no <pm> root element).', 'NOT_A_PM');
  const model = parseModel(text);
  if (!model.entries.length) throw bad('That publication module has no entries.', 'EMPTY_PM');
  // checked before anything is copied; writePm checks it again at the moment of writing
  const current = fs.existsSync(path.join(projectDirFor(projectId), pmRel(readProjectJson(projectId)))) ? pmFileHash(projectId) : null;
  if (current !== null && baseHash !== undefined && current !== baseHash) throw conflict('The publication was changed by someone else since you opened it. Reload it to see their changes.', 'EDIT_CONFLICT', { currentHash: current });

  const title = decode(/<pmTitle[^>]*>([\s\S]*?)<\/pmTitle>/.exec(text)?.[1] ?? '').replace(/<[^>]+>/g, '').trim() || 'Publication';
  const out: IncludeResult = { title, references: countRefs(model.entries), modulesCopied: [], graphicsCopied: [], notes: [], missingModules: [], hash: '' };
  if ('projectId' in source) await copyModules(projectId, source.projectId, actor, out);

  const mine = readPm(projectId);
  const folder: PmEntry = { type: 'folder', title, children: structuredClone(model.entries) };
  out.hash = writePm(projectId, { meta: mine.meta, entries: [...mine.entries, folder] }, false, baseHash === 'new' ? undefined : baseHash).hash;
  const added = new Set(codesOf(model.entries).map((c) => c.toLowerCase()));
  out.missingModules = explore(projectId).missing.filter((m) => added.has(m.toLowerCase()));
  return out;
}
