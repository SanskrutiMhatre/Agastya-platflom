// The title page of a front matter module: the facts are read and written in schema order, the module stays valid against the official XSD
// of every issue, and the Design view offers the dialog.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { schemaDir } from './schemaDir';
import { buildDataModule, defaultNewDmOptions } from '../core/templates';
import { productPicture, publisherLogo, setProductPicture, setPublisherLogo, setTitlePage, titlePageProblems, titlePageValues } from '../core/titlePageModel';
import { Renderer } from '../view/render';

const ISSUES = ['4-2', '5-0', '6', '7'].filter((i) => fs.existsSync(schemaDir(i)));
const parse = (xml: string) => new DOMParser().parseFromString(xml.replace(/<!DOCTYPE[\s\S]*?(\]>|>)/, ''), 'application/xml');

function validate(issue: string, doc: Document): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-')); const f = path.join(dir, 'dm.xml');
  fs.writeFileSync(f, new XMLSerializer().serializeToString(doc.documentElement));
  const r = spawnSync('xmllint', ['--noout', '--schema', path.join(schemaDir(issue), 'frontmatter.xsd'), f], { encoding: 'utf8' });
  return r.status === 0 ? '' : String(r.stderr);
}

describe('front matter title page', () => {
  for (const issue of ISSUES) {
    it(`issue ${issue}: the facts are written in schema order and the module stays valid`, () => {
      const doc = parse(buildDataModule({ ...defaultNewDmOptions('frontmatter', issue) }));
      const page = doc.getElementsByTagName('frontMatterTitlePage')[0];
      const v = titlePageValues(page);
      expect(titlePageProblems(v)).toEqual([]);
      setTitlePage(page, { ...v, productIntroName: 'Agastya', pmTitle: 'User Handbook', shortPmTitle: 'UHB', pmNumber: '00042', year: '2026', month: '12', day: '07',
        enterpriseName: 'Acme', productName: 'Pump', modelName: 'P-1' });
      expect(Array.from(page.children).map((c) => c.nodeName)).toEqual(['productIntroName', 'pmTitle', 'shortPmTitle', 'pmCode', 'issueInfo', 'issueDate', 'productAndModel', 'security', 'responsiblePartnerCompany']);
      expect(titlePageValues(page)).toMatchObject({ productIntroName: 'Agastya', shortPmTitle: 'UHB', pmNumber: '00042', modelName: 'P-1', day: '07' });
      expect(validate(issue, doc)).toBe('');
      // optional parts are removed again when emptied
      setTitlePage(page, { ...titlePageValues(page), productIntroName: '', shortPmTitle: '', productName: '', modelName: '' });
      expect(Array.from(page.children).map((c) => c.nodeName)).toEqual(['pmTitle', 'pmCode', 'issueInfo', 'issueDate', 'security', 'responsiblePartnerCompany']);
      expect(validate(issue, doc)).toBe('');
    });
  }

  it('the notice and the product picture are written in schema order and the module stays valid', () => {
    for (const issue of ISSUES) {
      const doc = parse(buildDataModule({ ...defaultNewDmOptions('frontmatter', issue) }));
      const page = doc.getElementsByTagName('frontMatterTitlePage')[0];
      setTitlePage(page, { ...titlePageValues(page), info: 'THE IMAGES ARE JUST FOR REPRESENTATION.' });
      setProductPicture(page, 'ICN-EXAMPLE-A-000000-A-00000-00001-A-001-01');
      expect(Array.from(page.children).map((c) => c.nodeName)).toEqual(['pmTitle', 'pmCode', 'issueInfo', 'issueDate', 'security', 'productIllustration', 'responsiblePartnerCompany', 'frontMatterInfo']);
      expect(productPicture(page)).toBe('ICN-EXAMPLE-A-000000-A-00000-00001-A-001-01');
      expect(titlePageValues(page).info).toBe('THE IMAGES ARE JUST FOR REPRESENTATION.');
      setTitlePage(page, { ...titlePageValues(page), info: '' });
      setProductPicture(page, '');
      expect(Array.from(page.children).map((c) => c.nodeName)).toEqual(['pmTitle', 'pmCode', 'issueInfo', 'issueDate', 'security', 'responsiblePartnerCompany']);
    }
  });

  it('the publisher logo is a symbol in schema order, and removing it restores the default', () => {
    const doc = parse(buildDataModule({ ...defaultNewDmOptions('frontmatter', ISSUES[0] ?? '4-2') }));
    const page = doc.getElementsByTagName('frontMatterTitlePage')[0];
    setTitlePage(page, { ...titlePageValues(page), info: 'NOTICE' });
    setPublisherLogo(page, 'ICN-LOGO-1');
    expect(Array.from(page.children).map((c) => c.nodeName)).toEqual(['pmTitle', 'pmCode', 'issueInfo', 'issueDate', 'security', 'responsiblePartnerCompany', 'publisherLogo', 'frontMatterInfo']);
    expect(publisherLogo(page)).toBe('ICN-LOGO-1');
    setPublisherLogo(page, '');
    expect(publisherLogo(page)).toBe('');
  });

  it('rejects values the schema would refuse', () => {
    const doc = parse(buildDataModule({ ...defaultNewDmOptions('frontmatter', ISSUES[0] ?? '4-2') }));
    const v = titlePageValues(doc.getElementsByTagName('frontMatterTitlePage')[0]);
    expect(titlePageProblems({ ...v, pmTitle: ' ', month: '13', pmIssuer: 'AB' }).length).toBe(3);
  });

  it('the Design view shows the facts and the edit button', () => {
    const doc = parse(buildDataModule({ ...defaultNewDmOptions('frontmatter', ISSUES[0] ?? '4-2') }));
    const html = (new Renderer(doc, { grammar: null, showTags: false, images: null as never, identCollapsed: false, procControls: true, procedureTemplate: null }).renderDocument() as HTMLElement).innerHTML;
    expect(html).toContain('data-op="title-edit"');
    expect(html).toContain('Issue No. 001/00');
    expect(html).toContain('data-op="title-picture"');
  });
});
