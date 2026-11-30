// Adapter: Agastya V1's PmcBuilder was written against its own `pmcApi`. This
// presents the platform's project-scoped API in that shape, so the screen can be
// reused with only its import lines unchanged.

import { contentApi, type DmSummary } from './index';
import { request } from './client';
import type { PmEntry } from '../lib/pmcTree';

export interface PoolModule {
  file: string; techName?: string; infoName?: string;
  dmCode?: Record<string, string>; identExtension?: Record<string, string>;
  issueInfo?: Record<string, string>; language?: Record<string, string>; issueDate?: Record<string, string>;
}

export interface PmcModel {
  file: string; meta: Record<string, any>; entries: PmEntry[]; warnings: string[];
  counts: { folders: number; dms: number; total: number };
  /** Modules in csdb/ that the publication does not reference. */
  pool: PoolModule[];
}

const toPool = (d: DmSummary): PoolModule => ({
  file: d.file, techName: d.techName, infoName: d.infoName,
  dmCode: d.dmCodeAttrs, identExtension: d.identExtension, issueInfo: d.issueInfoAttrs, language: d.languageAttrs,
});

export const pmcApi = {
  /** `baseHash`: the version of the publication the screen loaded (`hash` of the read; 'new' when there was none). */
  save: async (projectId: string, model: { meta?: any; entries: PmEntry[] }, allowEmpty = false, baseHash = 'new') => {
    const r = await contentApi.savePmc(projectId, { meta: model.meta, entries: model.entries, baseHash }, allowEmpty);
    return { success: true, ...r };
  },
  exportUrl: (projectId: string, form: 'ietm' | 'pdf') => `/api/projects/${encodeURIComponent(projectId)}/pmc/export?form=${form}`,
  import: (projectId: string, file: File) => {
    const fd = new FormData(); fd.append('file', file);
    return request<{ counts: PmcModel['counts']; warnings: string[]; backup: string; missingModules: string[] }>('POST', `/api/projects/${encodeURIComponent(projectId)}/pmc/import`, fd);
  },
  /** Add another publication into this one, as a chapter: another project's (its id) or a PMC file. `baseHash` as for `save`. */
  include: (projectId: string, source: string | File, baseHash = 'new') => {
    const fd = new FormData(); fd.append('baseHash', baseHash);
    if (typeof source === 'string') fd.append('projectId', source); else fd.append('file', source);
    return request<{ title: string; references: number; modulesCopied: string[]; graphicsCopied: string[]; notes: string[]; missingModules: string[]; hash: string }>('POST', `/api/projects/${encodeURIComponent(projectId)}/pmc/include`, fd);
  },
};

/** Turn a module into a dmRef entry, carrying its identity across intact. */
export function poolToEntry(m: PoolModule): PmEntry {
  return {
    type: 'dm', dmCode: m.dmCode ?? {}, identExtension: m.identExtension, issueInfo: m.issueInfo,
    language: m.language, techName: m.techName, infoName: m.infoName, issueDate: m.issueDate,
  };
}
