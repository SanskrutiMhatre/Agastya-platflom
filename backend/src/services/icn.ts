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
import { bad } from './http';
import { csdbDir } from './csdb';
import { readProjectJson, mediaRel } from './projectRecord';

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
  for (const f of graphicFiles(projectId)) {
    const m = re.exec(f);
    if (m && m[1].toUpperCase() === p.originator) max = Math.max(max, Number(m[2]));
  }
  if (max >= 99999) throw bad('Every ICN unique identifier of this originator is used.', 'ICN_FULL');
  const sequence = String(max + 1).padStart(5, '0');
  const icn = p.method === 'cage' ? `ICN-${p.originator}-${sequence}-${p.issue}-${p.security}`
    : `ICN-${p.mic}-${p.sdc}-${p.system}${p.subSystem}${p.subSubSystem}${p.assy}-${p.rpc}-${p.originator}-${sequence}-${p.variant}-${p.issue}-${p.security}`;
  return { icn, sequence };
}

/** What stands against using an ICN the author wrote. */
export function checkIcn(projectId: string, raw: unknown): { icn: string; problem: string | null; usedBy: string | null } {
  const icn = String(raw ?? '').trim().toUpperCase();
  return { icn, problem: icnProblem(icn), usedBy: icn ? icnHolder(projectId, icn) : null };
}
