// =============================================================================
// Issue reporting. Authors and Project Managers raise issues; only the administrator responds and moves them through the workflow
// (open -> in progress -> resolved -> closed, in any order). Every signed-in person sees every issue and its responses (owner decision
// 2026-12-01), so a known problem is not reported twice.
//
//   GET    /api/issues                    every issue; `mine` marks the caller's own
//   GET    /api/issues/:issueId           one issue with its responses
//   POST   /api/issues                    Author or Project Manager: { title, description, type, priority, area? }
//   PATCH  /api/issues/:issueId           administrator: { status?, priority? }
//   POST   /api/issues/:issueId/replies   administrator: { body, status? }
// =============================================================================

import type { Express, Request } from 'express';
import { nowIso } from '../config';
import { requireAuth, requireAdmin, repos, auditedTx, clientIp } from '../context';
import { wrap, param, bad, notFound, forbidden } from '../services/http';
import { notify, adminIds } from '../services/notifications';
import type { IssuePriority, IssueReplyRow, IssueRow, IssueStatus, IssueType } from '../repositories/issueRepository';

/** Who is signed in, on a request a guard has let through. */
const me = (req: Request) => (req as Request & { auth: { user: { id: string; username: string; role: string } } }).auth.user;

const TYPES: IssueType[] = ['bug', 'question', 'request'];
const PRIORITIES: IssuePriority[] = ['low', 'medium', 'high', 'critical'];
const STATUSES: IssueStatus[] = ['open', 'in_progress', 'resolved', 'closed'];
const STATUS_LABEL: Record<IssueStatus, string> = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed' };

const keyOf = (id: number): string => `ISS-${id}`;
const view = (i: IssueRow, userId: string) => ({
  mine: i.reporter_id === userId,
  id: i.id, key: keyOf(i.id), title: i.title, description: i.description, type: i.type, priority: i.priority, status: i.status, area: i.area,
  reporter: { name: i.reporter_name, role: i.reporter_role }, createdAt: i.created_at, updatedAt: i.updated_at, replies: Number(i.replies),
});
const replyView = (r: IssueReplyRow) => ({ id: r.id, by: r.author_name, body: r.body, statusFrom: r.status_from, statusTo: r.status_to, at: r.created_at });

function text(v: unknown, what: string, min: number, max: number): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (s.length < min) throw bad(min > 1 ? `${what} needs at least ${min} characters.` : `${what} is required.`);
  if (s.length > max) throw bad(`${what} may be at most ${max} characters.`);
  return s;
}
function oneOf<T extends string>(v: unknown, list: T[], what: string): T {
  if (!list.includes(v as T)) throw bad(`${what} must be one of: ${list.join(', ')}.`);
  return v as T;
}

export function registerIssueRoutes(app: Express): void {
  /** The issue the address names, or 404. */
  const find = (req: Request): IssueRow => {
    const raw = param(req, 'issueId');
    const row = /^\d{1,12}$/.test(raw) ? repos.issues.get(Number(raw)) : null;
    if (!row) throw notFound('No such issue.');
    return row;
  };
  const detail = (req: Request, id: number) => ({ issue: view(repos.issues.get(id) as IssueRow, me(req).id), replies: repos.issues.replies(id).map(replyView) });
  const entry = (req: Request, action: string, id: number, meta: Record<string, unknown>) => ({
    actorId: me(req).id, actorUsername: me(req).username, action, ip: clientIp(req), targetType: 'issue', targetId: String(id), meta: { key: keyOf(id), ...meta },
  });

  app.get('/api/issues', requireAuth(), wrap((req, res) => {
    res.json({ issues: repos.issues.list().map((i) => view(i, me(req).id)) });
  }));

  app.get('/api/issues/:issueId', requireAuth(), wrap((req, res) => { res.json(detail(req, find(req).id)); }));

  app.post('/api/issues', requireAuth(), wrap((req, res) => {
    const u = req.auth.user;
    if (u.role !== 'author' && u.role !== 'project_manager') throw forbidden('Issues are raised by Authors and Project Managers; the administrator responds to them.', 'ROLE_NOT_ALLOWED');
    const b = req.body ?? {};
    const issue = {
      title: text(b.title, 'The summary', 3, 150), description: text(b.description, 'The description', 1, 5000),
      type: oneOf(b.type, TYPES, 'The type'), priority: oneOf(b.priority, PRIORITIES, 'The priority'),
      area: typeof b.area === 'string' && b.area.trim() ? text(b.area, 'Where it happened', 1, 150) : null, reporterId: u.id, now: nowIso(),
    };
    const id = auditedTx((made: number) => entry(req, 'issue.raised', made, { type: issue.type, priority: issue.priority }), () => repos.issues.create(issue));
    notify(adminIds(), { kind: 'issue.raised', title: `${keyOf(id)}: new issue`, body: `${u.full_name} reported: ${issue.title}`, actorId: u.id });
    res.status(201).json(detail(req, id));
  }));

  /** One administrator action: an optional response, an optional status and priority change; all of it, with its audit row, or nothing. */
  const changeAndLog = (req: Request, row: IssueRow, body: string | null, action: string) => {
    const b = req.body ?? {};
    const status = b.status === undefined ? row.status : oneOf(b.status, STATUSES, 'The status');
    const priority = b.priority === undefined ? row.priority : oneOf(b.priority, PRIORITIES, 'The priority');
    const moved = status !== row.status;
    if (body === null && !moved && priority === row.priority) throw bad('Nothing to change.');
    auditedTx(entry(req, action, row.id, { from: row.status, to: status, priority }), () => {
      if (body !== null || moved) repos.issues.addReply({ issueId: row.id, authorId: me(req).id, body, statusFrom: moved ? row.status : null, statusTo: moved ? status : null, now: nowIso() });
      repos.issues.update(row.id, { status, priority, now: nowIso() });
    });
    if (body !== null || moved) {
      notify([row.reporter_id], {
        kind: body !== null ? 'issue.replied' : 'issue.status', actorId: me(req).id,
        title: body !== null ? `${keyOf(row.id)}: the administrator replied` : `${keyOf(row.id)} is now ${STATUS_LABEL[status]}`,
        body: body !== null ? body.slice(0, 160) : row.title,
      });
    }
  };

  app.patch('/api/issues/:issueId', requireAdmin(), wrap((req, res) => {
    const row = find(req);
    changeAndLog(req, row, null, 'issue.updated');
    res.json(detail(req, row.id));
  }));

  app.post('/api/issues/:issueId/replies', requireAdmin(), wrap((req, res) => {
    const row = find(req);
    changeAndLog(req, row, text(req.body?.body, 'The response', 1, 5000), 'issue.replied');
    res.status(201).json(detail(req, row.id));
  }));
}
