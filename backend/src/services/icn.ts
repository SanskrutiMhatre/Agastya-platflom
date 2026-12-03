// Information control numbers built from the data module hierarchy (S1000D model identification based ICN):
//   ICN-<model>-<system difference>-<SNS: system, subsystem, sub-subsystem, assembly>-<RPC>-<originator>-<number>-<variant>-<issue>-<security>
//   ICN-S1KSTUDIO-A-291000-A-00001-00001-A-001-01
// The sequential number is the next one no graphic of the project uses under the same originator.

import fs from 'fs';
import { bad } from './http';
import { csdbDir } from './csdb';

export interface IcnParts { mic: string; sdc: string; system: string; subSystem: string; subSubSystem: string; assy: string; rpc: string; originator: string; variant: string; issue: string; security: string }

const RULES: Array<[keyof IcnParts, RegExp, string]> = [
  ['mic', /^[A-Z0-9]{2,14}$/, 'Model code: 2 to 14 capital letters or digits.'],
  ['sdc', /^[A-Z0-9]{1,4}$/, 'System difference code: 1 to 4 capital letters or digits.'],
  ['system', /^[A-Z0-9]{2,3}$/, 'System: 2 or 3 capital letters or digits.'],
  ['subSystem', /^[A-Z0-9]$/, 'Subsystem: 1 capital letter or digit.'],
  ['subSubSystem', /^[A-Z0-9]$/, 'Sub-subsystem: 1 capital letter or digit.'],
  ['assy', /^(?:[A-Z0-9]{2}|[A-Z0-9]{4})$/, 'Assembly: 2 or 4 capital letters or digits.'],
  ['rpc', /^[A-Z0-9]$/, 'Responsible partner company code in an ICN: 1 capital letter or digit.'],
  ['originator', /^[A-Z0-9]{5}$/, 'Originator: the 5-character CAGE code.'],
  ['variant', /^[A-Z]$/, 'Variant: 1 capital letter.'],
  ['issue', /^\d{3}$/, 'Issue: 3 digits.'],
  ['security', /^\d{2}$/, 'Security classification: 2 digits.'],
];

export function icnParts(v: Record<string, unknown>): IcnParts {
  const out = {} as IcnParts; const problems: string[] = [];
  for (const [k, re, why] of RULES) { const s = String(v?.[k] ?? '').trim().toUpperCase(); if (!re.test(s)) problems.push(why); out[k] = s; }
  if (problems.length) throw bad(problems.join(' '), 'BAD_ICN');
  return out;
}

const SEQ = /^ICN-.+-([A-Z0-9]{5})-(\d{5})-[A-Z]-\d{3}-\d{2}\.[A-Za-z0-9]+$/i;

/** The next ICN (without file extension) for this place in the hierarchy. */
export function nextIcn(projectId: string, p: IcnParts): { icn: string; sequence: string } {
  const dir = csdbDir(projectId); let max = 0;
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const m = SEQ.exec(f);
    if (m && m[1].toUpperCase() === p.originator) max = Math.max(max, Number(m[2]));
  }
  if (max >= 99999) throw bad('Every ICN number of this originator is used.', 'ICN_FULL');
  const sequence = String(max + 1).padStart(5, '0');
  return { icn: `ICN-${p.mic}-${p.sdc}-${p.system}${p.subSystem}${p.subSubSystem}${p.assy}-${p.rpc}-${p.originator}-${sequence}-${p.variant}-${p.issue}-${p.security}`, sequence };
}
