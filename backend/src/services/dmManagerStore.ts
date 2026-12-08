// What the Data Module Manager keeps for a project, in plain files of the project folder (so it travels with a copy, an export and a
// backup, and needs no database change):
//   s1000d-manager.json   labels, which data modules carry them, the additional SNS structures, and explicit module -> structure choices
//   proced-template.json  the project's own starting content of a new procedural data module
// A data module is named by its data module code (without issue), so a new issue of it keeps its labels and structure.

import fs from 'fs';
import path from 'path';
import { content, projectDirFor } from '../context';

export interface SnsNodeLite { path: string; level: number; code: string; title: string }
export interface SnsSet {
  id: string; name: string; description: string; nodes: SnsNodeLite[];
  /** who made it (owner request of 2026-12-04). A structure without an owner (made before ownership) or made by a Project Manager is `shared`. */
  ownerId?: string; ownerName?: string; shared?: boolean; createdAt?: string;
}
/** An information control number set aside for a picture that is still to come (owner request of 2026-12-04). */
export interface ReservedIcn { icn: string; setId: string; path: string; note: string; /** what the picture is called (its title), set when the number is reserved */ title?: string; byId: string; byName: string; at: string }
export interface Label { id: string; name: string; color: LabelColor }
export type LabelColor = 'accent' | 'info' | 'success' | 'warning' | 'danger';
export interface ManagerData {
  labels: Label[]; assigned: Record<string, string[]>; snsSets: SnsSet[]; dmSns: Record<string, string>; reserved: ReservedIcn[];
  /** ICNs (file names without extension, lower case) that are symbols: reusable icons, listed as such */
  symbols: string[];
  /** the title of a picture, by its ICN (lower case, no extension): kept after the picture arrives, when its reservation ends */
  icnTitles?: Record<string, string>;
}

/** Who is asking. `manage`: a Project Manager or owner of the project, or an administrator: sees and changes every structure. */
export interface Actor { id: string; name: string; manage: boolean }

/** An author sees the shared structures and their own; a Project Manager or administrator sees all. */
export const canSeeSet = (s: SnsSet, who: Actor): boolean => who.manage || !s.ownerId || !!s.shared || s.ownerId === who.id;

export const MANAGER_FILE = 's1000d-manager.json';
export const PROCED_FILE = 'proced-template.json';

export function readManager(projectId: string): ManagerData {
  const empty: ManagerData = { labels: [], assigned: {}, snsSets: [], dmSns: {}, reserved: [], symbols: [] };
  try { return { ...empty, ...JSON.parse(fs.readFileSync(path.join(projectDirFor(projectId), MANAGER_FILE), 'utf8')) as Partial<ManagerData> }; }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return empty; throw e; }
}
export function writeManager(projectId: string, d: ManagerData): void {
  content.writeText(projectId, path.join(projectDirFor(projectId), MANAGER_FILE), `${JSON.stringify(d, null, 2)}\n`);
}
