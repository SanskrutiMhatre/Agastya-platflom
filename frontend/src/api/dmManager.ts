// The Data Module Manager of an S1000D project (backend/src/routes/dmManager.ts).

import { del, get, patch, post, put } from './client';
import type { ProcTemplate } from '../studio/core/procedTemplate';

export interface SnsLite { path: string; level: number; code: string; title: string }
export interface SnsSet { id: string; name: string; description?: string; nodes: SnsLite[] }
export type LabelColor = 'accent' | 'info' | 'success' | 'warning' | 'danger';
export interface Label { id: string; name: string; color: LabelColor; count: number }
export interface ManagedDm {
  file: string; dmc: string; techName: string; infoName: string; issueNumber: string; inWork: string; schema: string; code: Record<string, string>;
  snsSet: string | null; snsChosen: boolean; labels: string[]; publications: string[];
}
export interface Overview { dms: ManagedDm[]; labels: Label[]; snsSets: SnsSet[]; publications: Array<{ id: string; title: string; main: boolean }> }
export interface IcnParts { method?: 'mic' | 'cage'; mic: string; sdc: string; system: string; subSystem: string; subSubSystem: string; assy: string; rpc: string; originator: string; variant: string; issue: string; security: string }
export interface PublicationMeta { title: string; modelIdentCode: string; pmIssuer: string; pmNumber: string; pmVolume: string; issueNumber: string; inWork: string; language: string; country: string }
export interface Publication extends PublicationMeta { id: string; main: boolean; modules: number; chapters: number; updatedAt: string; hasPdf: boolean }
export interface PmNode { type: 'folder' | 'include' | 'dm' | 'pmRef'; title?: string; href?: string; dmCode?: Record<string, string>; children?: PmNode[]; [k: string]: unknown }
export interface PublicationDetail { id: string; main: boolean; meta: PublicationMeta; entries: PmNode[]; hash: string }

const P = (id: string) => `/api/projects/${id}`;
export const dmManagerApi = {
  overview: (id: string) => get<Overview>(`${P(id)}/dm-manager`, { fresh: true }),
  createLabel: (id: string, b: { name: string; color: LabelColor }) => post(`${P(id)}/dm-labels`, b),
  updateLabel: (id: string, labelId: string, b: { name?: string; color?: LabelColor }) => patch(`${P(id)}/dm-labels/${labelId}`, b),
  deleteLabel: (id: string, labelId: string) => del(`${P(id)}/dm-labels/${labelId}`),
  assign: (id: string, b: { dmcs: string[]; add?: string[]; remove?: string[]; snsSet?: string }) => post<{ changed: number }>(`${P(id)}/dm-assign`, b),
  createSet: (id: string, b: { name: string; description?: string; copyOf?: string; presetId?: string; text?: string; format?: 'csv' | 'json'; dryRun?: boolean }) => post<{ set: SnsSet }>(`${P(id)}/sns-sets`, b),
  updateSet: (id: string, setId: string, b: { name?: string; description?: string; nodes?: Array<{ path: string; title: string }>; text?: string; format?: 'csv' | 'json'; dryRun?: boolean }) => patch<{ set: SnsSet }>(`${P(id)}/sns-sets/${setId}`, b),
  deleteSet: (id: string, setId: string) => del(`${P(id)}/sns-sets/${setId}`),
  nextIcn: (id: string, p: IcnParts) => get<{ icn: string }>(`${P(id)}/icn/next?${new URLSearchParams(p as unknown as Record<string, string>)}`, { fresh: true }),
  checkIcn: (id: string, icn: string) => get<{ icn: string; problem: string | null; usedBy: string | null }>(`${P(id)}/icn/check?icn=${encodeURIComponent(icn)}`, { fresh: true }),
  /** `p` as parts = the ICN is generated; as a string = the author's own ICN, which the server checks. A used ICN is refused. */
  createIcn: (id: string, p: IcnParts | string, file: File) => { const f = new FormData(); for (const [k, v] of Object.entries(typeof p === 'string' ? { icn: p } : p)) f.append(k, v as string); f.append('file', file); return post<{ icn: string; name: string }>(`${P(id)}/icn`, f); },
  procedTemplate: (id: string) => get<{ template: ProcTemplate | null }>(`${P(id)}/proced-template`, { fresh: true }),
  saveProcedTemplate: (id: string, template: ProcTemplate | null) => put<{ template: ProcTemplate | null }>(`${P(id)}/proced-template`, { template }),
  publications: (id: string) => get<{ publications: Publication[] }>(`${P(id)}/publications`, { fresh: true }).then((r) => r.publications),
  publication: (id: string, pubId: string) => get<PublicationDetail>(`${P(id)}/publications/${pubId}`, { fresh: true }),
  createPublication: (id: string, b: Partial<PublicationMeta> & { labelId?: string; copyOf?: string }) => post<{ id: string }>(`${P(id)}/publications`, b),
  importPublication: (id: string, file: File) => { const f = new FormData(); f.append('file', file); return post<{ id: string }>(`${P(id)}/publications`, f); },
  savePublication: (id: string, pubId: string, b: { baseHash: string; meta?: Partial<PublicationMeta>; entries?: PmNode[]; addModules?: string[]; chapter?: number }) => put<{ hash: string }>(`${P(id)}/publications/${pubId}`, b),
  deletePublication: (id: string, pubId: string) => del(`${P(id)}/publications/${pubId}`),
  makeMain: (id: string, pubId: string) => post<{ previous: string | null }>(`${P(id)}/publications/${pubId}/main`, {}),
  buildPublication: (id: string, pubId: string) => post<{ totalMs?: number }>(`${P(id)}/publications/${pubId}/build`, {}),
  xmlUrl: (id: string, pubId: string) => `${P(id)}/publications/${pubId}/xml`,
  pdfUrl: (id: string, pubId: string, download = false) => `${P(id)}/publications/${pubId}/pdf${download ? '?download=1' : ''}`,
};
