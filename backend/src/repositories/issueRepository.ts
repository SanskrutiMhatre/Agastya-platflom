// =============================================================================
// Issue reports (migration 031): what Authors and Project Managers report, and the administrator's responses. Who may read or write which
// row is decided by routes/issues.ts; this file only stores and returns them. Dates are ISO strings.
// =============================================================================

import { SqliteRepository } from './sqliteBase';

export type IssueType = 'bug' | 'question' | 'request';
export type IssuePriority = 'low' | 'medium' | 'high' | 'critical';
export type IssueStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export interface IssueRow {
  id: number; title: string; description: string; type: IssueType; priority: IssuePriority; status: IssueStatus; area: string | null;
  reporter_id: string; reporter_name: string | null; reporter_role: string | null; created_at: string; updated_at: string; replies: number;
}
export interface IssueReplyRow {
  id: number; issue_id: number; author_id: string; author_name: string | null; body: string | null;
  status_from: IssueStatus | null; status_to: IssueStatus | null; created_at: string;
}
export interface NewIssue { title: string; description: string; type: IssueType; priority: IssuePriority; area: string | null; reporterId: string; now: string }
export interface NewIssueReply { issueId: number; authorId: string; body: string | null; statusFrom: IssueStatus | null; statusTo: IssueStatus | null; now: string }

export interface IssueRepository {
  /** Newest first. */
  list(): IssueRow[];
  get(id: number): IssueRow | null;
  create(i: NewIssue): number;
  update(id: number, f: { status: IssueStatus; priority: IssuePriority; now: string }): void;
  replies(issueId: number): IssueReplyRow[];
  addReply(r: NewIssueReply): void;
}

const SELECT = `SELECT i.*, u.full_name AS reporter_name, u.role AS reporter_role,
  (SELECT COUNT(*) FROM issue_replies r WHERE r.issue_id = i.id AND r.body IS NOT NULL) AS replies
  FROM issues i LEFT JOIN users u ON u.id = i.reporter_id`;

export class SqliteIssueRepository extends SqliteRepository implements IssueRepository {
  list(): IssueRow[] {
    return this.q(`${SELECT} ORDER BY i.id DESC`).all() as unknown as IssueRow[];
  }
  get(id: number): IssueRow | null {
    return (this.q(`${SELECT} WHERE i.id = ?`).get(id) as unknown as IssueRow | undefined) ?? null;
  }
  create(i: NewIssue): number {
    const r = this.q(`INSERT INTO issues (title, description, type, priority, area, reporter_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`)
      .run(i.title, i.description, i.type, i.priority, i.area, i.reporterId, i.now, i.now);
    return Number(r.lastInsertRowid);
  }
  update(id: number, f: { status: IssueStatus; priority: IssuePriority; now: string }): void {
    this.q('UPDATE issues SET status = ?, priority = ?, updated_at = ? WHERE id = ?').run(f.status, f.priority, f.now, id);
  }
  replies(issueId: number): IssueReplyRow[] {
    return this.q(`SELECT r.*, u.full_name AS author_name FROM issue_replies r LEFT JOIN users u ON u.id = r.author_id WHERE r.issue_id = ? ORDER BY r.id`)
      .all(issueId) as unknown as IssueReplyRow[];
  }
  addReply(r: NewIssueReply): void {
    this.q('INSERT INTO issue_replies (issue_id, author_id, body, status_from, status_to, created_at) VALUES (?,?,?,?,?,?)')
      .run(r.issueId, r.authorId, r.body, r.statusFrom, r.statusTo, r.now);
  }
}
