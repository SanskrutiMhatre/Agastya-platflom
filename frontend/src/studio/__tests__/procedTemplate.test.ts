// A project's procedural template writes a data module that is valid against the official XSD of each issue; so does the empty one.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { schemaDir } from './schemaDir';
import { buildDataModule, defaultNewDmOptions } from '../core/templates';
import { emptyProcTemplate, type ProcTemplate } from '../core/procedTemplate';

const ISSUES = ['4-2', '5-0', '6', '7'].filter((i) => fs.existsSync(schemaDir(i)));
const full: ProcTemplate = {
  requiredConditions: ['Power off', 'Wheels chocked <both>'], supportEquipment: [{ name: 'Torque wrench', partNumber: 'TW-100', quantity: '1' }],
  supplies: [{ name: 'Grease & oil', partNumber: '', quantity: '2' }], spares: [{ name: 'Seal', partNumber: 'S-1', quantity: '4' }],
  warnings: ['Depressurize first.'], cautions: ['Do not overtighten.'], steps: [{ title: 'Remove', text: '', substeps: ['Loosen', 'Lift'] }, { title: '', text: 'Cap the lines.', substeps: [] }],
  closeConditions: ['Restore power'],
};

describe('procedural template', () => {
  for (const issue of ISSUES) for (const [name, t] of [['filled', full], ['empty', emptyProcTemplate()]] as const) {
    it(`${name}, issue ${issue}: valid against proced.xsd`, () => {
      const xml = buildDataModule({ ...defaultNewDmOptions('proced', issue), procTemplate: t });
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-')); const f = path.join(dir, 'dm.xml'); fs.writeFileSync(f, xml);
      const r = spawnSync('xmllint', ['--noout', '--schema', path.join(schemaDir(issue), 'proced.xsd'), f], { encoding: 'utf8' });
      expect(r.status === 0 ? '' : r.stderr).toBe('');
      if (name === 'filled') for (const s of ['Power off', 'TW-100', 'Depressurize first.', 'Loosen', 'Restore power', 'Grease &amp; oil']) expect(xml).toContain(s);
    });
  }
});
