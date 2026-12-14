// Fault isolation (owner request of 2026-12-14): a plain action without a question is a valid step, and in the quick PDF each answer is a link to the
// step or ending it leads to.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { schemaDir } from './schemaDir';
import { gram } from './verify/lib';
import { buildDataModule, defaultNewDmOptions } from '../core/templates';
import { createSkeleton, insertInside } from '../core/ops';
import { elementChildren } from '../core/xml';
import { buildDmContext, renderDmBody } from '../export/pdf-content';
import { flowchartOf } from '../view/faultFlow';

const parse = (xml: string) => new DOMParser().parseFromString(xml.replace(/<!DOCTYPE[\s\S]*?(\]>|>)/, ''), 'application/xml');
const ISSUE = '5-0';

describe('fault isolation: a plain action', () => {
  it('a further action goes into a step before its question, and into an ending after its action; both stay valid against the schema', () => {
    const doc = parse(buildDataModule(defaultNewDmOptions('fault', ISSUE)));
    const main = doc.getElementsByTagName('isolationMainProcedure')[0];
    const g = gram(ISSUE, 'fault');
    const step = elementChildren(main).find((c) => c.nodeName === 'isolationStep')!;
    const end = elementChildren(main).find((c) => c.nodeName === 'isolationProcedureEnd')!;
    for (const el of [step, end]) { const made = createSkeleton(doc, g, 'action'); expect(insertInside(el, 'action', g, made).sel).toBeTruthy(); }
    expect(elementChildren(step).map((c) => c.nodeName)).toEqual(['action', 'action', 'isolationStepQuestion', 'isolationStepAnswer']);
    expect(elementChildren(end).map((c) => c.nodeName)).toEqual(['action', 'action']);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fa-')); const f = path.join(dir, 'dm.xml');
    fs.writeFileSync(f, new XMLSerializer().serializeToString(doc));
    const r = spawnSync('xmllint', ['--noout', '--schema', path.join(schemaDir(ISSUE), 'fault.xsd'), f], { encoding: 'utf8' });
    expect(r.status === 0 ? '' : String(r.stderr)).toBe('');
    // an action alone is not a step the schema accepts: the flowchart draws the cards as they are
    expect(flowchartOf(main).querySelectorAll('.ff-node').length).toBe(3);
  });

  it('in the quick PDF each Yes / No answer is a link to a step or ending that is in the document', () => {
    const doc = parse(buildDataModule(defaultNewDmOptions('fault', ISSUE)));
    const cx = buildDmContext(doc, gram(ISSUE, 'fault'), new Map(), 'x-', new Set(), true);
    const body = JSON.stringify(renderDmBody(doc.documentElement, cx));
    const links = [...body.matchAll(/"linkToDestination":"([^"]+)"/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThanOrEqual(4);              // two answers, each its words and its "Go to"
    for (const to of new Set(links)) expect(body).toContain(`"id":"${to}"`);
    expect(body).toContain('Go to End');
  });
});
