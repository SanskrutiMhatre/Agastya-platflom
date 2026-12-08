// The procedure editor (owner's request of 2026-12-04): what its buttons write is valid against the official XSD of every issue, the tables are
// drawn over the elements themselves, and what is kept as a project's starting structure starts a valid module.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { schemaDir } from './schemaDir';
import { gram } from './verify/lib';
import { buildDataModule, defaultNewDmOptions } from '../core/templates';
import { emptyProcTemplate } from '../core/procedTemplate';
import { addEntry, addField, completeCodes, insertOrdered, moveSibling, newEntry, removeEntry, templateOf } from '../core/procedureModel';
import { createSkeleton } from '../core/ops';
import { elementChildren } from '../core/xml';
import { Renderer } from '../view/render';
import { OPTIONAL_PRELIM, REQUIREMENT_SECTIONS, requirementSectionOf } from '../view/procedure';

const ISSUES = ['4-2', '5-0', '6', '7'].filter((i) => fs.existsSync(schemaDir(i)));
const moduleOf = (issue: string, extra: Record<string, unknown> = {}) => buildDataModule({ ...defaultNewDmOptions('proced', issue), ...extra });
const parse = (xml: string) => new DOMParser().parseFromString(xml.replace(/<!DOCTYPE[\s\S]*?(\]>|>)/, ''), 'application/xml');

function validate(issue: string, doc: Document): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pe-')); const f = path.join(dir, 'dm.xml');
  fs.writeFileSync(f, new XMLSerializer().serializeToString(doc));
  const r = spawnSync('xmllint', ['--noout', '--schema', path.join(schemaDir(issue), 'proced.xsd'), f], { encoding: 'utf8' });
  return r.status === 0 ? '' : String(r.stderr);
}

const defaults = (doc: Document) => ({ manufacturer: 'F6117', dmCode: doc.getElementsByTagName('dmCode')[0], pmCode: null });
const sections = (doc: Document) => Array.from(doc.getElementsByTagName('preliminaryRqmts')[0].children).filter((e) => e.nodeName in REQUIREMENT_SECTIONS);

describe('procedure editor', () => {
  for (const issue of ISSUES) {
    it(`issue ${issue}: every entry the buttons add is valid, with the parts added to it; removed again, the sections say "none"`, () => {
      const doc = parse(moduleOf(issue)); const g = gram(issue, 'proced');
      expect(validate(issue, doc)).toBe('');
      const all = [...sections(doc), doc.getElementsByTagName('closeRqmts')[0].getElementsByTagName('reqCondGroup')[0]];
      const made: Array<[Element, Element]> = [];
      for (const s of all) {
        const def = REQUIREMENT_SECTIONS[s.nodeName];
        for (const kind of def.items) {
          if (!g.has(kind.name)) continue;
          const entry = addEntry(s, newEntry(doc, kind.name, defaults(doc), (n) => createSkeleton(doc, g, n)), g);
          made.push([s, entry]);
          if (kind.withRemark || (def.columns.length === 4 && def.items.length === 1)) addField(entry, 'remarks', defaults(doc), g);   // the menu's two kinds: with the remark, and without
        }
        expect(s.getElementsByTagName(def.none).length).toBe(0);
      }
      const prelim = doc.getElementsByTagName('preliminaryRqmts')[0];
      for (const k of OPTIONAL_PRELIM) if (!prelim.getElementsByTagName(k.name).length) insertOrdered(prelim, completeCodes(createSkeleton(doc, g, k.name), defaults(doc)), g);
      expect(validate(issue, doc)).toBe('');
      const conditions = all[0].nodeName === 'reqCondGroup' ? all[0] : sections(doc)[0];
      const second = elementChildren(conditions)[1];
      expect(moveSibling(second, -1)).toBe(true);
      expect(elementChildren(conditions)[0]).toBe(second);
      expect(validate(issue, doc)).toBe('');
      for (const [s, entry] of made) removeEntry(s, entry);
      for (const s of all) expect(elementChildren(s).map((c) => c.nodeName)).toEqual([REQUIREMENT_SECTIONS[s.nodeName].none]);
      expect(validate(issue, doc)).toBe('');
    });

    it(`issue ${issue}: a structure kept from the editor starts a valid new module`, () => {
      const doc = parse(moduleOf(issue)); const g = gram(issue, 'proced');
      const spares = doc.getElementsByTagName('reqSpares')[0];
      const spare = addEntry(spares, newEntry(doc, 'spareDescr', defaults(doc), (n) => createSkeleton(doc, g, n)), g);
      spare.getElementsByTagName('name')[0].textContent = 'Kept seal';
      const kept = templateOf(doc.getElementsByTagName('procedure')[0]);
      const next = parse(moduleOf(issue, { procTemplate: { ...emptyProcTemplate(), procedureXml: kept.xml, issue } }));
      expect(next.getElementsByTagName('spareDescr')[0].textContent).toContain('Kept seal');
      expect(validate(issue, next)).toBe('');
    });
  }

  it('a structure kept in one issue starts a valid module of the others', () => {
    for (const from of ISSUES) {
      const doc = parse(moduleOf(from)); const g = gram(from, 'proced');
      for (const [section, kind] of [['reqSupportEquips', 'supportEquipDescr'], ['reqSupplies', 'supplyDescr'], ['reqSpares', 'spareDescr'], ['reqSafety', 'warning'], ['reqCondGroup', 'reqCondNoRef'], ['reqCondGroup', 'reqCondDm']]) {
        addEntry(doc.getElementsByTagName(section)[0], newEntry(doc, kind, defaults(doc), (n) => createSkeleton(doc, g, n)), g);
      }
      const kept = templateOf(doc.getElementsByTagName('procedure')[0]);
      for (const to of ISSUES) {
        const next = parse(moduleOf(to, { procTemplate: { ...emptyProcTemplate(), procedureXml: kept.xml, issue: from } }));
        expect(next.getElementsByTagName('supportEquipDescr').length, `${from} to ${to}`).toBe(1);
        expect(validate(to, next), `${from} to ${to}`).toBe('');
      }
    }
  });

  it('draws requirement tables over the elements, with their buttons; the Tags view stays as the elements are', () => {
    const doc = parse(moduleOf('4-2')); const g = gram('4-2', 'proced');
    const cond = doc.getElementsByTagName('preliminaryRqmts')[0].getElementsByTagName('reqCondGroup')[0];
    const entry = addEntry(cond, newEntry(doc, 'reqCondNoRef', defaults(doc), (n) => createSkeleton(doc, g, n)), g);
    const images = (() => null) as never;
    const r = new Renderer(doc, { grammar: g, showTags: false, images, identCollapsed: true, procControls: true });
    const view = r.renderDocument();
    expect(view.querySelectorAll('table.x-proc-table').length).toBeGreaterThanOrEqual(5);
    const text = r.domOf.get(entry.getElementsByTagName('reqCond')[0]) as HTMLElement;
    expect(text.classList.contains('x-proc-field')).toBe(true);
    expect(view.querySelector('[data-op="add"]')).not.toBeNull();
    expect(view.querySelector('[data-op="step-end"]')).not.toBeNull();
    expect(view.querySelector('.x-proc-end-bar')?.textContent).toContain('End of data module');
    expect(view.querySelector('[data-op="template-save"]')).toBeNull();
    expect(requirementSectionOf(entry)).toBe(cond);
    const tags = new Renderer(doc, { grammar: g, showTags: true, images, identCollapsed: false, procControls: true }).renderDocument();
    expect(tags.querySelector('.x-proc-table, .x-proc-btn')).toBeNull();
  });

  it('keeps no figure or reference into the module in a starting structure, and says so', () => {
    const doc = parse('<procedure><preliminaryRqmts/><mainProcedure><proceduralStep id="s1" applicRefId="a"><para>See <internalRef internalRefId="s1"/></para><figure><title>f</title></figure></proceduralStep></mainProcedure><closeRqmts/></procedure>');
    const t = templateOf(doc.documentElement);
    expect(t.xml).not.toMatch(/figure|internalRef|applicRefId/);
    expect(t.leftOut).toEqual(['figures and pictures', 'references inside this module']);
  });
});
