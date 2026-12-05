// The project's procedural data module template: what a NEW procedural data module starts with. The structure is S1000D's (preliminary
// requirements with required conditions, support equipment, consumables/materials/expendables, safety conditions; procedure steps;
// requirements after job completion); the project chooses the content of each.

import fs from 'fs';
import path from 'path';
import { content, projectDirFor } from '../context';
import { bad } from './http';
import { PROCED_FILE } from './dmManagerStore';
import { wellFormedError } from './wellFormed';

export interface Item { name: string; partNumber: string; quantity: string }
export interface Step { title: string; text: string; substeps: string[] }
export interface ProcedTemplate {
  requiredConditions: string[]; supportEquipment: Item[]; supplies: Item[]; spares: Item[];
  warnings: string[]; cautions: string[]; steps: Step[]; closeConditions: string[];
  /** a whole <procedure> kept from the editor, and the issue it was written in */
  procedureXml?: string; issue?: string;
}

const MAX_PROCEDURE = 300_000;
/** A <procedure> element kept from the editor: well-formed, that element alone, no declarations or entities of its own. */
function procedureXml(v: unknown): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) throw bad('The procedure to keep is empty.', 'BAD_TEMPLATE');
  if (s.length > MAX_PROCEDURE) throw bad('The procedure is too large to be a starting structure.', 'BAD_TEMPLATE');
  if (/<!DOCTYPE|<!ENTITY|<\?xml/i.test(s) || !/^<procedure[\s/>]/.test(s) || !s.endsWith('</procedure>')) throw bad('A starting structure is one <procedure> element.', 'BAD_TEMPLATE');
  const problem = wellFormedError(s);
  if (problem) throw bad(`The procedure is not well-formed XML: ${problem}`, 'BAD_TEMPLATE');
  return s;
}

const text = (v: unknown, what: string, max = 500): string => {
  if (v !== undefined && typeof v !== 'string') throw bad(`${what} is text.`);
  const s = String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if (s.length > max) throw bad(`${what} may be at most ${max} characters.`);
  return s;
};
function list<T>(v: unknown, what: string, one: (x: unknown) => T | null): T[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > 100) throw bad(`${what} is a list of at most 100 entries.`);
  return v.map(one).filter((x): x is T => x !== null);
}
const lines = (v: unknown, what: string): string[] => list(v, what, (x) => text(x, what, 2000) || null);
const items = (v: unknown, what: string): Item[] => list(v, what, (x) => {
  const o = (x ?? {}) as Record<string, unknown>;
  const name = text(o.name, `${what}: name`);
  return name ? { name, partNumber: text(o.partNumber, `${what}: part number`, 32), quantity: text(o.quantity, `${what}: quantity`, 8) || '1' } : null;
});

export function checkTemplate(v: unknown): ProcedTemplate {
  const o = (v ?? {}) as Record<string, unknown>;
  return {
    requiredConditions: lines(o.requiredConditions, 'Required conditions'), supportEquipment: items(o.supportEquipment, 'Support equipment'),
    supplies: items(o.supplies, 'Consumables, materials and expendables'), spares: items(o.spares, 'Spares'),
    warnings: lines(o.warnings, 'Warnings'), cautions: lines(o.cautions, 'Cautions'),
    steps: list(o.steps, 'Procedure steps', (x) => {
      const s = (x ?? {}) as Record<string, unknown>;
      const step = { title: text(s.title, 'Step title'), text: text(s.text, 'Step text', 4000), substeps: lines(s.substeps, 'Sub-steps') };
      return step.title || step.text || step.substeps.length ? step : null;
    }),
    closeConditions: lines(o.closeConditions, 'Requirements after job completion'),
    ...(o.procedureXml === undefined ? {} : { procedureXml: procedureXml(o.procedureXml), issue: text(o.issue, 'S1000D issue', 8) }),
  };
}

export function readTemplate(projectId: string): ProcedTemplate | null {
  try { return checkTemplate(JSON.parse(fs.readFileSync(path.join(projectDirFor(projectId), PROCED_FILE), 'utf8'))); }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
}
/** `null` returns the project to the product's own template. */
export function writeTemplate(projectId: string, v: unknown): ProcedTemplate | null {
  const file = path.join(projectDirFor(projectId), PROCED_FILE);
  if (v === null) { if (fs.existsSync(file)) content.remove(projectId, file); return null; }
  const t = checkTemplate(v);
  content.writeText(projectId, file, `${JSON.stringify(t, null, 2)}\n`);
  return t;
}
