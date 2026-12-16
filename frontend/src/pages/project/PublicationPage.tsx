// Publication: arrange data modules into chapters and build the final manual.
//
// The tree logic (where a dropped chapter or module lands, without ever losing or duplicating one)
// is Agastya V1's pmcTree, reused and unit-tested; this screen is its interface, drawn as the owner-approved mockup 4
// (docs/audit/mockups/publication.html), rearranged by the owner's request of 2026-11-30: the Arrange view has the chapters as a checklist
// tree on one side (a ticked row is in the publication; untick it to take it out) and the unassigned DMCs on the other (drag one into a
// chapter, or tick it to add it to the selected chapter; drag a module back to unassign it), with up/down buttons for keyboard users; the
// PDF preview view shows the built PDF on a themed canvas. The build settings with the list of builds stay on the right in both.
// 2026-12-15 (owner): the unassigned DMCs are a multi-selection. A tick selects a module (Shift+click: the range from the last one ticked;
// "Select all shown" ticks what the search and label show), "Add to <chapter>" places every selected module there in list order, and dragging a
// selected module carries every selected module. Before, the tick added that one module at once (at the top level when no chapter was selected)
// and a drag carried one module only.

import { Link } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from 'react';
import '../../styles/pages/structure.css';   // WP-35: this page's styles load with its chunk
import { useNavigate } from 'react-router-dom';
import { contentApi, workspaceApi, type DmSummary } from '../../api';
import { confirmDialog } from '../../lib/dialogs';
import { Icon } from '../../components/Icon';
import { LazyPdfViewer } from '../../components/pdf/LazyPdfViewer';
import type { OutlinePage, PdfView } from '../../components/pdf/PdfJsViewer';
import { PublishRefusal } from '../../components/PublishRefusal';
import { Alert, Empty, Field, Loading, Modal, PromptModal, Spinner, ago, errText, useAsync } from '../../components/ui';
import { canWrite, useProject } from '../../layouts/ProjectShell';
import { useLeaveGuard } from '../../lib/leaveGuard';
import { useProgress } from '../../lib/progress';
import { countOf, dropTarget, getAt, insertAt, moveTo, removeAt, shiftBy, updateAt, type DropWhere, type Path, type PmEntry } from '../../lib/pmcTree';
import { pmcApi, poolToEntry } from '../../api/pmc';
import { dmManagerApi, type PmRefs } from '../../api/dmManager';
import { LabelTags } from '../../components/DmLabels';
import { refusalOf, type Refusal } from '../../lib/waivers';
import { PublishWaivers } from './PublishWaivers';
import { useUi } from '../../store/ui';
import { WatermarkChoice } from '../../components/WatermarkChoice';
import { ReferencePublication, referenceEntry, referenceName } from '../../components/PublicationRefs';
import { markNote, type PdfMark } from '../../lib/watermark';
import { MoreRows, useProgressive } from '../../components/windowing';
import { BuildList, LastBuildBadge, PubStatus, PubTopbar, pagesFromOutline, paperShort, sheetWidth, useBuilds, type PageNode } from './pubChrome';

const keyOf = (p: Path) => p.join('.');
const pathOf = (k: string) => k.split('.').map(Number);
const baseName = (href: string) => href.replace(/\\/g, '/').replace(/^.*\//, '').toLowerCase();
const dmcFrom = (a: Record<string, string> = {}) =>
  [a.modelIdentCode, a.systemDiffCode, a.systemCode, `${a.subSystemCode ?? ''}${a.subSubSystemCode ?? ''}`, a.assyCode, `${a.disassyCode ?? ''}${a.disassyCodeVariant ?? ''}`, `${a.infoCode ?? ''}${a.infoCodeVariant ?? ''}`, a.itemLocationCode].map((x) => x ?? '').join('-');

interface Described { title: string; sub: string; code: string; issue: string; found: boolean; file?: string }

function describe(e: PmEntry, byFile: Map<string, DmSummary>, byCode: Map<string, DmSummary>, refs?: PmRefs): Described {
  if (e.type === 'include') {
    const hit = byFile.get(baseName(e.href ?? ''));
    return hit ? { title: e.title || hit.techName || hit.file, sub: hit.infoName, code: hit.dmc, issue: `${hit.issueNumber}-${hit.inWork}`, found: true, file: hit.file }
      : { title: e.title || e.href || 'Missing module', sub: e.href ?? '', code: '', issue: '', found: false };
  }
  if (e.type === 'dm') {
    const code = dmcFrom((e as { dmCode?: Record<string, string> }).dmCode);
    const hit = byCode.get(code);
    return { title: e.title || (e as { techName?: string }).techName || hit?.techName || code, sub: (e as { infoName?: string }).infoName ?? hit?.infoName ?? '', code, issue: hit ? `${hit.issueNumber}-${hit.inWork}` : '', found: !!hit, file: hit?.file };
  }
  return referenceName(e as unknown as Record<string, unknown>, refs);
}

/** `pool`: the unassigned modules being dragged (every selected one when the dragged row is selected, else that row alone) */
interface DragState { from: string | null; pool: DmSummary[] | null; over: string | null; where: DropWhere | null }

/** What the pointer carries while several modules are dragged ("3 data modules"), instead of the picture of one row. */
function dragLabel(ev: DragEvent, text: string): void {
  const g = document.createElement('div');
  g.className = 'pub-drag-count'; g.textContent = text;
  document.body.appendChild(g);
  ev.dataTransfer.setDragImage(g, 12, 12);
  window.setTimeout(() => g.remove(), 0);
}

const LAYOUTS: Record<string, string> = { 'xignal-s1000d': 'Xignal S1000D', default: 'Plain style (older projects)' };

export function PublicationPage() {
  const { id, role, can, summary, reload } = useProject();
  const nav = useNavigate();
  const toast = useUi((s) => s.toast);
  const progress = useProgress(id);
  const data = useAsync(async () => ({ pm: await contentApi.pmc(id), dms: await contentApi.dms(id) }), [id]);
  // the labels (which manuals a module is meant for): the unassigned list can be narrowed to one of them
  const marks = useAsync(() => dmManagerApi.overview(id), [id]);
  const [label, setLabel] = useState('');
  const labelsOf = useMemo(() => new Map((marks.data?.dms ?? []).map((d) => [d.file, d.labels])), [marks.data]);
  const writable = canWrite(can);
  const ownerSettings = !!can['project.rename'];

  const [entries, setEntries] = useState<PmEntry[]>([]);
  const [meta, setMeta] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);
  const [undo, setUndo] = useState<PmEntry[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set());   // the ticked unassigned modules (file names)
  const anchor = useRef<string | null>(null);                                    // the last one ticked: Shift+click ticks the range from it
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<'save' | 'build' | null>(null);
  const [rename, setRename] = useState<{ key: string; title: string } | null>(null);
  const [naming, setNaming] = useState(false);
  const [error, setError] = useState('');
  const [refusal, setRefusal] = useState<Refusal | null>(null);   // the server's publish gate said no: what it found, and (for a missing BREX) the waiver
  const [waiverTick, setWaiverTick] = useState(0);
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [view, setView] = useState<'arrange' | 'pdf'>('arrange');
  const [overPool, setOverPool] = useState(false);
  const [outline, setOutline] = useState<OutlinePage[] | null>(null);
  const [pdfView, setPdfView] = useState<PdfView | null>(null);
  const [startW] = useState(sheetWidth);
  const importRef = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const [referring, setReferring] = useState(false);
  const [more, setMore] = useState(false);
  const moreRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!more) return;
    const off = (ev: MouseEvent | KeyboardEvent) => { if (ev instanceof KeyboardEvent ? ev.key === 'Escape' : !moreRef.current?.contains(ev.target as Node)) setMore(false); };
    document.addEventListener('mousedown', off); document.addEventListener('keydown', off);
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', off); };
  }, [more]);

  useEffect(() => { if (data.data) { setEntries(data.data.pm.entries as PmEntry[]); setMeta((data.data.pm.meta ?? {}) as Record<string, unknown>); setDirty(false); setUndo(null); } }, [data.data]);

  const dms = data.data?.dms ?? [];
  const byFile = useMemo(() => new Map(dms.map((d) => [d.file.toLowerCase(), d])), [dms]);
  const byCode = useMemo(() => new Map(dms.map((d) => [d.dmc, d])), [dms]);

  const placed = useMemo(() => {
    const files = new Set<string>();
    (function walk(list: PmEntry[]) { for (const e of list) { if (e.type === 'folder') walk(e.children ?? []); else { const d = describe(e, byFile, byCode); if (d.file) files.add(d.file); } } })(entries);
    return files;
  }, [entries, byFile, byCode]);
  const pool = useMemo(() => dms.filter((d) => !placed.has(d.file)).filter((d) => (!label || labelsOf.get(d.file)?.includes(label)) && (!q || `${d.techName} ${d.infoName} ${d.dmc} ${d.file}`.toLowerCase().includes(q.toLowerCase()))), [dms, placed, q, label, labelsOf]);
  const poolDrawn = useProgressive(pool.length, `${q}|${label}`);       // WP-18 (FE-030): a large pool draws its first rows, more on scroll
  // the selection keeps modules a search or label hides (ticked across searches); a module that is placed, or no longer exists, leaves it
  const pickedList = useMemo(() => dms.filter((d) => picked.has(d.file) && !placed.has(d.file)), [dms, picked, placed]);
  useEffect(() => { setPicked((s) => (pickedList.length === s.size ? s : new Set(pickedList.map((d) => d.file)))); }, [pickedList]);
  const shownPicked = pool.filter((d) => picked.has(d.file)).length;
  const counts = useMemo(() => countOf(entries), [entries]);
  const missing = useMemo(() => { let n = 0; (function walk(list: PmEntry[]) { for (const e of list) { if (e.type === 'folder') walk(e.children ?? []); else if (e.type !== 'pmRef' && !describe(e, byFile, byCode).found) n++; } })(entries); return n; }, [entries, byFile, byCode]);
  // where the publication's references lead, and what it may refer to
  const hasRefs = useMemo(() => (function any(list: PmEntry[]): boolean { return list.some((e) => e.type === 'pmRef' || (e.type === 'folder' && any(e.children ?? []))); })(entries), [entries]);
  const refData = useAsync(() => (hasRefs ? dmManagerApi.publicationRefs(id, 'main') : Promise.resolve(undefined)), [id, hasRefs, data.data?.pm.hash]);
  const refs = refData.data ?? undefined;
  const brokenRefs = useMemo(() => { let n = 0; (function walk(list: PmEntry[]) { for (const e of list) { if (e.type === 'folder') walk(e.children ?? []); else if (e.type === 'pmRef' && !referenceName(e as unknown as Record<string, unknown>, refs).found) n++; } })(entries); return n; }, [entries, refs]);
  // the page each chapter and module starts on in the built PDF (its bookmarks), shown at the right of the row as the mockup does ("p.19")
  const pages = useMemo(() => {
    const nodes = (list: PmEntry[], path: Path): PageNode[] => list.map((e, i) => {
      const p = [...path, i];
      return e.type === 'folder' ? { key: keyOf(p), title: e.title || '', kids: nodes(e.children ?? [], p) } : { key: keyOf(p), title: describe(e, byFile, byCode, refs).title };
    });
    return pagesFromOutline(outline, nodes(entries, []));
  }, [outline, entries, byFile, byCode, refs]);

  /** Tick or untick a module; with Shift, every module shown between the last one ticked and this one takes this one's new state. */
  const pick = (d: DmSummary, range: boolean) => {
    const on = !picked.has(d.file);
    const from = range && anchor.current ? pool.findIndex((x) => x.file === anchor.current) : -1;
    const to = pool.findIndex((x) => x.file === d.file);
    const list = from >= 0 && to >= 0 ? pool.slice(Math.min(from, to), Math.max(from, to) + 1) : [d];
    setPicked((s) => { const n = new Set(s); for (const x of list) { if (on) n.add(x.file); else n.delete(x.file); } return n; });
    anchor.current = d.file;
  };
  const pickShown = (on: boolean) => setPicked((s) => { const n = new Set(s); for (const x of pool) { if (on) n.add(x.file); else n.delete(x.file); } return n; });
  const addPicked = () => { if (!pickedList.length) return; addModules(pickedList); if (entries.length) { setPicked(new Set()); anchor.current = null; } };

  const apply = useCallback((next: PmEntry[]) => { setUndo(entries); setEntries(next); setDirty(true); setError(''); }, [entries]);

  // ── editing ──────────────────────────────────────────────────────────────
  const addChapter = (title: string) => apply(insertAt(entries, [], entries.length, { type: 'folder', title, children: [] }));
  const target = (): { parentPath: Path; index: number } => {
    const sel = selected ? pathOf(selected) : null;
    const node = sel ? getAt(entries, sel) : undefined;
    return node?.type === 'folder' ? { parentPath: sel!, index: (node.children ?? []).length } : { parentPath: [], index: entries.length };
  };
  const entryOf = (d: DmSummary) => poolToEntry({ file: d.file, techName: d.techName, infoName: d.infoName, dmCode: d.dmCodeAttrs, identExtension: d.identExtension, issueInfo: d.issueInfoAttrs, language: d.languageAttrs });
  const addModules = (list: DmSummary[]) => {
    if (entries.length === 0) { setError('Add a chapter first, then place data modules in it.'); return; }
    const { parentPath, index } = target();
    apply(list.reduce((next, d, i) => insertAt(next, parentPath, index + i, entryOf(d)), entries));
  };
  const addModule = (d: DmSummary) => { addModules([d]); unpick([d]); };
  const unpick = (list: DmSummary[]) => setPicked((s) => { if (!list.some((d) => s.has(d.file))) return s; const n = new Set(s); for (const d of list) n.delete(d.file); return n; });
  const remove = (k: string) => { apply(removeAt(entries, pathOf(k)).entries); if (selected === k) setSelected(null); };
  const shift = (k: string, delta: -1 | 1) => { const next = shiftBy(entries, pathOf(k), delta); if (next !== entries) apply(next); };
  const toggleOpen = (k: string) => setClosed((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const onDrop = (key: string, where: DropWhere) => {
    if (!drag) return;
    const to = pathOf(key);
    const { parentPath, index } = dropTarget(entries, to, where);
    if (drag.pool) { const list = drag.pool; apply(list.reduce((next, d, i) => insertAt(next, parentPath, index + i, entryOf(d)), entries)); unpick(list); }
    else if (drag.from) { const next = moveTo(entries, pathOf(drag.from), parentPath, index); if (next !== entries) apply(next); }
    setDrag(null);
  };
  // a placed module dragged back onto the unassigned list leaves the publication (chapters are removed with their own button)
  const canUnassign = writable && !!drag?.from && getAt(entries, pathOf(drag.from))?.type !== 'folder';
  const endDrag = () => { setDrag(null); setOverPool(false); };
  const zone = (ev: DragEvent, isFolder: boolean): DropWhere => {
    if (isFolder && drag?.pool) return 'inside';      // an unassigned module dropped anywhere on a chapter goes into it
    const r = ev.currentTarget.getBoundingClientRect(); const y = (ev.clientY - r.top) / r.height;
    return y < 0.28 ? 'before' : y > 0.72 ? 'after' : isFolder ? 'inside' : 'after';
  };

  const save = async (): Promise<boolean> => {
    setBusy('save'); setError('');
    try {
      const allowEmpty = counts.total === 0 && await confirmDialog({ title: 'Save an empty publication?', message: 'This saves a publication with no content. Continue?', confirmLabel: 'Save' });
      const r = await pmcApi.save(id, { meta, entries } as Parameters<typeof pmcApi.save>[1], allowEmpty, data.data!.pm.hash ?? 'new');      // WP-11: the version this screen loaded
      setDirty(false); setUndo(null);
      toast(`Saved: ${r.counts.dms} data module${r.counts.dms === 1 ? '' : 's'} in ${r.counts.folders} chapter${r.counts.folders === 1 ? '' : 's'}`, 'success');
      data.reload(); reload();
      return true;
    } catch (e) { setError(errText(e)); return false; } finally { setBusy(null); }
  };
  const [watermark, setWatermark] = useState<PdfMark | undefined>(undefined);   // this build's; undefined: the project's setting
  const build = async (allowRuleBreaks = false) => {
    if (dirty && !(await save())) return;
    setBusy('build'); progress.clear(); setError(''); setRefusal(null);
    try { const r = await contentApi.build(id, undefined, allowRuleBreaks, watermark); setView('pdf'); toast(`Publication built in ${((r.totalMs ?? 0) / 1000).toFixed(1)} s${r.watermark === undefined ? '' : `, ${markNote(r.watermark)}`}${r.ruleBreaks?.length ? `, with ${r.ruleBreaks.length} business rule break${r.ruleBreaks.length === 1 ? '' : 's'} not fixed` : ''}`, 'success'); reload(); }
    catch (e) {
      // a refusal of the publish gate: its findings, in their own scroll area, with "Generate anyway" when every finding is one a draft may be
      // built past and the waiver for a missing BREX (2026-12-15: a rules-only refusal showed the button without the list, any other the list without it)
      const r = refusalOf(e);
      if (r) setRefusal(r); else setError(errText(e));
    } finally { setBusy(null); }
  };
  const importPm = async (file: File | undefined) => {
    if (!file) return;
    if (!(await confirmDialog({ title: 'Replace the publication?', message: `Replace this project's publication with "${file.name}"? The current one is kept as publication.xml.bak.`, confirmLabel: 'Replace', danger: true }))) { if (importRef.current) importRef.current.value = ''; return; }
    try { const r = await pmcApi.import(id, file); toast(`Imported ${r.counts.dms} modules in ${r.counts.folders} chapters${r.missingModules.length ? `; ${r.missingModules.length} not in this project` : ''}`, r.missingModules.length ? 'info' : 'success'); data.reload(); reload(); }
    catch (e) { setError(errText(e)); }
    if (importRef.current) importRef.current.value = '';
  };
  // another publication added INTO this one, as a chapter (the server copies the modules it needs and saves the publication)
  const includePm = async (source: string | File) => {
    setAdding(false);
    if (dirty && !(await save())) return;
    setError('');
    try {
      const hash = dirty ? (await contentApi.pmc(id)).hash : data.data!.pm.hash;        // a save just made has a newer version than the one loaded
      const r = await pmcApi.include(id, source, hash ?? 'new');
      const notes = [r.modulesCopied.length ? `${r.modulesCopied.length} data module${r.modulesCopied.length === 1 ? '' : 's'} copied` : '', r.missingModules.length ? `${r.missingModules.length} not in this project` : '', r.notes.length ? `${r.notes.length} not copied` : ''].filter(Boolean);
      toast(`Added "${r.title}"${notes.length ? `: ${notes.join(', ')}` : ''}`, r.missingModules.length || r.notes.length ? 'info' : 'success');
      if (r.notes.length) setError(r.notes.join(' '));
      data.reload(); reload();
    } catch (e) { setError(errText(e)); }
  };
  // the project's build options (Project settings has the same ones): saved at once, the next build uses them
  const setOption = async (patch: Parameters<typeof workspaceApi.updateProject>[1], what: string) => {
    try { await workspaceApi.updateProject(id, patch); toast(`${what}. The next build uses it.`, 'success'); reload(); }
    catch (e) { toast(errText(e), 'error'); }
  };

  const guard = useLeaveGuard(dirty, { what: 'changes to the publication', save });
  const [side, setSide] = useState<'build' | 'history'>('build');
  const rel = useAsync(async () => (side === 'history' ? contentApi.release(id) : null), [id, side]);   // the release history, read when the History tab opens
  const built = summary.build;
  const jobs = useBuilds(id, `${built?.builtAt ?? ''}|${busy}`);

  if (data.loading && !data.data) return <Loading />;
  if (data.error || !data.data) return <div className="v2-page"><Alert tone="bad">{data.error || 'Could not read the publication.'}</Alert></div>;

  // ── render ───────────────────────────────────────────────────────────────
  const actions = (children: ReactNode) => <span className="v2-mod-actions">{children}</span>;
  const renderEntry = (e: PmEntry, path: Path, depth: number, number: string) => {
    const k = keyOf(path);
    const hint = drag?.over === k ? drag.where : null;
    if (e.type === 'folder') {
      const kids = e.children ?? [];
      const mods = countOf(kids).dms;
      const open = !closed.has(k);
      return (
        <section key={k} className={`v2-chapter ${selected === k ? 'sel' : ''} ${hint === 'inside' ? 'drop-inside' : ''} ${hint === 'before' ? 'drop-before' : ''} ${hint === 'after' ? 'drop-after' : ''}`}
          data-testid="chapter" aria-label={`Chapter ${e.title}`}
          onDragOver={(ev) => { if (!drag || !writable) return; ev.preventDefault(); ev.stopPropagation(); const where = zone(ev, true); if (drag.over !== k || drag.where !== where) setDrag({ ...drag, over: k, where }); }}
          onDrop={(ev) => { ev.preventDefault(); ev.stopPropagation(); onDrop(k, zone(ev, true)); }}>
          <header className="node group v2-chapter-head" style={{ '--depth': depth } as CSSProperties} aria-selected={selected === k} draggable={writable} onClick={() => setSelected(selected === k ? null : k)}
            title={writable ? 'Select this chapter: unassigned modules you tick are added to it' : undefined}
            onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'move'; setDrag({ from: k, pool: null, over: null, where: null }); }} onDragEnd={endDrag}>
            <button type="button" className="twist" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${e.title}`} title={open ? "Collapse" : "Expand"} onClick={(ev) => { ev.stopPropagation(); toggleOpen(k); }}><Icon name={open ? 'down' : 'right'} size={14} /></button>
            <input type="checkbox" className="chk" checked disabled={!writable} aria-label={`Include ${e.title}`} title={writable ? 'Untick to take the chapter out (its modules become unassigned)' : undefined}
              onClick={(ev) => ev.stopPropagation()} onChange={() => remove(k)} />
            <span className="v2-chapter-no">{number}</span>
            <h3 className="label trunc">{e.title || '(untitled chapter)'}</h3>
            <span className="meta" title={`${mods} data module${mods === 1 ? '' : 's'}`}>{mods}</span>
            {writable ? actions(<>
              <button className="icon-btn" aria-label={`Move ${e.title} up`} title="Move up" onClick={(ev) => { ev.stopPropagation(); shift(k, -1); }}><Icon name="up" size={14} /></button>
              <button className="icon-btn" aria-label={`Move ${e.title} down`} title="Move down" onClick={(ev) => { ev.stopPropagation(); shift(k, 1); }}><Icon name="down" size={14} /></button>
              <button className="icon-btn" aria-label={`Rename ${e.title}`} title="Rename" onClick={(ev) => { ev.stopPropagation(); setRename({ key: k, title: e.title || '' }); }}><Icon name="edit" size={14} /></button>
              <button className="icon-btn" aria-label={`Remove ${e.title}`} title="Remove chapter (its modules return to the list)" onClick={(ev) => { ev.stopPropagation(); remove(k); }}><Icon name="trash" size={14} /></button>
            </>) : null}
          </header>
          {open ? (
            <div className="v2-chapter-body">
              {kids.length === 0 ? <div className="v2-chapter-empty" style={{ '--depth': depth + 1 } as CSSProperties}>{writable ? 'Drag data modules here, or select this chapter and tick an unassigned one.' : 'No data modules in this chapter.'}</div> : kids.map((c, i) => renderEntry(c, [...path, i], depth + 1, `${number}.${i + 1}`))}
            </div>
          ) : null}
        </section>
      );
    }
    const d = describe(e, byFile, byCode, refs);
    const pg = pages.get(k);
    return (
      <div key={k} className={`node v2-mod ${!d.found ? 'missing' : ''} ${hint === 'before' ? 'drop-before' : ''} ${hint === 'after' ? 'drop-after' : ''}`} data-testid="pub-module" draggable={writable}
        style={{ '--depth': depth } as CSSProperties} title={[d.title, d.sub, d.code, d.issue ? `Issue ${d.issue}` : ''].filter(Boolean).join('\n')}
        onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'move'; ev.stopPropagation(); setDrag({ from: k, pool: null, over: null, where: null }); }} onDragEnd={endDrag}
        onDragOver={(ev) => { if (!drag || !writable) return; ev.preventDefault(); ev.stopPropagation(); const where = zone(ev, false); if (drag.over !== k || drag.where !== where) setDrag({ ...drag, over: k, where }); }}
        onDrop={(ev) => { ev.preventDefault(); ev.stopPropagation(); onDrop(k, zone(ev, false)); }}>
        <span className="twist" />
        <input type="checkbox" className="chk" checked disabled={!writable} aria-label={`Include ${d.title}`} title={writable ? 'Untick to take it out of the publication (it becomes unassigned)' : undefined} onChange={() => remove(k)} />
        <span className="v2-mod-no">{number}</span>
        <span className="label trunc"><span className="v2-mod-title">{d.title}</span>{d.sub ? <span className="pub-sub"> · {d.sub}</span> : null}</span>
        {!d.found ? <span className="dot danger" title="Not in this project: nothing is published for it" /> : null}
        <span className="meta">{pg ? `p.${pg}` : d.issue}</span>
        {actions(<>
          {d.file ? <button className="icon-btn" aria-label={`Open ${d.title} in the editor`} title="Open in editor" onClick={() => nav(`../editor?file=${encodeURIComponent(d.file!)}`)}><Icon name="editor" size={14} /></button> : null}
          {writable ? <>
            <button className="icon-btn" aria-label={`Move ${d.title} up`} title="Move up" onClick={() => shift(k, -1)}><Icon name="up" size={14} /></button>
            <button className="icon-btn" aria-label={`Move ${d.title} down`} title="Move down" onClick={() => shift(k, 1)}><Icon name="down" size={14} /></button>
            <button className="icon-btn" aria-label={`Remove ${d.title} from the publication`} title="Remove from the publication" onClick={() => remove(k)}><Icon name="close" size={14} /></button>
          </> : null}
        </>)}
      </div>
    );
  };

  const released = summary.review?.state === 'approved';
  const notPlaced = dms.length - placed.size;
  const pdfSrc = built ? `${contentApi.pdfUrl(id)}?t=${Date.parse(built.builtAt) || 0}` : null;
  const lastPdf = built ? { builtAt: built.builtAt, size: built.size } : null;
  const selTitle = selected && getAt(entries, pathOf(selected))?.type === 'folder' ? (getAt(entries, pathOf(selected)) as { title: string }).title : null;
  const p = summary.project;
  const side1 = p.sideText ?? { enabled: true, publisher: '', draftNote: true };
  const layouts = [...new Set(['xignal-s1000d', 'default', p.templateRef])];
  const paper = paperShort(pdfView);
  // UI redesign 2026-11-28 (mockup 4): structure on the left, the built PDF on a themed canvas in the middle, build settings and history on the right
  return (
    <div className="pub pub-split" data-view={view} data-testid="pub-layout">
      <h1 className="pub-sr">Publication</h1>
      <PubTopbar downloadHref={built ? contentApi.pdfUrl(id, true) : null} canBuild={writable} busy={busy !== null} onBuild={() => void build(false)} popout={{ id }} />
      <PubStatus jobs={jobs} pdf={lastPdf} view={pdfView} busy={busy === 'build'} />
      <div className="tabs pub-views" role="tablist" aria-label="Publication view">
        <Link to={`/projects/${id}/publications`} className="btn sm pub-all" data-testid="all-publications" title="Create and manage the publication modules of this project"><Icon name="plus" size={14} />Publications</Link>
        <button type="button" className="tab" role="tab" aria-selected={view === 'arrange'} onClick={() => setView('arrange')} data-testid="pub-view-arrange">Arrange</button>
        <button type="button" className="tab" role="tab" aria-selected={view === 'pdf'} onClick={() => setView('pdf')} data-testid="pub-view-pdf">PDF preview</button>
      </div>
      <aside className="pane pub-chapters" aria-label="Publication structure">
        <div className="pane-head">
          <span className="trunc" title={`${counts.folders} chapter${counts.folders === 1 ? '' : 's'}, ${counts.dms} data module${counts.dms === 1 ? '' : 's'}`}>Chapters</span>
          <span className="grow" />
          {writable ? <>
            <button className="icon-btn" onClick={() => setNaming(true)} data-testid="add-chapter" aria-label="Add chapter" title="Add chapter"><Icon name="plus" /></button>
            <button className="icon-btn" onClick={() => undo && (setEntries(undo), setUndo(null), setDirty(true))} disabled={!undo} aria-label="Undo" title="Undo"><Icon name="undo" /></button>
          </> : null}
          <span className="pub-more" ref={moreRef}>
            <button className="icon-btn" onClick={() => setMore((o) => !o)} aria-haspopup="menu" aria-expanded={more} aria-label="More: export or import the publication module" title="Export or import the PM"><Icon name="more" /></button>
            {more ? (
              <div className="menu" role="menu">
                <a className="item" role="menuitem" href={pmcApi.exportUrl(id, 'pdf')} onClick={() => setMore(false)}><Icon name="download" />Export PM</a>
                {writable ? <button type="button" className="item" role="menuitem" style={{ width: '100%', border: 0, background: 'none', textAlign: 'left' }} onClick={() => { setMore(false); importRef.current?.click(); }}><Icon name="upload" />Import PM…</button> : null}
                {writable ? <button type="button" className="item" role="menuitem" data-testid="reference-publication" style={{ width: '100%', border: 0, background: 'none', textAlign: 'left' }} onClick={() => { setMore(false); setReferring(true); }}><Icon name="link" />Reference a publication…</button> : null}
                {writable ? <button type="button" className="item" role="menuitem" data-testid="add-publication" style={{ width: '100%', border: 0, background: 'none', textAlign: 'left' }} onClick={() => { setMore(false); setAdding(true); }}><Icon name="plus" />Copy a publication in (PMC)…</button> : null}
              </div>
            ) : null}
          </span>
          <input ref={importRef} type="file" accept=".xml,.XML" hidden onChange={(e) => void importPm(e.target.files?.[0])} />
        </div>
        {dirty ? (
          <div className="v2-savebar" role="status" data-testid="unsaved-bar">
            <span><Icon name="alert" size={14} /> Unsaved changes</span>
            <span className="spacer" />
            <button className="btn sm" onClick={() => data.reload()}>Discard</button>
            <button className="btn sm primary" onClick={() => void save()} disabled={busy !== null} data-testid="save-publication">{busy === 'save' ? <Spinner /> : null}Save changes</button>
          </div>
        ) : null}
        <div className="scroll">
          <div className="tree focused v2-pub-main" data-testid="pub-tree">
            {entries.length === 0 ? (
              <Empty title="The publication is empty">{writable ? <>Add a chapter, then drag unassigned data modules into it.<div style={{ marginTop: 12 }}><button className="btn primary sm" onClick={() => setNaming(true)}><Icon name="plus" />Add the first chapter</button></div></> : 'Nothing has been placed in it yet.'}</Empty>
            ) : entries.map((e, i) => renderEntry(e, [i], 0, String(i + 1)))}

          </div>
        </div>
        {brokenRefs > 0 ? <div className="alert warning pub-note" data-testid="broken-refs"><Icon name="warn" /><div>{brokenRefs} publication reference{brokenRefs === 1 ? ' leads' : 's lead'} nowhere. Nothing is printed for {brokenRefs === 1 ? 'it' : 'them'}.</div></div> : null}
        {missing > 0 ? <div className="alert warning pub-note"><Icon name="warn" /><div>{missing} entr{missing === 1 ? 'y points' : 'ies point'} at data modules this project does not have. Nothing is published for {missing === 1 ? 'it' : 'them'} until you import the module or remove the entry.</div></div>
          : notPlaced > 0 ? <div className="alert warning pub-note"><Icon name="warn" /><div>{notPlaced} data module{notPlaced === 1 ? ' is' : 's are'} not in the publication. {writable ? 'Drag them into a chapter to add them.' : ''}</div></div>
          : entries.length ? <div className="alert success pub-note"><Icon name="ok" /><div>All {counts.dms} data module{counts.dms === 1 ? ' is' : 's are'} in the publication, in {counts.folders} chapter{counts.folders === 1 ? '' : 's'}.</div></div> : null}
        {!writable ? <div className="alert warning pub-note"><Icon name="warn" /><div>You have {role} access: you can look at the publication, but only editors, managers and owners can change or build it.</div></div> : null}
      </aside>

      <aside className={`pane pub-pool${overPool && canUnassign ? ' drop-inside' : ''}`} aria-label="Unassigned data modules" data-testid="pub-pool"
        onDragOver={(ev) => { if (!canUnassign) return; ev.preventDefault(); if (!overPool) setOverPool(true); }}
        onDragLeave={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) setOverPool(false); }}
        onDrop={(ev) => { ev.preventDefault(); if (canUnassign) remove(drag!.from!); endDrag(); }}>
        <div className="pane-head">
          <span className="trunc">Unassigned DMCs</span>
          <span className="grow" />
          <span className={`badge${notPlaced ? ' warning' : ' success'}`} title={`${notPlaced} data module${notPlaced === 1 ? '' : 's'} not in this publication`}>{notPlaced}</span>
        </div>
        {notPlaced > 6 || q ? <div className="pub-pool-search"><input className="input search" placeholder="Search data modules…" aria-label="Search unassigned data modules" value={q} onChange={(e) => setQ(e.target.value)} /></div> : null}
        {marks.data?.labels.length && notPlaced ? <div className="pub-pool-search"><select className="select" aria-label="Show unassigned data modules with a label" data-testid="pool-label" value={label} onChange={(e) => setLabel(e.target.value)}><option value="">All labels</option>{marks.data.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div> : null}
        {writable && selTitle && pool.length > 1 && (q || label) ? <div className="pub-pool-search"><button type="button" className="btn sm" data-testid="pool-add-shown" onClick={() => addModules(pool)}><Icon name="plus" size={14} />Add the {pool.length} shown to “{selTitle}”</button></div> : null}
        {writable && pool.length ? (
          <div className="pub-pool-bulk" data-testid="pool-bulk">
            <label className="check" title="Select or clear every module the list shows">
              <input type="checkbox" className="chk" data-testid="pool-select-all" checked={shownPicked > 0 && shownPicked === pool.length}
                ref={(el) => { if (el) el.indeterminate = shownPicked > 0 && shownPicked < pool.length; }} onChange={(e) => pickShown(e.target.checked)} />
              {picked.size ? <span data-testid="pool-picked-count">{picked.size} selected</span> : <span className="pub-sub">Select all shown</span>}
            </label>
            <span className="grow" />
            {picked.size ? <>
              <button type="button" className="btn sm" onClick={() => { setPicked(new Set()); anchor.current = null; }} data-testid="pool-clear">Clear</button>
              <button type="button" className="btn sm primary" onClick={addPicked} data-testid="pool-add-picked" title={selTitle ? `Add the selected modules to “${selTitle}”, in list order` : 'Select a chapter on the left to add them to it; otherwise they go at the end of the publication'}>
                <Icon name="plus" size={14} />{selTitle ? `Add to “${selTitle}”` : 'Add to the publication'}</button>
            </> : <span className="pub-sub">Tick modules, then add or drag them together</span>}
          </div>
        ) : null}
        <div className="scroll">
          <div className="tree focused">
            {notPlaced === 0 && !q ? <div className="pub-pool-none">{dms.length ? 'Every data module is in a chapter.' : 'This project has no data modules yet.'}</div>
              : pool.length === 0 ? <div className="pub-pool-none">No data module matches.</div> : pool.slice(0, poolDrawn.limit).map((d) => (
                <div key={d.file} className={`node v2-pool-item${picked.has(d.file) ? ' picked' : ''}`} draggable={writable} data-testid="pool-item" aria-selected={picked.has(d.file)} title={[d.techName, d.infoName, d.dmc].filter(Boolean).join('\n')}
                  onDragStart={(ev) => {
                    ev.dataTransfer.effectAllowed = 'copy';
                    const list = picked.has(d.file) ? pickedList : [d];          // a selected row carries the whole selection
                    if (list.length > 1) dragLabel(ev, `${list.length} data modules`);
                    setDrag({ from: null, pool: list, over: null, where: null });
                  }} onDragEnd={endDrag}>
                  <input type="checkbox" className="chk" checked={picked.has(d.file)} disabled={!writable} aria-label={`Select ${d.techName || d.file}`} data-testid="pool-pick"
                    title="Select (Shift+click selects the range from the last one ticked)" onChange={() => undefined} onClick={(ev) => pick(d, ev.shiftKey)} />
                  <span className="label pub-pool-text">
                    <span className="trunc"><span className="v2-mod-title">{d.techName || d.file}</span>{d.infoName ? <span className="pub-sub"> · {d.infoName}</span> : null}</span>
                    <span className="trunc pub-pool-code">{d.dmc}</span>
                    {labelsOf.get(d.file)?.length ? <LabelTags ids={labelsOf.get(d.file)!} labels={marks.data!.labels} /> : null}
                  </span>
                  <span className="meta">{d.issueNumber ? `${d.issueNumber}-${d.inWork}` : ''}</span>
                  {writable ? actions(<button className="icon-btn" onClick={() => addModule(d)} aria-label={`Add ${d.techName || d.file} to the selected chapter`} title={`Add to ${selTitle ? `“${selTitle}”` : 'the selected chapter'}`}><Icon name="plus" size={14} /></button>) : null}
                </div>
              ))}
            <MoreRows shown={poolDrawn.limit} total={pool.length} onMore={poolDrawn.more} onAll={poolDrawn.all} />
          </div>
        </div>
      </aside>

      <section className="pane viewer" aria-label="PDF preview" data-testid="pub-preview">
        <LazyPdfViewer src={pdfSrc} downloadName="publication.pdf" download={false} startWidth={startW} onView={setPdfView} onOutline={setOutline}
          placeholder={<div className="pub-empty"><Icon name="pdf" size={30} /><p>{writable ? 'Not built yet. Press Build publication to make the PDF.' : 'Not built yet.'}</p></div>} />
      </section>

      <aside className="pane pub-settings" aria-label="Build settings">
        <div className="tabs" role="tablist" aria-label="Build">
          <button className="tab" role="tab" aria-selected={side === 'build'} onClick={() => setSide('build')}>Build</button>
          <button className="tab" role="tab" aria-selected={side === 'history'} onClick={() => setSide('history')}>History</button>
        </div>
        <div className="scroll">
          {side === 'build' ? <>
            <div className="opt">
              {error ? <Alert tone="bad">{error}</Alert> : null}
              {refusal ? <PublishRefusal refusal={refusal} projectId={id} can={can} mode="draft" busy={busy !== null} onDismiss={() => setRefusal(null)} onAnyway={() => void build(true)} onRecorded={(anyway) => { setWaiverTick((t) => t + 1); void build(anyway); }} /> : null}
              <div className="field"><label htmlFor="pub-layout">Output profile</label>
                <select className="select" id="pub-layout" value={p.templateRef} disabled={!ownerSettings} onChange={(e) => void setOption({ templateRef: e.target.value }, 'Output profile changed')}>
                  {layouts.map((r) => <option key={r} value={r}>{LAYOUTS[r] ?? r}{paper ? ` - ${paper}` : ''}</option>)}
                </select>
              </div>
              <WatermarkChoice projectId={id} released={released} value={watermark} onChange={setWatermark} disabled={busy !== null} />
              <div className="field"><label htmlFor="pub-title">Publication title</label>
                <input className="input" id="pub-title" value={String(meta.pmTitle ?? '')} placeholder={summary.project.name} disabled={!writable}
                  onChange={(e) => { setMeta({ ...meta, pmTitle: e.target.value }); setDirty(true); }} />
              </div>
              <label className="check"><input type="checkbox" checked={p.headerLogo !== false} disabled={!ownerSettings} onChange={(e) => void setOption({ headerLogo: e.target.checked }, e.target.checked ? 'Header logo on' : 'Header logo off')} />Logo in the page header</label>
              <label className="check"><input type="checkbox" checked={side1.enabled !== false} disabled={!ownerSettings} onChange={(e) => void setOption({ sideText: { ...side1, enabled: e.target.checked } }, e.target.checked ? 'Margin text on' : 'Margin text off')} />Margin text (draft line, printed stamp)</label>
              <label className="check"><input type="checkbox" checked={side1.draftNote !== false} disabled={!ownerSettings || side1.enabled === false} onChange={(e) => void setOption({ sideText: { ...side1, draftNote: e.target.checked } }, e.target.checked ? 'Draft note on' : 'Draft note off')} />Draft note in the margin</label>
            </div>
            <div className="card-head"><h3>Last build</h3><LastBuildBadge jobs={jobs} pdf={lastPdf} busy={busy === 'build'} /></div>
            <BuildList jobs={jobs} pdf={lastPdf} pages={pdfView?.numPages ?? 0} limit={2} />
            <div className="pub-waivers"><PublishWaivers projectId={id} can={can} refreshKey={waiverTick} /></div>
          </> : (
            <div data-testid="pub-history">
              <div className="card-head"><h3>Builds</h3><LastBuildBadge jobs={jobs} pdf={lastPdf} busy={busy === 'build'} /></div>
              <BuildList jobs={jobs} pdf={lastPdf} pages={pdfView?.numPages ?? 0} />
              <div className="card-head"><h3>Releases</h3></div>
              {rel.loading && !rel.data ? <Loading /> : rel.error ? <div className="opt"><Alert tone="bad">{rel.error}</Alert></div> : (
                <ul className="hist">
                  {(rel.data?.history ?? []).length === 0 ? <li><Icon name="clock" /><div className="faint">Nothing submitted yet</div><span /></li> : (rel.data?.history ?? []).map((h) => (
                    <li key={h.id}><Icon name={h.status === 'approved' ? 'ok' : h.status === 'rejected' ? 'xcircle' : 'clock'} />
                      <div><strong>{h.releaseNumber ? `Release ${h.releaseNumber}` : 'Review request'}</strong><div className="faint">{h.status === 'rejected' ? 'changes requested' : h.status === 'pending' ? 'in review' : h.status}{h.requestedBy ? ` · ${h.requestedBy}` : ''}</div></div>
                      <span className="faint" title={h.requestedAt}>{ago(h.requestedAt)}</span></li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        <div className="build">
          <div className={`progress${busy === 'build' ? ' busy' : ''}`} role="progressbar" aria-label="Build progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={busy === 'build' ? undefined : 0}><i style={{ width: busy === 'build' ? '40%' : '0%' }} /></div>
          {busy === 'build' && progress.lines.length ? <div className="v2-log">{progress.lines.slice(-5).map((l, i) => <div key={i}>{l}</div>)}</div> : null}
          <button className="btn primary" onClick={() => void build(false)} disabled={busy !== null || !writable} data-testid="build-publication">{busy === 'build' ? <Spinner /> : <Icon name="play" />}Build publication</button>
          <button className="btn" onClick={() => nav('../release')}><Icon name="external" />Review and release</button>
        </div>
      </aside>

      {guard}
      {adding ? <AddPublication currentId={id} onClose={() => setAdding(false)} onAdd={(source) => void includePm(source)} /> : null}
      {referring ? <ReferencePublication projectId={id} publication="main" onClose={() => setReferring(false)} onAdd={(c) => { const { parentPath, index } = target(); apply(insertAt(entries, parentPath, index, referenceEntry(c))); setReferring(false); }} /> : null}
      {naming ? <PromptModal title="New chapter" label="Chapter title" confirmLabel="Add chapter" onClose={() => setNaming(false)} onSubmit={async (t) => { addChapter(t); }} /> : null}
      {rename ? <PromptModal title="Rename" label="Title" initial={rename.title} onClose={() => setRename(null)} onSubmit={async (t) => { apply(updateAt(entries, pathOf(rename.key), (x) => ({ ...x, title: t }) as PmEntry)); }} /> : null}
    </div>
  );
}

/** Choose what to add: another S1000D project's publication, or a publication module file. */
function AddPublication({ currentId, onClose, onAdd }: { currentId: string; onClose: () => void; onAdd: (source: string | File) => void }) {
  const projects = useAsync(() => workspaceApi.projects(), []);
  const choices = (projects.data ?? []).filter((p) => p.id !== currentId && p.format === 's1000d' && p.type !== 'CIR');
  const [source, setSource] = useState('');
  const [file, setFile] = useState<File | null>(null);
  return (
    <Modal title="Copy a publication in (PMC)" onClose={onClose}
      buttons={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" data-testid="add-publication-go" disabled={!file && !source} onClick={() => onAdd(file ?? source)}>Add</button></>}>
      <p>It becomes a chapter at the end of this publication, and its content is printed with the book. This saves the publication.</p>
      {projects.error ? <Alert tone="bad">{projects.error}</Alert> : null}
      <Field label="From a project" hint="The data modules it names, and their illustrations, are copied into this project. The copies do not follow later changes there.">
        <select className="select" data-testid="add-publication-project" value={source} disabled={!!file} onChange={(e) => setSource(e.target.value)}>
          <option value="">{projects.loading ? 'Loading…' : choices.length ? 'Choose a project' : 'No other S1000D project'}</option>
          {choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </Field>
      <Field label="Or a PMC file" hint="Its data modules must already be in this project.">
        <input className="input" type="file" accept=".xml,.XML" data-testid="add-publication-file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </Field>
    </Modal>
  );
}
