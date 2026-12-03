// Issue reporting, laid out like a small issue tracker: a board with one column per status. Everyone sees every issue; Authors and Project
// Managers raise them; only the administrator responds and moves them. The server decides who may do what (routes/issues.ts).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { issueApi, type Issue, type IssueDetail, type IssuePriority, type IssueStatus, type IssueType } from '../api/issues';
import { Icon } from '../components/Icon';
import { Callout, Field, Loading, Modal, ago, errText, fmtDate } from '../components/ui';
import { ApiError } from '../api/client';
import { globalLabel } from '../lib/roles';
import { useSession } from '../store/session';
import { useUi } from '../store/ui';
import type { GlobalRole } from '../api';
import '../styles/pages/admin.css';
import '../styles/pages/issues.css';
import { AdmHead } from './adminParts';

const STATUS: Array<[IssueStatus, string, string]> = [['open', 'Open', 'info'], ['in_progress', 'In progress', 'warning'], ['resolved', 'Resolved', 'success'], ['closed', 'Closed', '']];
const TYPES: Array<[IssueType, string]> = [['bug', 'Bug'], ['question', 'Question'], ['request', 'Request']];
const PRIORITIES: Array<[IssuePriority, string, string]> = [['low', 'Low', ''], ['medium', 'Medium', 'info'], ['high', 'High', 'warning'], ['critical', 'Critical', 'danger']];

const statusLabel = (s: IssueStatus): string => STATUS.find((x) => x[0] === s)?.[1] ?? s;
const typeLabel = (t: IssueType): string => TYPES.find((x) => x[0] === t)?.[1] ?? t;
const StatusBadge = ({ status }: { status: IssueStatus }) => <span className={`badge ${STATUS.find((x) => x[0] === status)?.[2] ?? ''}`}>{statusLabel(status)}</span>;
const PriorityBadge = ({ priority }: { priority: IssuePriority }) => {
  const p = PRIORITIES.find((x) => x[0] === priority);
  return <span className={`badge ${p?.[2] ?? ''}`} title="Priority">{p?.[1] ?? priority}</span>;
};

export function IssuesPage() {
  const user = useSession((s) => s.user);
  const admin = user?.role === 'admin';
  const canRaise = !admin && !user?.auditor;
  const [params, setParams] = useSearchParams();
  const openId = Number(params.get('open')) || null;
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [error, setError] = useState('');
  const [find, setFind] = useState('');
  const [type, setType] = useState('');
  const [priority, setPriority] = useState('');
  const [raising, setRaising] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);

  const load = useCallback(() => issueApi.list().then((l) => { setIssues(l); setError(''); }).catch((e) => setError(e instanceof ApiError && e.status === 404
    // the list itself is "not found" only when the running server is older than this page
    ? 'The server is still running an older version without issue reporting. Ask the administrator to restart it.' : errText(e))), []);
  // a response or a status change by someone else shows up without reloading the page
  useEffect(() => { void load(); const t = setInterval(() => void load(), 30_000); return () => clearInterval(t); }, [load]);

  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    return (issues ?? []).filter((i) => (!onlyMine || i.mine) && (!type || i.type === type) && (!priority || i.priority === priority)
      && (!q || `${i.key} ${i.title} ${i.reporter.name ?? ''} ${i.area ?? ''}`.toLowerCase().includes(q)));
  }, [issues, find, type, priority, onlyMine]);
  const open = (id: number | null) => setParams(id ? { open: String(id) } : {}, { replace: true });

  return (
    <div className="v2-page adm issues" data-testid="issues-page">
      <AdmHead title="Issue reporting" sub={admin ? 'Every reported issue. Respond to it and move it on.' : 'Every reported issue and its progress. Report a problem to the administrator.'}
        actions={canRaise ? <button type="button" className="btn primary" data-testid="issue-new" onClick={() => setRaising(true)}><Icon name="plus" />Report an issue</button> : null} />
      {error ? <Callout tone="danger">{error}</Callout> : null}
      <div className="row wrap issues-filters">
        {canRaise ? <div className="seg" role="group" aria-label="Show">
          <button type="button" aria-pressed={!onlyMine} onClick={() => setOnlyMine(false)}>All issues</button>
          <button type="button" aria-pressed={onlyMine} data-testid="issues-mine" onClick={() => setOnlyMine(true)}>Reported by me</button>
        </div> : null}
        <input className="input issues-find" type="search" aria-label="Search issues" placeholder="Search by key, summary or person" value={find} onChange={(e) => setFind(e.target.value)} />
        <select className="select" aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select className="select" aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="">All priorities</option>{PRIORITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      {issues === null ? (error ? null : <Loading />) : (
        <div className="issues-board">
          {STATUS.map(([status, label]) => {
            const list = shown.filter((i) => i.status === status);
            return (
              <section key={status} className="issues-col" aria-label={`${label} issues`} data-testid={`issues-col-${status}`}>
                <h3>{label} <span className="count">{list.length}</span></h3>
                {list.length === 0 ? <p className="faint issues-none">No issues</p> : list.map((i) => (
                  <button key={i.id} type="button" className="card link issues-card" data-testid="issue-card" onClick={() => open(i.id)}>
                    <span className="issues-title">{i.title}</span>
                    <span className="row wrap"><span className="badge">{typeLabel(i.type)}</span><PriorityBadge priority={i.priority} /></span>
                    <span className="faint issues-meta">{i.key} · {i.mine ? 'You' : i.reporter.name ?? 'Unknown'} · {ago(i.updatedAt)}{i.replies ? ` · ${i.replies} ${i.replies === 1 ? 'response' : 'responses'}` : ''}</span>
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      )}
      {raising ? <RaiseIssue onClose={() => setRaising(false)} onRaised={() => void load()} /> : null}
      {openId ? <IssueView key={openId} id={openId} admin={admin} onClose={() => open(null)} onChanged={() => void load()} /> : null}
    </div>
  );
}

function RaiseIssue({ onClose, onRaised }: { onClose: () => void; onRaised: () => void }) {
  const toast = useUi((s) => s.toast);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<IssueType>('bug');
  const [priority, setPriority] = useState<IssuePriority>('medium');
  const [area, setArea] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    setBusy(true); setError('');
    try {
      const r = await issueApi.raise({ title, description, type, priority, area });
      toast(`${r.issue.key} reported to the administrator`, 'success'); onRaised(); onClose();
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  return (
    <Modal title="Report an issue" onClose={onClose} width={560} sticky buttons={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn primary" data-testid="issue-submit" disabled={busy || title.trim().length < 3 || !description.trim()} aria-busy={busy || undefined} onClick={submit}>Submit issue</button>
    </>}>
      <div className="v2-stack">
        <p className="faint">Everyone who can sign in will see this issue and the responses to it.</p>
        <Field label="Summary" hint="One line, at least 3 characters."><input className="input" data-testid="issue-title" maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <div className="issues-pair">
          <Field label="Type"><select className="select" data-testid="issue-type" value={type} onChange={(e) => setType(e.target.value as IssueType)}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Priority"><select className="select" data-testid="issue-priority" value={priority} onChange={(e) => setPriority(e.target.value as IssuePriority)}>{PRIORITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        </div>
        <Field label="Where did it happen? (optional)" hint="For example the project and the page."><input className="input" data-testid="issue-area" maxLength={150} value={area} onChange={(e) => setArea(e.target.value)} /></Field>
        <Field label="Description" hint="What you did, what you expected and the exact message shown."><textarea className="input issues-text" data-testid="issue-description" rows={6} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        {error ? <Callout tone="danger">{error}</Callout> : null}
      </div>
    </Modal>
  );
}

function IssueView({ id, admin, onClose, onChanged }: { id: number; admin: boolean; onClose: () => void; onChanged: () => void }) {
  const toast = useUi((s) => s.toast);
  const [data, setData] = useState<IssueDetail | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { issueApi.get(id).then(setData).catch((e) => setError(errText(e))); }, [id]);

  const run = async (fn: () => Promise<IssueDetail>, done: string) => {
    setBusy(true); setError('');
    try { setData(await fn()); onChanged(); toast(done, 'success'); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const i = data?.issue;
  return (
    <Modal title={i ? `${i.key}: ${i.title}` : 'Issue'} onClose={onClose} width={680} sticky={!!reply.trim()} buttons={<button type="button" className="btn" onClick={onClose}>Close</button>}>
      <div className="v2-stack" data-testid="issue-detail">
        {error ? <Callout tone="danger">{error}</Callout> : null}
        {!data || !i ? (error ? null : <Loading />) : <>
          <div className="row wrap"><span data-testid="issue-status"><StatusBadge status={i.status} /></span><span className="badge">{typeLabel(i.type)}</span><PriorityBadge priority={i.priority} /></div>
          <p className="faint">Reported by {i.reporter.name ?? 'Unknown'}{i.reporter.role ? ` (${globalLabel(i.reporter.role as GlobalRole)})` : ''} on {fmtDate(i.createdAt)}{i.area ? ` · ${i.area}` : ''}</p>
          <p className="issues-body">{i.description}</p>
          {admin ? (
            <div className="issues-pair">
              <Field label="Status"><select className="select" data-testid="issue-set-status" disabled={busy} value={i.status} onChange={(e) => void run(() => issueApi.update(id, { status: e.target.value as IssueStatus }), 'Status updated')}>{STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
              <Field label="Priority"><select className="select" data-testid="issue-set-priority" disabled={busy} value={i.priority} onChange={(e) => void run(() => issueApi.update(id, { priority: e.target.value as IssuePriority }), 'Priority updated')}>{PRIORITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            </div>
          ) : null}
          <h3>Activity</h3>
          {data.replies.length === 0 ? <p className="faint">No response from the administrator yet.</p> : (
            <ul className="issues-replies">
              {data.replies.map((r) => (
                <li key={r.id} data-testid="issue-reply">
                  <span className="faint">{r.by ?? 'Administrator'} · {fmtDate(r.at)}</span>
                  {r.statusTo ? <span className="issues-move">Status: {statusLabel(r.statusFrom ?? 'open')} → {statusLabel(r.statusTo)}</span> : null}
                  {r.body ? <span className="issues-body">{r.body}</span> : null}
                </li>
              ))}
            </ul>
          )}
          {admin ? (
            <div className="v2-stack">
              <Field label="Response"><textarea className="input issues-text" data-testid="issue-reply-text" rows={4} maxLength={5000} value={reply} onChange={(e) => setReply(e.target.value)} /></Field>
              <div><button type="button" className="btn primary" data-testid="issue-reply-send" disabled={busy || !reply.trim()} aria-busy={busy || undefined}
                onClick={() => void run(async () => { const r = await issueApi.reply(id, { body: reply }); setReply(''); return r; }, 'Response sent')}>Send response</button></div>
            </div>
          ) : null}
        </>}
      </div>
    </Modal>
  );
}
