// Where the publication modules of a project are, and what one says about itself. A leaf: services/publications.ts (which manages them) and
// services/pmNested.ts (which follows the references between them) both stand on it.

import fs from 'fs';
import path from 'path';
import { projectDirFor } from '../context';
import { notFound } from './http';
import { pmRel, readProjectJson } from './projectRecord';

export const PUB_DIR = 'publications';
export const MAIN_PUB = 'main';
export interface PublicationMeta { title: string; modelIdentCode: string; pmIssuer: string; pmNumber: string; pmVolume: string; issueNumber: string; inWork: string; language: string; country: string }

export const publicationsDir = (projectId: string): string => path.join(projectDirFor(projectId), PUB_DIR);
const mainFile = (projectId: string): string => path.join(projectDirFor(projectId), pmRel(readProjectJson(projectId)));

export function publicationFile(projectId: string, pubId: string): string {
  if (pubId === MAIN_PUB) return mainFile(projectId);
  if (!/^[a-f0-9]{12}$/.test(pubId)) throw notFound('No such publication.');
  const f = path.join(publicationsDir(projectId), `${pubId}.xml`);
  if (!fs.existsSync(f)) throw notFound('No such publication.');
  return f;
}

/** The publications of a project: the main one (when it exists), then the others. */
export function publicationIds(projectId: string): string[] {
  const d = publicationsDir(projectId);
  const others = fs.existsSync(d) ? fs.readdirSync(d).filter((f) => /^[a-f0-9]{12}.xml$/.test(f)).map((f) => f.slice(0, -4)) : [];
  return [...(fs.existsSync(mainFile(projectId)) ? [MAIN_PUB] : []), ...others];
}

const attr = (xml: string, element: string, a: string): string => {
  const m = new RegExp(`<${element}\\b([^>]*?)/?>`).exec(xml);
  return m ? new RegExp(`\\b${a}\\s*=\\s*"([^"]*)"`).exec(m[1])?.[1] ?? '' : '';
};
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function metaOf(xml: string): PublicationMeta {
  return {
    title: unesc(/<pmTitle\b[^>]*>([\s\S]*?)<\/pmTitle>/.exec(xml)?.[1]?.trim() ?? ''),
    modelIdentCode: attr(xml, 'pmCode', 'modelIdentCode'), pmIssuer: attr(xml, 'pmCode', 'pmIssuer'), pmNumber: attr(xml, 'pmCode', 'pmNumber'), pmVolume: attr(xml, 'pmCode', 'pmVolume'),
    issueNumber: attr(xml, 'issueInfo', 'issueNumber'), inWork: attr(xml, 'issueInfo', 'inWork'),
    language: attr(xml, 'language', 'languageIsoCode'), country: attr(xml, 'language', 'countryIsoCode'),
  };
}
