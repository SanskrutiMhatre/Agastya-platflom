// WP-22 (UX-009, 06 section 9.2): the Project Manager's review comments, inside the editors.
//
// The comments used to be readable only on the Release page, so an author fixing a text had to leave the editor to see what was asked. The
// editor header now carries a "Comments" button with the number still open; it opens a panel beside the document that lists them (the open
// data module's first in the S1000D editor), steps through them (Alt+Shift+N next, Alt+Shift+P previous: useHostKeys), opens the data module a
// comment is about, and marks a comment done or reopens it, on the same server record the Release page shows. Nothing is anchored inside the
// editing surface itself: the "Moved or changed" logic of ReviewReader stays where it is (the Release page's reading view).
//
// Phase 3 (P3-1): in a live document a reviewer (or an author) comments while the others type: "Comment on the selection" pins the
// comment to the selected words with Yjs relative positions (they follow the words through everyone's edits), every comment panel of the
// project reloads at once (the socket's { type: 'comments' }), and "Show" puts the caret on the commented words.
//
// PDF review threads in the same tab (bug fix 2026-11-29, owner): comments, suggestions and remarks made on the generated PDF were only on
// the PDF review page, so the Comments tab said "0 open" while the PDF pane said "Review (1 open)". The tab now lists them under "PDF
// review"; Show opens the data module / section they are about and brings the PDF pane to their page (lib/pdfJump.ts).
//
// ONE comments surface (bug fix 2026-11-29): the UI redesign added the Properties panel's Comments tab but kept the WP-22 floating panel, so the
// header's Comments button opened a second copy of the same list over the tab. Now the page passes a `surface`: "shown" IS its Comments tab
// being on screen, and the button and Alt+Shift+N/P open or leave that tab (Escape closes only the floating panel). The floating panel is only drawn where the page has no
// Properties panel to show (the JSS/JSG editors on a narrow window).

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { pdfReviewApi, type PdfAnnotation } from '../../api/pdfReview';
import { EDITOR_PDF_KEYS, KIND_LABEL, STATUS_LABEL, authorOf, editorLink } from '../../lib/pdfReview';
import { contentApi, type ReviewComment } from '../../api';
import { Icon } from '../../components/Icon';
import { Badge, ago, errText, fmtDate } from '../../components/ui';
import { may, type Can } from '../../lib/roles';
import { useUi } from '../../store/ui';
import { subscribe } from '../../lib/progress';
import type { ReviewAnchor } from '../../api';
import '../../styles/pages/editor-host.css';   // WP-35 second pass: the comments panel's styles load with the editor chunks

export interface EditorCommentsState {
  comments: ReviewComment[];
  open: ReviewComment[];
  reload: () => void;
  shown: boolean;
  setShown: (v: boolean) => void;
  /** the comment the author is on (stepping moves it) */
  at: number | null;
  step: (dir: 1 | -1) => void;
  canResolve: boolean;
  /** Phase 3: this person may add a comment */
  canComment: boolean;
}

/** Phase 3: what a page offers the panel to pin a new comment (the selection) and to show a pinned one. */
export interface CommentPinning {
  /** the open document and the anchor of its selection, or null (nothing selected, not a document) */
  anchor(): { file: string; anchor: ReviewAnchor } | null;
  /** put the caret on a comment's words (true when it could) */
  reveal?(file: string, anchor: ReviewAnchor): boolean;
}

/** The comments of the project, the open ones of `activeFile` first. Loaded once, again after a change, and when the panel opens. */
/** `surface`: where the comments are shown, when the page owns it (its Properties panel's Comments tab); without it the floating panel's own flag. */
export interface CommentsSurface { shown: boolean; setShown: (v: boolean) => void }

export function useEditorComments(projectId: string, can: Can, activeFile?: string | null, onOpen?: (c: ReviewComment) => void, surface?: CommentsSurface): EditorCommentsState {
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [ownShown, setOwnShown] = useState(false);
  const shown = surface ? surface.shown : ownShown;
  const setShown = surface ? surface.setShown : setOwnShown;
  const [at, setAt] = useState<number | null>(null);
  const readable = may(can, 'release.read');
  const reload = useCallback(() => {
    if (!readable) return;
    contentApi.release(projectId).then((r) => setComments(r.review.comments), () => undefined);
  }, [projectId, readable]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { if (shown) reload(); }, [shown, reload]);
  // P3-1: a comment made or resolved by anyone reaches every open panel without a refresh
  useEffect(() => subscribe((m) => { if (m.projectId === projectId && m.type === 'comments') reload(); }), [projectId, reload]);
  const open = useMemo(() => {
    const list = comments.filter((c) => !c.resolved);
    return activeFile ? [...list.filter((c) => c.dmFile === activeFile), ...list.filter((c) => c.dmFile !== activeFile)] : list;
  }, [comments, activeFile]);
  const step = useCallback((dir: 1 | -1) => {
    if (!open.length) { setShown(true); return; }
    setShown(true);
    setAt((i) => {
      const n = i === null ? (dir === 1 ? 0 : open.length - 1) : (i + dir + open.length) % open.length;
      const c = open[n]; if (c && onOpen && c.dmFile && c.dmFile !== activeFile) onOpen(c);
      return n;
    });
  }, [open, onOpen, activeFile, setShown]);
  return { comments, open, reload, shown, setShown, at, step, canResolve: may(can, 'review.comment'), canComment: may(can, 'review.comment') };
}

/** The PDF review threads of the project (every PDF), kept current by the socket's 'pdf-annotations' notices. */
export function useProjectPdfThreads(projectId: string, readable = true): PdfAnnotation[] {
  const [list, setList] = useState<PdfAnnotation[]>([]);
  const load = useCallback(() => { if (readable) pdfReviewApi.all(projectId).then((r) => setList(r.annotations), () => undefined); }, [projectId, readable]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => subscribe((m) => { if (m.projectId === projectId && m.type === 'pdf-annotations') load(); }), [projectId, load]);
  return list;
}

/** The header button: "Comments" with the number still open. Absent when the project has no comment at all. */
/** `always` (Phase 3): shown with no comments yet too, so the first comment can be made on a live document */
/** `pdfOpen`: the open PDF review threads, listed in the same tab and counted with the review comments */
export function CommentsButton({ state, always = false, pdfOpen = 0 }: { state: EditorCommentsState; always?: boolean; pdfOpen?: number }) {
  if (!state.comments.length && !always && !pdfOpen) return null;
  const n = state.open.length + pdfOpen;
  return (
    <button className={`btn btn-sm${state.shown ? ' is-on' : ''}`} onClick={() => state.setShown(!state.shown)} aria-expanded={state.shown} aria-controls="editor-comments"
      data-testid="editor-comments" title={`Review comments: ${n} open (next Alt+Shift+N, previous Alt+Shift+P)`} aria-keyshortcuts="Alt+Shift+N Alt+Shift+P">
      <Icon name="comment" size={12} />Comments{n ? <span className="v2-count" data-testid="editor-comments-open">{n}</span> : null}
    </button>
  );
}

/** The comments list. `inline`: the Properties panel's Comments tab (UI redesign, mockup editor.html), drawn whenever its tab is, without the
 *  floating frame. Without `inline`: the floating panel, for a page with no Properties panel on screen. Only one of the two is ever drawn, so
 *  both carry the same test ids. */
export function CommentsPanel({ projectId, state, activeFile, onOpen, inline = false, pinning, pdfThreads }: { projectId: string; state: EditorCommentsState; activeFile?: string | null; onOpen?: (c: ReviewComment) => void; inline?: boolean; pinning?: CommentPinning; pdfThreads?: PdfAnnotation[] }) {
  const toast = useUi((s) => s.toast);
  const navigate = useNavigate();
  const [done, setDone] = useState(false);
  const ownPdf = useProjectPdfThreads(projectId, !pdfThreads);   // every project member may read the PDF review
  const pdfAll = pdfThreads ?? ownPdf;

  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const add = async () => {
    const at = pinning?.anchor() ?? null;
    if (!draft.trim()) return;
    if (!at) { toast('Select the words the comment is about in the document first.', 'info'); return; }
    setBusy(true);
    try { await contentApi.addComment(projectId, draft.trim(), at.file, at.anchor); setDraft(''); toast('Comment added', 'success'); state.reload(); }
    catch (e) { toast(errText(e), 'error'); } finally { setBusy(false); }
  };
  if (!state.shown && !inline) return null;
  const list = done ? state.comments : state.open;
  const current = state.at !== null ? state.open[state.at] : null;
  const resolve = async (c: ReviewComment, resolved: boolean) => {
    setBusy(true);
    try { await contentApi.resolveComment(projectId, c.id, resolved); toast(resolved ? 'Marked as done' : 'Reopened', 'success'); state.reload(); }
    catch (e) { toast(errText(e), 'error'); } finally { setBusy(false); }
  };
  return (
    <aside className={inline ? 'v2-edcomments is-inline' : 'v2-edcomments'} id="editor-comments" aria-label="Review comments" data-testid="comments-panel">
      <div className="v2-edcomments-head">
        {inline ? null : <b>Review comments</b>}<span className="v2-hint">{state.open.length} open</span>
        <span className="spacer" />
        <button className="icon-btn" onClick={() => state.step(-1)} title="Previous comment (Alt+Shift+P)" aria-label="Previous comment" data-testid="comment-prev" disabled={!state.open.length}><Icon name="up" size={14} /></button>
        <button className="icon-btn" onClick={() => state.step(1)} title="Next comment (Alt+Shift+N)" aria-label="Next comment" data-testid="comment-next" disabled={!state.open.length}><Icon name="down" size={14} /></button>
        {inline ? null : <button className="icon-btn" onClick={() => state.setShown(false)} title="Close" aria-label="Close the comments" data-testid="comments-close"><Icon name="close" size={14} /></button>}
      </div>
      {pinning && state.canComment && activeFile ? (
        <div className="v2-edcomments-new">
          <textarea className="input" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Comment on the selected words…" aria-label="New comment" data-testid="comment-new" />
          <button className="btn btn-sm btn-primary" disabled={busy || !draft.trim()} onClick={() => void add()} title="Pin the comment to the words selected in the document" data-testid="comment-add"><Icon name="comment" size={12} />Comment on the selection</button>
        </div>
      ) : null}
      <label className="v2-row v2-hint v2-edcomments-done"><input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} />Show the comments marked done</label>
      <div className="v2-edcomments-list">
        {list.length === 0 ? <p className="v2-hint v2-edcomments-empty">No open comments.</p> : list.map((c) => (
          <div key={c.id} className={`v2-rv ${c.kind === 'changes' ? 'changes' : ''} ${c.resolved ? 'done' : ''}${current?.id === c.id ? ' is-current' : ''}`} data-testid="editor-comment" data-current={current?.id === c.id || undefined}>
            <div className="v2-rv-head">
              <b>{c.byName ?? c.by ?? 'Someone'}</b>
              {c.kind === 'changes' ? <Badge tone="bad">Sent back</Badge> : null}
              <span className="v2-hint" title={fmtDate(c.at)}>{ago(c.at)}</span>
            </div>
            {c.dmFile ? <div className="v2-hint v2-trunc" title={c.dmFile}>{c.dmFile === activeFile ? (activeFile.includes('/') ? 'This document' : 'This data module') : c.dmFile}{c.anchor ? ` · on “${c.anchor.text.slice(0, 50)}${c.anchor.text.length > 50 ? '…' : ''}”` : ''}</div> : null}
            <p className="v2-rv-body">{c.body}</p>
            <div className="v2-row v2-edcomment-acts">
              {c.dmFile && c.dmFile === activeFile && c.anchor?.y && pinning?.reveal ? <button className="btn btn-sm" onClick={() => { if (!pinning.reveal!(c.dmFile!, c.anchor!)) toast('Those words are no longer in the document.', 'info'); }} data-testid="editor-comment-show"><Icon name="search" size={12} />Show</button> : null}
              {c.dmFile && onOpen && c.dmFile !== activeFile ? <button className="btn btn-sm" onClick={() => onOpen(c)} data-testid="editor-comment-open"><Icon name="editor" size={12} />Open the data module</button> : null}
              {state.canResolve ? <button className="btn btn-sm" disabled={busy} onClick={() => void resolve(c, !c.resolved)} data-testid="editor-comment-done"><Icon name="check" size={12} />{c.resolved ? 'Reopen' : 'Done'}</button> : null}
            </div>
          </div>
        ))}
      </div>
      <PdfThreads projectId={projectId} list={pdfAll} done={done} activeFile={activeFile}
        show={(a) => navigate(editorLink(projectId, a) ?? `/projects/${encodeURIComponent(projectId)}/editor?page=${a.anchorState === 'orphaned' ? a.page : a.anchor.page}`)} />
    </aside>
  );
}

/** "PDF review": the threads made on the generated PDF (the open ones, or all with "Show the comments marked done"), in page order. */
function PdfThreads({ projectId, list, done, activeFile, show }: { projectId: string; list: PdfAnnotation[]; done: boolean; activeFile?: string | null; show: (a: PdfAnnotation) => void }) {
  const open = list.filter((a) => a.status === 'open').length;
  const shown = (done ? list : list.filter((a) => a.status === 'open')).slice().sort((x, y) => x.page - y.page || x.createdAt.localeCompare(y.createdAt));
  const review = (a: PdfAnnotation): string => `/projects/${encodeURIComponent(projectId)}/review-pdf?key=${encodeURIComponent(a.fileKey)}&a=${encodeURIComponent(a.id)}`;
  return (
    <div className="v2-edcomments-pdf" data-testid="editor-pdf-review">
      <div className="v2-edcomments-head"><b>PDF review</b><span className="v2-hint" data-testid="editor-pdf-review-open">{open} open</span></div>
      <div className="v2-edcomments-list">
        {shown.length === 0 ? <p className="v2-hint v2-edcomments-empty">No open comments on the PDF.</p> : shown.map((a) => {
          const inPane = EDITOR_PDF_KEYS.has(a.fileKey);
          const where = a.source ? (a.source.file && a.source.file === activeFile ? 'This data module' : a.source.title) : null;
          return (
            <div key={a.id} className={`v2-rv ${a.status !== 'open' ? 'done' : ''}`} data-testid="editor-pdf-comment" data-id={a.id} data-page={a.page}>
              <div className="v2-rv-head">
                <b>{authorOf(a)}</b>
                <Badge tone={a.kind === 'suggestion' ? 'accent' : a.kind === 'remark' ? 'info' : undefined}>{KIND_LABEL[a.kind]}</Badge>
                {a.status !== 'open' ? <Badge tone={a.status === 'rejected' ? 'bad' : 'ok'}>{STATUS_LABEL[a.status]}</Badge> : null}
                {a.required && a.status === 'open' ? <Badge tone="bad">Required</Badge> : null}
                <span className="v2-hint" title={fmtDate(a.createdAt)}>page {a.page} · {ago(a.createdAt)}</span>
              </div>
              {where || a.anchor.quote ? <div className="v2-hint v2-trunc" title={a.anchor.quote?.exact ?? where ?? ''}>{where ?? ''}{where && a.anchor.quote ? ' · ' : ''}{a.anchor.quote ? `on “${a.anchor.quote.exact.slice(0, 50)}${a.anchor.quote.exact.length > 50 ? '…' : ''}”` : ''}</div> : null}
              {a.body ? <p className="v2-rv-body">{a.body}</p> : null}
              {a.kind === 'suggestion' ? <p className="v2-rv-body">Replace with: “{a.replacement ?? ''}”</p> : null}
              {a.replies.length ? <div className="v2-hint">{a.replies.length} repl{a.replies.length === 1 ? 'y' : 'ies'}</div> : null}
              <div className="v2-row v2-edcomment-acts">
                {inPane ? <button className="btn btn-sm" onClick={() => show(a)} data-testid="editor-pdf-comment-show" title={a.source ? 'Open what this comment is about, and the PDF at its page' : 'Show the PDF at this comment\'s page'}><Icon name="search" size={12} />Show</button> : null}
                <Link className="btn btn-sm" to={review(a)} data-testid="editor-pdf-comment-review"><Icon name="comment" size={12} />Reply in PDF review</Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
