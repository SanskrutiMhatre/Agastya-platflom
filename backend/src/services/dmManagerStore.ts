// What the Data Module Manager keeps for a project, in plain files of the project folder (so it travels with a copy, an export and a
// backup, and needs no database change):
//   s1000d-manager.json   labels, which data modules carry them, the additional SNS structures, and explicit module -> structure choices
//   proced-template.json  the project's own starting content of a new procedural data module
// A data module is named by its data module code (without issue), so a new issue of it keeps its labels and structure.

import fs from 'fs';
import path from 'path';
import { content, projectDirFor } from '../context';

export interface SnsNodeLite { path: string; level: number; code: string; title: string }
export interface SnsSet { id: string; name: string; description: string; nodes: SnsNodeLite[] }
export interface Label { id: string; name: string; color: LabelColor }
export type LabelColor = 'accent' | 'info' | 'success' | 'warning' | 'danger';
export interface ManagerData { labels: Label[]; assigned: Record<string, string[]>; snsSets: SnsSet[]; dmSns: Record<string, string> }

export const MANAGER_FILE = 's1000d-manager.json';
export const PROCED_FILE = 'proced-template.json';

export function readManager(projectId: string): ManagerData {
  const empty: ManagerData = { labels: [], assigned: {}, snsSets: [], dmSns: {} };
  try { return { ...empty, ...JSON.parse(fs.readFileSync(path.join(projectDirFor(projectId), MANAGER_FILE), 'utf8')) as Partial<ManagerData> }; }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return empty; throw e; }
}
export function writeManager(projectId: string, d: ManagerData): void {
  content.writeText(projectId, path.join(projectDirFor(projectId), MANAGER_FILE), `${JSON.stringify(d, null, 2)}\n`);
}
