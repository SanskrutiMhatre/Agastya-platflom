// The illustrated parts catalogue as illustrations with their tables (owner's request of 2026-12-04): the pairing rule, the editing operations
// (valid against the official XSD of every issue) and what the Design view and the quick PDF draw.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { schemaDir } from './schemaDir';
import { gram } from './verify/lib';
import { buildDataModule, defaultNewDmOptions } from '../core/templates';
import { addPart, groupsOf, moveFigure, movePart, partProblems, partValues, removeFigure, removePart, setPart } from '../core/ipdModel';
import { createEl, elementChildren } from '../core/xml';
import { Renderer } from '../view/render';

const ISSUES = ['4-2', '5-0', '6', '7'].filter((i) => fs.existsSync(schemaDir(i)));
const parse = (xml: string) => new DOMParser().parseFromString(xml.replace(/<!DOCTYPE[\s\S]*?(\]>|>)/, ''), 'application/xml');
const ICNS = ['ICN-A', 'ICN-B', 'ICN-C'];

function validate(issue: string, doc: Document): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipd-')); const f = path.join(dir, 'dm.xml');
  const doctype = `<!DOCTYPE dmodule [<!NOTATION svg SYSTEM "svg">${ICNS.map((n) => `<!ENTITY ${n} SYSTEM "${n}.svg" NDATA svg>`).join('')}]>\n`;
  fs.writeFileSync(f, doctype + new XMLSerializer().serializeToString(doc.documentElement));
  const r = spawnSync('xmllint', ['--noout', '--schema', path.join(schemaDir(issue), 'ipd.xsd'), f], { encoding: 'utf8' });
  return r.status === 0 ? '' : String(r.stderr);
}

function figure(doc: Document, title: string, icn: string): Element {
  const f = createEl(doc, 'figure'); const t = createEl(doc, 'title'); t.textContent = title;
  const g = createEl(doc, 'graphic'); g.setAttribute('infoEntityIdent', icn); f.append(t, g); return f;
}
const names = (rows: Element[]) => rows.flatMap((r) => elementChildren(r).filter((c) => c.nodeName === 'itemSeqNumber').map((i) => partValues(i).name));

describe('illustrated parts catalogue', () => {
  for (const issue of ISSUES) {
    it(`issue ${issue}: figures and their parts are added, edited, moved and removed; the module stays valid`, () => {
      const doc = parse(buildDataModule({ ...defaultNewDmOptions('ipd', issue) }));
      const catalog = doc.getElementsByTagName('illustratedPartsCatalog')[0];
      const first = catalog.getElementsByTagName('catalogSeqNumber')[0];
      catalog.insertBefore(figure(doc, 'Pump', 'ICN-A'), first);
      expect(groupsOf(catalog).figures[0].rows).toHaveLength(1);           // one figure: its rows
      const bolt = addPart(catalog, 0, 'F6117');
      setPart(bolt, { item: '002', indenture: '2', variant: '00A', partNumber: 'BOLT-8', manufacturer: 'F6117', name: 'Bolt', quantity: '4', figureVariant: 'A', modelVersion: 'Mk 2', icy: 'Y1' });
      expect(partValues(bolt)).toMatchObject({ figureVariant: 'A', modelVersion: 'Mk 2', icy: 'Y1' });   // the sheet's columns survive a write and a read
      expect(validate(issue, doc)).toBe('');
      // a second illustration: the parts already there stay with the first
      catalog.insertBefore(figure(doc, 'Motor', 'ICN-B'), catalog.getElementsByTagName('catalogSeqNumber')[0]);
      const rotor = addPart(catalog, 1, 'F6117');
      setPart(rotor, { ...partValues(rotor), name: 'Rotor', partNumber: 'R-1' });
      let g = groupsOf(catalog);
      expect(g.figures.map((f) => f.rows.length)).toEqual([2, 1]);
      expect(partValues(rotor).item).toBe('001');
      expect(validate(issue, doc)).toBe('');
      expect(movePart(bolt, -1)).toBe(true);
      expect(movePart(rotor, -1)).toBe(false);
      expect(names(groupsOf(catalog).figures[0].rows)[0]).toBe('Bolt');
      // the figure moves with its table
      expect(moveFigure(g.figures[1].figure, -1)).toBe(true);
      g = groupsOf(catalog);
      expect(g.figures.map((f) => f.figure.textContent)).toEqual(['Motor', 'Pump']);
      expect(names(g.figures[0].rows)).toEqual(['Rotor']);
      expect(validate(issue, doc)).toBe('');
      // a third, then the first removed with its parts: the others keep theirs
      catalog.insertBefore(figure(doc, 'Valve', 'ICN-C'), catalog.getElementsByTagName('catalogSeqNumber')[0]);
      const seat = addPart(catalog, 2, '');
      expect(removeFigure(groupsOf(catalog).figures[0].figure)).toBe(1);
      g = groupsOf(catalog);
      expect(g.figures.map((f) => f.rows.length)).toEqual([2, 1]);
      removePart(seat);
      expect(groupsOf(catalog).figures[1].rows).toHaveLength(0);
      expect(validate(issue, doc)).toBe('');
    });
  }

  it('says what is wrong with a part before anything is written', () => {
    expect(partProblems({ item: '1', indenture: '0', variant: 'A', partNumber: ' ', manufacturer: 'X', name: '', quantity: '', figureVariant: 'I', modelVersion: '', icy: '' })).toHaveLength(7);   // Fig Var. is a letter other than I and O
  });

  it('draws each illustration with its own table in the Design view; the Tags view stays as the elements are', () => {
    const doc = parse(buildDataModule({ ...defaultNewDmOptions('ipd', '4-2') }));
    const catalog = doc.getElementsByTagName('illustratedPartsCatalog')[0];
    catalog.insertBefore(figure(doc, 'Pump', 'ICN-A'), catalog.getElementsByTagName('catalogSeqNumber')[0]);
    catalog.insertBefore(figure(doc, 'Motor', 'ICN-B'), catalog.getElementsByTagName('catalogSeqNumber')[0]);
    addPart(catalog, 1, 'F6117');
    const images = (() => null) as never;
    const g = gram('4-2', 'ipd');
    const view = new Renderer(doc, { grammar: g, showTags: false, images, identCollapsed: true, procControls: true }).renderDocument();
    const blocks = view.querySelectorAll('.x-ipd-figure');
    expect(blocks).toHaveLength(2);
    expect(blocks[0].querySelector('.x-ipd-caption')?.textContent).toBe('Parts of Figure 1');
    expect(blocks[0].textContent).toContain('PN-0001');
    expect(blocks[1].querySelectorAll('.x-ipd-row')).toHaveLength(1);
    expect(view.querySelector('[data-op="ipd-figure-add"]')).not.toBeNull();
    const tags = new Renderer(doc, { grammar: g, showTags: true, images, identCollapsed: false, procControls: true }).renderDocument();
    expect(tags.querySelector('.x-ipd, .x-proc-btn')).toBeNull();
  });
});
