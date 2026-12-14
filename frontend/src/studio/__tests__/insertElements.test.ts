// Every element of the authoring types can be put into a document from the editor itself, without typing XML: it is offered inside its
// parent, it inserts, what is inserted obeys the content rules, and the Design view draws it. The official XSD judges a fault isolation
// built the way the editor builds it.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { schemaDir } from './schemaDir';
import { gram } from './verify/lib';
import { buildDataModule, defaultNewDmOptions } from '../core/templates';
import { allowedInside, createSkeleton, insertInside, insertableAt, reachableElements, uniqueId } from '../core/ops';
import { elementChildren, childNames } from '../core/xml';
import type { Grammar } from '../core/grammar';
import { Renderer } from '../view/render';
import { flowchartOf } from '../view/faultFlow';

const ISSUES = ['4-2', '5-0', '6', '7'].filter((i) => fs.existsSync(schemaDir(i)));
const TYPES = ['descript', 'proced', 'fault', 'ipd', 'frontmatter'];
const parse = (xml: string) => new DOMParser().parseFromString(xml.replace(/<!DOCTYPE[\s\S]*?(\]>|>)/, ''), 'application/xml');
const newDoc = () => parse('<dmodule/>');
const noImages = (() => null) as never;

/** Everything the editor makes must be completable: no element holds children its content model can never accept. */
function broken(g: Grammar, el: Element): string[] {
  const out = g.has(el.nodeName) && !g.isRepairable(el.nodeName, childNames(el)) ? [`${el.nodeName}(${childNames(el).join(',')})`] : [];
  return out.concat(...elementChildren(el).map((c) => broken(g, c)));
}

describe.each(ISSUES)('inserting elements, issue %s', (issue) => {
  it.each(TYPES)('%s: every element can be added inside every parent that takes it', (type) => {
    const g = gram(issue, type);
    const doc = newDoc();
    const failures: string[] = [];
    let pairs = 0;
    for (const parent of ['dmodule', ...reachableElements(g)]) {
      for (const child of g.childCandidates(parent)) {
        if (!g.has(child)) continue;
        pairs++;
        const p = doc.createElement(parent);
        try {
          if (!allowedInside(p, g).includes(child)) { failures.push(`${parent} > ${child}: not offered`); continue; }
          if (!insertableAt({ node: p, offset: 0 }, p, g).inside.includes(child)) { failures.push(`${parent} > ${child}: not in the Insert list`); continue; }
          const made = insertInside(p, child, g).element;
          if (made.parentNode !== p) failures.push(`${parent} > ${child}: not inserted`);
          failures.push(...broken(g, p).map((b) => `${parent} > ${child}: breaks ${b}`));
        } catch (e) { failures.push(`${parent} > ${child}: ${(e as Error).message}`); }
      }
    }
    expect(pairs).toBeGreaterThan(200);
    expect(failures).toEqual([]);
  });

  it.each(TYPES)('%s: a new module accepts what its Insert list offers, all through the document', (type) => {
    const g = gram(issue, type);
    const source = buildDataModule(defaultNewDmOptions(type, issue));
    const count = parse(source).getElementsByTagName('content')[0].getElementsByTagName('*').length;
    const failures: string[] = [];
    for (let i = 0; i < count; i++) {
      const names = allowedInside(parse(source).getElementsByTagName('content')[0].getElementsByTagName('*')[i], g);
      for (const name of names) {
        const target = parse(source).getElementsByTagName('content')[0].getElementsByTagName('*')[i];
        try { insertInside(target, name, g); failures.push(...broken(g, target).map((b) => `${target.nodeName} > ${name}: ${b}`)); }
        catch (e) { failures.push(`${target.nodeName} > ${name}: ${(e as Error).message}`); }
      }
    }
    expect(failures).toEqual([]);
  });
});

// What an author inserts has to be there to click into. The exceptions live inside a reference chip (edited in its dialog) or are
// metadata and table specifications (edited as properties); anything else not drawn is a defect.
const NOT_DRAWN = new Set(('acronym acronymTerm behavior catalogSeqNumberRef colspec dc:contributor dc:creator dc:date dc:format dc:identifier dc:language dc:publisher '
  + 'dc:rights dc:source dc:subject dc:title dc:type dmCode dmRef dmRefAddressItems dmRefIdent hotspot identExtension indexFlag internalRef issueInfo language parameter '
  + 'pmRefAddressItems pmRefIdent reasonForAmendment refs spanspec subScript superScript verbatimText').split(' '));
describe('what is inserted is drawn', () => {
  it.each(TYPES)('%s', (type) => {
    const g = gram(ISSUES[0], type);
    const unseen = new Set<string>();
    for (const parent of reachableElements(g)) {
      for (const child of g.childCandidates(parent)) {
        if (!g.has(child)) continue;
        const doc = parse('<dmodule><content/></dmodule>');
        const p = doc.createElement(parent);
        doc.getElementsByTagName('content')[0].appendChild(p);
        const made = insertInside(p, child, g).element;
        const r = new Renderer(doc, { grammar: g, showTags: true, identCollapsed: false, procControls: true, images: noImages });
        r.renderDocument();
        if (!r.domOf.get(made)) unseen.add(child);
      }
    }
    expect([...unseen].filter((n) => !NOT_DRAWN.has(n))).toEqual([]);
  });
});

describe('fault isolation built in the editor', () => {
  it.each(ISSUES)('issue %s: a new question and ending are complete and, once linked, valid', (issue) => {
    const g = gram(issue, 'fault');
    const doc = parse(buildDataModule(defaultNewDmOptions('fault', issue)));
    const main = doc.getElementsByTagName('isolationMainProcedure')[0];
    const step = createSkeleton(doc, g, 'isolationStep');
    expect(childNames(step)).toEqual(['action', 'isolationStepQuestion', 'isolationStepAnswer']);
    expect(Array.from(step.getElementsByTagName('*')).map((e) => e.nodeName)).toEqual(['action', 'isolationStepQuestion', 'isolationStepAnswer', 'yesNoAnswer', 'yesAnswer', 'noAnswer']);
    const end = createSkeleton(doc, g, 'isolationProcedureEnd');
    expect(childNames(end)).toEqual(['action']);
    step.setAttribute('id', uniqueId(doc, 'isol'));
    end.setAttribute('id', uniqueId(doc, 'isol-end'));
    main.insertBefore(step, elementChildren(main)[1]);
    main.appendChild(end);
    step.getElementsByTagName('yesAnswer')[0].setAttribute('nextActionRefId', end.getAttribute('id')!);
    step.getElementsByTagName('noAnswer')[0].setAttribute('nextActionRefId', end.getAttribute('id')!);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ie-')); const f = path.join(dir, 'dm.xml');
    fs.writeFileSync(f, new XMLSerializer().serializeToString(doc));
    const r = spawnSync('xmllint', ['--noout', '--schema', path.join(schemaDir(issue), 'fault.xsd'), f], { encoding: 'utf8' });
    expect(r.status === 0 ? '' : String(r.stderr)).toBe('');
  });

  it('the Design view draws the add buttons and where each answer leads', () => {
    const doc = parse(buildDataModule(defaultNewDmOptions('fault', ISSUES[0])));
    const r = new Renderer(doc, { grammar: gram(ISSUES[0], 'fault'), showTags: false, identCollapsed: true, procControls: true, images: noImages });
    const html = r.renderNode(doc.getElementsByTagName('isolationMainProcedure')[0]) as HTMLElement;
    expect(Array.from(html.querySelectorAll('.x-proc-add')).map((b) => b.textContent)).toEqual(['+ Add yes / no question', '+ Add ending', 'Show as flowchart']);
    // every question and ending can be moved and removed
    expect(html.querySelectorAll('[data-op="fault-remove"]').length).toBe(3);
    expect(Array.from(html.querySelectorAll('[data-op="answer-target"]')).map((b) => b.textContent)).toEqual(['2. End: The system is serviceable.', '3. End: Replace the unit.']);   // numbered as the cards are
    // the flowchart draws one node per card, and an arrow for each Yes / No
    const chart = flowchartOf(doc.getElementsByTagName('isolationMainProcedure')[0]);
    expect(chart.querySelectorAll('.ff-node').length).toBe(3);
    expect(chart.querySelectorAll('.ff-edge').length).toBe(2);
    expect(chart.querySelectorAll('.ff-broken').length).toBe(0);
    doc.getElementsByTagName('yesAnswer')[0].removeAttribute('nextActionRefId');
    expect(flowchartOf(doc.getElementsByTagName('isolationMainProcedure')[0]).querySelectorAll('.ff-edge.ff-broken').length).toBe(1);   // an answer that leads nowhere is drawn as such
  });
});
