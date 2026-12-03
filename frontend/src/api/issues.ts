// Issue reporting (backend/src/routes/issues.ts): Authors and Project Managers raise issues, everyone signed in reads them; only the administrator
// responds and changes status or priority.

import { get, patch, post } from './client';

export type IssueType = 'bug' | 'question' | 'request';
export type IssuePriority = 'low' | 'medium' | 'high' | 'critical';
export type IssueStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export interface Issue {
  /** Raised by the signed-in person. */
  mine: boolean;
  id: number; key: string; title: string; description: string; type: IssueType; priority: IssuePriority; status: IssueStatus; area: string | null;
  reporter: { name: string | null; role: string | null }; createdAt: string; updatedAt: string; replies: number;
}
export interface IssueReply { id: number; by: string | null; body: string | null; statusFrom: IssueStatus | null; statusTo: IssueStatus | null; at: string }
export interface IssueDetail { issue: Issue; replies: IssueReply[] }
export interface NewIssue { title: string; description: string; type: IssueType; priority: IssuePriority; area?: string }

export const issueApi = {
  list: () => get<{ issues: Issue[] }>('/api/issues', { fresh: true }).then((r) => r.issues),
  get: (id: number) => get<IssueDetail>(`/api/issues/${id}`, { fresh: true }),
  raise: (b: NewIssue) => post<IssueDetail>('/api/issues', b),
  update: (id: number, b: { status?: IssueStatus; priority?: IssuePriority }) => patch<IssueDetail>(`/api/issues/${id}`, b),
  reply: (id: number, b: { body: string; status?: IssueStatus }) => post<IssueDetail>(`/api/issues/${id}/replies`, b),
};
