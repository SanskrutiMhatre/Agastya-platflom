// SNS Management of an S1000D project, laid out as a numbering tool (owner's request of 2026-12-04): the project at the root, its SNS structures
// under it, each a tree of system, subsystem and assembly with the actions at each entry (add, edit, delete, a new data module, ICNs); beside
// it the data modules of whatever is chosen, and the ICNs still waiting for pictures. A Project Manager sees every structure; an author the
// shared ones and their own. Associating or labelling a module never changes its XML; nothing is copied.

import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { dmManagerApi, type ManagedDm, type Overview, type SnsLite, type SnsSet } from '../../api/dmManager';
import { s1000dApi } from '../../api/s1000d';
import { DmDetails, LabelTags, LabelsDialog } from '../../components/DmLabels';
import { IcnDialog } from '../../components/IcnDialog';
import { ReserveIcnDialog, ReservedIcns } from '../../components/IcnNumbering';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { Callout, ConfirmModal, EmptyState, Loading, errText, useAsync } from '../../components/ui';
import { useProject } from '../../layouts/ProjectShell';
import { may } from '../../lib/roles';
import { useUi } from '../../store/ui';
import { EditEntries, EntryDialog, ImportDialog, NewStructureDialog, exportStructure, type EntryTarget } from './sns/StructureDialogs';
import '../../styles/pages/dm-manager.css';

const MAIN = 'project';
const fullPath = (d: ManagedDm): string => { const c = d.code; return [c.systemCode, `${c.subSystemCode}${c.subSubSystemCode}`, c.assyCode].join('/'); };
const inNode = (d: ManagedDm, path: string): boolean => { const full = fullPath(d); return full === path || full.startsWith(`${path}/`); };
const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const KIND = ['system', 'subsystem', 'assembly'];
/** A structure larger than this opens with its systems only. */
const LARGE = 200;

type Scope = { kind: 'all' } | { kind: 'set' } | { kind: 'node'; path: string } | { kind: 'outside' };
type Dialog = { what: 'labels' | 'import' | 'entries' | 'delete-set' } | { what: 'new'; preset?: boolean } | { what: 'entry'; target: EntryTarget } | { what: 'delete-entry'; node: SnsLite } | { what: 'details'; dmc: string } | { what: 'icn'; dm: ManagedDm } | { what: 'reserve'; setId: string; path: string };

export function SnsPage() {
  const { id, can, summary } = useProject();
  const nav = useNavigate();
  const toast = useUi((s) => s.toast);
  const data = useAsync(() => dmManagerApi.overview(id), [id]);
  const [setId, setSetId] = useState(MAIN);
  const [scope, setScope] = useState<Scope>({ kind: 'all' });
  const [treeFind, setTreeFind] = useState('');
  const [rootOpen, setRootOpen] = useState(true);
  const [side, setSide] = useState(true);
  const [flipped, setFlipped] = useState<Set<string>>(new Set());     // entries whose open state differs from the structure's default
  const [openSets, setOpenSets] = useState<Set<string>>(new Set());
  const [shut, setShut] = useState<Set<string>>(new Set());           // structures the person closed
  const [find, setFind] = useState('');
  const [label, setLabel] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<'dms' | 'reserved'>('dms');
  const [tick, setTick] = useState(0);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const write = may(can, 'dm.write'); const manage = may(can, 'config.write'); const graphics = may(can, 'graphics.write');
  const o: Overview | null = data.data ?? null;
  // the project SNS is shown once it has entries: a new project starts with no structure at all
  const sets = useMemo(() => (o?.snsSets ?? []).filter((s) => s.id !== MAIN || s.nodes.length), [o]);
  const set: SnsSet | undefined = sets.find((s) => s.id === setId) ?? sets[0];

  const rows = useMemo(() => {
    const q = find.trim().toLowerCase();
    const names = new Map((o?.labels ?? []).map((l) => [l.id, l.name]));
    return (o?.dms ?? []).filter((d) => (!label || (label === '-' ? !d.labels.length : d.labels.includes(label)))
      && (scope.kind === 'all' || (scope.kind === 'outside' ? !d.snsSet : d.snsSet === set?.id && (scope.kind === 'set' || inNode(d, scope.path))))
      && (!q || `${d.dmc} ${d.techName} ${d.infoName} ${d.snsTitle} ${d.labels.map((l) => names.get(l)).join(' ')}`.toLowerCase().includes(q)));
  }, [o, find, label, scope, set]);

  if (!o) return data.error ? <div className="v2-page pp"><Callout tone="danger" title="The SNS could not be read">{data.error}</Callout></div> : <Loading />;

  const of = (s: SnsSet) => o.dms.filter((d) => d.snsSet === s.id);
  const outside = o.dms.filter((d) => !d.snsSet).length;
  const close = () => setDialog(null);
  const choose = (s: string, next: Scope = { kind: 'set' }) => { setSetId(s); setScope(next); setPicked(new Set()); };
  const saved = (select?: string) => { close(); data.reload(); if (select) { choose(select); setShut((x) => { const n = new Set(x); n.delete(select); return n; }); setOpenSets((x) => new Set(x).add(select)); } };
  const act = async (fn: () => Promise<unknown>, done: string, after?: () => void) => {
    setError(''); setBusy(true);
    try { await fn(); toast(done, 'success'); after?.(); data.reload(); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const assign = (b: { add?: string[]; remove?: string[]; snsSet?: string }, done: string) => act(() => dmManagerApi.assign(id, { dmcs: o.dms.filter((d) => picked.has(d.file)).map((d) => d.dmc), ...b }), done);
  const toggle = (file: string) => setPicked((s) => { const n = new Set(s); if (n.has(file)) n.delete(file); else n.add(file); return n; });
  const allShown = rows.length > 0 && rows.every((d) => picked.has(d.file));
  const deleteEntry = (s: SnsSet, n: SnsLite) => act(
    () => (s.id === MAIN ? s1000dApi.deleteSns(id, n.path, true) : dmManagerApi.updateSet(id, s.id, { nodes: s.nodes.filter((x) => x.path !== n.path && !x.path.startsWith(`${n.path}/`)) })),
    'Entry deleted', () => { if (scope.kind === 'node' && (scope.path === n.path || scope.path.startsWith(`${n.path}/`))) setScope({ kind: 'set' }); });

  // ── the tree ─────────────────────────────────────────────────────────────
  const q = treeFind.trim().toLowerCase();
  const setIsOpen = (s: SnsSet) => !!q || (!shut.has(s.id) && (s.id === set?.id || openSets.has(s.id)));
  const isOpen = (s: SnsSet, n: SnsLite) => (s.nodes.length <= LARGE || n.level > 1) !== flipped.has(`${s.id}:${n.path}`);
  const shownNodes = (s: SnsSet): SnsLite[] => {
    if (q) {
      const keep = new Set<string>();
      for (const n of s.nodes) if (`${n.code} ${n.path} ${n.title}`.toLowerCase().includes(q)) for (let p = n.path; p; p = parentOf(p)) keep.add(p);
      return s.nodes.filter((n) => keep.has(n.path));
    }
    const byPath = new Map(s.nodes.map((n) => [n.path, n]));
    return s.nodes.filter((n) => { for (let p = parentOf(n.path); p; p = parentOf(p)) { const up = byPath.get(p); if (up && !isOpen(s, up)) return false; } return true; });
  };
  const flip = (key: string) => setFlipped((c) => { const x = new Set(c); if (x.has(key)) x.delete(key); else x.add(key); return x; });
  const allEntries = (open: boolean) => { if (!set) return; setFlipped(new Set(set.nodes.filter((n) => n.level < 3 && (set.nodes.length <= LARGE || n.level > 1) !== open).map((n) => `${set.id}:${n.path}`))); };
  const twist = (open: boolean, name: string, on: () => void) => <button type="button" className="icon-btn dmm-twist" aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${name}`} title={open ? 'Collapse' : 'Expand'} onClick={on}><Icon name={open ? 'down' : 'right'} size={14} /></button>;
  const action = (title: string, name: string, icon: Parameters<typeof Icon>[0]['name'], on: () => void, testid?: string): ReactNode => <button type="button" className="icon-btn" title={title} aria-label={name} data-testid={testid} onClick={on}><Icon name={icon} size={14} /></button>;
  const badge = (s: SnsSet) => (s.id === MAIN ? <span className="badge accent">Project</span> : s.shared ? <span className="badge">Shared</span> : s.mine ? <span className="badge success">Mine</span> : <span className="badge warning" title={`Only ${s.ownerName} and Project Managers see it`}>{s.ownerName}</span>);

  const entry = (s: SnsSet, n: SnsLite) => {
    const kids = s.nodes.some((x) => parentOf(x.path) === n.path);
    const open = isOpen(s, n);
    const on = s.id === set?.id && scope.kind === 'node' && scope.path === n.path;
    return (
      <div key={n.path} className="dmm-entry" data-testid="sns-entry" role="treeitem" aria-level={n.level + 2} aria-expanded={kids ? open : undefined} style={{ paddingLeft: `calc(var(--space-4) * ${n.level + 1})` }}>
        {kids && !q ? twist(open, n.path, () => flip(`${s.id}:${n.path}`)) : <span className="dmm-twist" />}
        <button type="button" className="dmm-node" aria-pressed={on} title={`${n.path} ${n.title}`} onClick={() => choose(s.id, { kind: 'node', path: n.path })}>
          <span className="mono dmm-code">{n.code}</span><span className="trunc">{n.title || <span className="faint">no title</span>}</span><span className="count">{of(s).filter((d) => inNode(d, n.path)).length}</span>
        </button>
        <span className="dmm-entry-actions">
          {s.editable && n.level < 3 ? action(`Add ${KIND[n.level]}`, `Add below ${n.path}`, 'plus', () => { choose(s.id, { kind: 'node', path: n.path }); setDialog({ what: 'entry', target: { parent: n.path } }); }) : null}
          {s.editable ? action('Edit entry', `Edit ${n.path}`, 'edit', () => { choose(s.id, { kind: 'node', path: n.path }); setDialog({ what: 'entry', target: { parent: parentOf(n.path), node: n } }); }) : null}
          {write ? action('New data module here', `New data module at ${n.path}`, 'file', () => nav(`/projects/${id}/editor?create=1&sns=${encodeURIComponent(s.id)}&path=${encodeURIComponent(n.path)}`), 'sns-new-dm') : null}
          {graphics ? action('Create ICNs here', `Create ICNs at ${n.path}`, 'hash', () => setDialog({ what: 'reserve', setId: s.id, path: n.path }), 'sns-new-icn') : null}
          {s.editable ? action('Delete entry', `Delete ${n.path}`, 'trash', () => { choose(s.id); setDialog({ what: 'delete-entry', node: n }); }) : null}
        </span>
      </div>
    );
  };

  const crumbs = scope.kind === 'all' ? [summary.project.name] : scope.kind === 'outside' ? [summary.project.name, 'Outside every structure']
    : [summary.project.name, set?.name ?? '', ...(scope.kind === 'node' ? scope.path.split('/').map((_, i, all) => { const p = all.slice(0, i + 1).join('/'); const n = set?.nodes.find((x) => x.path === p); return `${n?.code ?? ''}${n?.title ? ` – ${n.title}` : ''}`; }) : [])];

  return (
    <div className="v2-page pp" data-testid="dm-manager">
      <PageHeader icon="tree" title="SNS Management" sub="The standard numbering system structures of this project, and the data modules numbered from them."
        stats={[{ label: 'SNS structures', value: sets.length }, { label: 'Entries in the selected one', value: set?.nodes.length ?? 0 }, { label: 'Data modules', value: o.dms.length }, { label: 'Outside every structure', value: outside, tone: outside ? 'warn' : undefined }]}
        actions={<>
          <button type="button" className="btn" data-testid="dmm-labels" onClick={() => setDialog({ what: 'labels' })}><Icon name="flag" size={14} />Labels</button>
          {write ? <button type="button" className="btn" data-testid="dmm-new" onClick={() => nav(`/projects/${id}/editor?create=1${set && scope.kind === 'node' ? `&sns=${encodeURIComponent(set.id)}&path=${encodeURIComponent(scope.path)}` : ''}`)}><Icon name="plus" size={14} />New data module</button> : null}
        </>} />
      {error ? <div className="pp-gap"><Callout tone="danger">{error}</Callout></div> : null}
      <div className={`dmm-layout${side ? '' : ' dmm-collapsed'}`}>
        <section className="card dmm-side" aria-label="Hierarchy">
          <div className="card-head pp-head-wrap">
            {side ? <h3><Icon name="tree" />SNS</h3> : null}
            <div className="row wrap">
              {side && set ? <>
                {action('Expand all', 'Expand all', 'expand', () => allEntries(true))}
                {action('Collapse all', 'Collapse all', 'collapse', () => allEntries(false))}
              </> : null}
              {action(side ? 'Hide the tree' : 'Show the tree', side ? 'Hide the tree' : 'Show the tree', side ? 'left' : 'right', () => setSide((x) => !x), 'sns-side')}
            </div>
          </div>
          {side ? (
            <div className="card-body pp-form">
              <div className="row wrap dmm-toolbar" role="toolbar" aria-label="SNS structures">
                {write ? <button type="button" className="btn sm primary" data-testid="dmm-sns" onClick={() => setDialog({ what: 'new' })}><Icon name="folderPlus" size={14} />Create SNS</button> : null}
                {write ? <button type="button" className="btn sm" data-testid="sns-import" onClick={() => setDialog({ what: 'import' })}><Icon name="upload" size={14} />Import SNS</button> : null}
                {set?.editable ? <button type="button" className="btn sm" data-testid="sns-set-edit" disabled={set.id === MAIN} title={set.id === MAIN ? 'The project SNS is edited entry by entry' : 'Rename, or edit all entries'} onClick={() => setDialog({ what: 'entries' })}><Icon name="edit" size={14} />Edit SNS</button> : null}
                {set?.editable ? <button type="button" className="btn sm" data-testid="sns-set-delete" disabled={set.id === MAIN} title={set.id === MAIN ? 'The project SNS cannot be deleted' : 'Delete this structure'} onClick={() => setDialog({ what: 'delete-set' })}><Icon name="trash" size={14} />Delete SNS</button> : null}
                {set ? action('Export as CSV', 'Export as CSV', 'download', () => void act(() => exportStructure(set), 'Structure exported'), 'sns-export') : null}
              </div>
              <input className="input search" type="search" placeholder="Search a code or title" aria-label="Search the hierarchy" value={treeFind} onChange={(e) => setTreeFind(e.target.value)} />
              <div className="dmm-nodes dmm-scroll" role="tree" aria-label="SNS of the project" data-testid="dmm-structure">
                <div className="dmm-entry" role="treeitem" aria-level={1} aria-expanded={rootOpen}>
                  {twist(rootOpen, summary.project.name, () => setRootOpen((x) => !x))}
                  <button type="button" className="dmm-node dmm-root" data-testid="sns-root" aria-pressed={scope.kind === 'all'} onClick={() => { setScope({ kind: 'all' }); setPicked(new Set()); }}>
                    <Icon name="folder" size={14} /><span className="trunc">{summary.project.name}</span><span className="count">{o.dms.length}</span>
                  </button>
                </div>
                {rootOpen ? <>
                  {sets.length === 0 ? (
                    <div className="dmm-empty" data-testid="sns-empty">
                      <p className="faint">This project has no SNS yet.</p>
                      {write ? <div className="row wrap">
                        <button type="button" className="btn sm primary" data-testid="sns-empty-create" onClick={() => setDialog({ what: 'new' })}>Create SNS</button>
                        <button type="button" className="btn sm" data-testid="sns-empty-default" onClick={() => setDialog({ what: 'new', preset: true })}>Create from S1000D default</button>
                        <button type="button" className="btn sm" onClick={() => setDialog({ what: 'import' })}>Import SNS</button>
                      </div> : null}
                    </div>
                  ) : null}
                  {sets.map((s) => (
                    <div key={s.id} role="group">
                      <div className="dmm-entry" role="treeitem" aria-level={2} aria-expanded={setIsOpen(s)} style={{ paddingLeft: 'var(--space-4)' }}>
                        {twist(setIsOpen(s), s.name, () => { if (setIsOpen(s)) { setShut((x) => new Set(x).add(s.id)); setOpenSets((x) => { const n = new Set(x); n.delete(s.id); return n; }); } else { setShut((x) => { const n = new Set(x); n.delete(s.id); return n; }); setOpenSets((x) => new Set(x).add(s.id)); } })}
                        <button type="button" className="dmm-node" data-testid="sns-structure" aria-pressed={s.id === set?.id} onClick={() => { choose(s.id); setShut((x) => { const n = new Set(x); n.delete(s.id); return n; }); }}>
                          <Icon name="layers" size={14} /><span className="trunc">{s.name}</span>{badge(s)}<span className="count">{of(s).length}</span>
                        </button>
                        <span className="dmm-entry-actions">
                          {s.editable ? action('Add system', `Add system to ${s.name}`, 'plus', () => { choose(s.id); setDialog({ what: 'entry', target: { parent: '' } }); }, s.id === set?.id ? 'sns-add-system' : undefined) : null}
                          {manage && s.id !== MAIN ? action(s.shared ? 'Stop sharing with authors' : 'Share with the project', `${s.shared ? 'Unshare' : 'Share'} ${s.name}`, 'users', () => void act(() => dmManagerApi.updateSet(id, s.id, { shared: !s.shared }), s.shared ? 'No longer shared' : 'Shared with the project'), 'sns-share') : null}
                        </span>
                      </div>
                      {setIsOpen(s) ? shownNodes(s).map((n) => entry(s, n)) : null}
                      {setIsOpen(s) && !s.nodes.length ? <p className="faint dmm-empty">No entries yet.{s.editable ? ' Add a system, or import entries.' : ''}</p> : null}
                    </div>
                  ))}
                  {outside ? <div className="dmm-entry" role="treeitem" aria-level={2} style={{ paddingLeft: 'var(--space-4)' }}><span className="dmm-twist" /><button type="button" className="dmm-node" aria-pressed={scope.kind === 'outside'} onClick={() => setScope({ kind: 'outside' })}><span className="trunc">Outside every structure</span><span className="count">{outside}</span></button></div> : null}
                </> : null}
              </div>
              {manage ? <Link className="btn sm" to={`/projects/${id}/settings/s1000d`} title="Presets, enforcement and the other S1000D settings">S1000D settings</Link> : null}
            </div>
          ) : null}
        </section>
        <section className="card dmm-list" aria-label="Data modules">
          <div className="card-head pp-head-wrap">
            <nav className="dmm-crumbs trunc" aria-label="Selected place" data-testid="sns-crumbs">{crumbs.map((c, i) => <span key={i}>{i ? <span className="faint"> › </span> : null}{c}</span>)}
              {scope.kind !== 'all' ? <button type="button" className="btn sm" data-testid="sns-clear" onClick={() => setScope({ kind: 'all' })}>Clear</button> : null}
            </nav>
            <span className="faint" data-testid="sns-counts">Filtered DMs {rows.length} · Total {o.dms.length}</span>
          </div>
          <div className="card-body pp-form">
            <div className="tabs" role="tablist" aria-label="What is listed">
              <button type="button" role="tab" className="tab" aria-selected={tab === 'dms'} onClick={() => setTab('dms')}>Data modules</button>
              <button type="button" role="tab" className="tab" aria-selected={tab === 'reserved'} data-testid="sns-tab-reserved" onClick={() => setTab('reserved')}>Reserved ICNs</button>
            </div>
            {tab === 'reserved' ? <ReservedIcns projectId={id} can={graphics} tick={tick} within={scope.kind === 'node' ? { setId: set?.id, path: scope.path } : scope.kind === 'set' ? { setId: set?.id } : undefined} /> : <>
              <div className="row wrap">
                <input className="input search dmm-find" type="search" placeholder="Search code, title or label" aria-label="Search data modules" value={find} onChange={(e) => setFind(e.target.value)} />
                <select className="select dmm-auto" aria-label="Filter by label" data-testid="dmm-filter-label" value={label} onChange={(e) => setLabel(e.target.value)}><option value="">All labels</option>{o.labels.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.count})</option>)}<option value="-">Without a label</option></select>
              </div>
              {write && picked.size ? (
                <div className="row wrap dmm-bulk" data-testid="dmm-bulk">
                  <strong>{picked.size} selected</strong>
                  <select className="select dmm-auto" aria-label="Associate the selection with an SNS structure" data-testid="dmm-set-sns" disabled={busy} value="-" onChange={(e) => e.target.value !== '-' && void assign({ snsSet: e.target.value }, 'SNS structure set')}><option value="-">Associate with SNS…</option><option value="">Decide from the code</option>{sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                  <select className="select dmm-auto" aria-label="Add a label to the selection" data-testid="dmm-add-label" disabled={busy || !o.labels.length} value="" onChange={(e) => e.target.value && void assign({ add: [e.target.value] }, 'Label added')}><option value="">{o.labels.length ? 'Add label…' : 'No labels yet'}</option>{o.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                  <select className="select dmm-auto" aria-label="Remove a label from the selection" disabled={busy || !o.labels.length} value="" onChange={(e) => e.target.value && void assign({ remove: [e.target.value] }, 'Label removed')}><option value="">Remove label…</option>{o.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                  <button type="button" className="btn sm" onClick={() => setPicked(new Set())}>Clear</button>
                </div>
              ) : null}
              {rows.length === 0 ? <EmptyState icon="file" title={o.dms.length ? 'Nothing matches' : 'No data modules yet'}>{o.dms.length ? 'Choose another entry, label or search.' : 'Create or import data modules; they appear here.'}</EmptyState> : (
                <div className="table-wrap"><table className="table">
                  <thead><tr>
                    <th><input type="checkbox" aria-label="Select all shown" checked={allShown} onChange={() => setPicked(allShown ? new Set() : new Set(rows.map((d) => d.file)))} /></th>
                    <th>Data module</th><th>Labels</th><th>SNS structure</th><th>Publications</th><th><span className="dmm-sr">Actions</span></th>
                  </tr></thead>
                  <tbody>{rows.map((d) => (
                    <tr key={d.file} data-testid="dmm-row">
                      <td><input type="checkbox" aria-label={`Select ${d.dmc}`} checked={picked.has(d.file)} onChange={() => toggle(d.file)} /></td>
                      <td><Link className="dmm-dm" to={`/projects/${id}/editor?file=${encodeURIComponent(d.file)}`}><span>{d.techName}{d.infoName ? ` – ${d.infoName}` : ''}</span><span className="mono faint">{d.dmc} · {d.issueNumber}-{d.inWork}</span></Link></td>
                      <td><LabelTags ids={d.labels} labels={o.labels} /></td>
                      <td>
                        {d.snsPrivate ? <span title="A private structure: you see its titles, not the structure">{d.snsPrivate.name} <span className="faint">({d.snsPrivate.owner}, read only)</span></span>
                          : sets.find((s) => s.id === d.snsSet)?.name ?? <span className="badge warning">None</span>}
                        {d.snsChosen ? <span className="faint"> (chosen)</span> : null}
                        {d.snsTitle ? <div className="faint dmm-sns-title">{d.snsTitle}</div> : null}
                      </td>
                      <td title={o.publications.filter((p) => d.publications.includes(p.id)).map((p) => p.title).join(', ')}>{d.publications.length ? <span className="badge success">In {d.publications.length}</span> : <span className="badge warning">Unassigned</span>}</td>
                      <td className="dmm-row-actions">
                        <button type="button" className="icon-btn" title="Details: labels, SNS and publications" aria-label={`Details of ${d.dmc}`} data-testid="dmm-details" onClick={() => setDialog({ what: 'details', dmc: d.dmc })}><Icon name="sliders" size={14} /></button>
                        {graphics ? <button type="button" className="icon-btn" title="Create an ICN for this data module" aria-label={`Create an ICN for ${d.dmc}`} onClick={() => setDialog({ what: 'icn', dm: d })}><Icon name="image" size={14} /></button> : null}
                      </td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
            </>}
          </div>
        </section>
      </div>
      {dialog?.what === 'labels' ? <LabelsDialog projectId={id} labels={o.labels} can={write} onClose={close} onChanged={data.reload} /> : null}
      {dialog?.what === 'new' ? <NewStructureDialog projectId={id} sets={sets} fromPreset={dialog.preset} onClose={close} onCreated={saved} /> : null}
      {dialog?.what === 'import' ? <ImportDialog projectId={id} sets={o.snsSets.filter((s) => s.editable)} selected={set?.id ?? ''} onClose={close} onDone={saved} /> : null}
      {dialog?.what === 'entries' && set ? <EditEntries projectId={id} set={set} onClose={close} onSaved={() => saved()} /> : null}
      {dialog?.what === 'entry' && set ? <EntryDialog projectId={id} set={set} target={dialog.target} onClose={close} onSaved={(path) => { close(); data.reload(); if (path) setScope({ kind: 'set' }); }} /> : null}
      {dialog?.what === 'delete-entry' && set ? <ConfirmModal title="Delete this SNS entry?" danger icon="trash" confirmLabel="Delete" onClose={close}
        body={<p><span className="mono">{dialog.node.path}</span> {dialog.node.title}. Entries below it go too. An entry that data modules use cannot be deleted.</p>}
        onConfirm={() => { const n = dialog.node; close(); void deleteEntry(set, n); }} /> : null}
      {dialog?.what === 'delete-set' && set ? <ConfirmModal title={`Delete the structure "${set.name}"?`} danger icon="trash" confirmLabel="Delete" onClose={close}
        body={<p>Its {set.nodes.length} entries are removed. Data modules are not changed.</p>}
        onConfirm={() => { const s = set.id; close(); void act(() => dmManagerApi.deleteSet(id, s), 'Structure deleted', () => { setSetId(MAIN); setScope({ kind: 'all' }); }); }} /> : null}
      {dialog?.what === 'details' && o.dms.find((d) => d.dmc === dialog.dmc) ? <DmDetails projectId={id} dm={o.dms.find((d) => d.dmc === dialog.dmc)!} overview={o} can={write} onClose={close} onChanged={data.reload}
        onOpen={() => nav(`/projects/${id}/editor?file=${encodeURIComponent(o.dms.find((d) => d.dmc === dialog.dmc)!.file)}`)} onIcn={graphics ? () => setDialog({ what: 'icn', dm: o.dms.find((d) => d.dmc === dialog.dmc)! }) : undefined} /> : null}
      {dialog?.what === 'icn' ? <IcnDialog projectId={id} dm={dialog.dm} onClose={close} onCreated={() => { data.reload(); setTick((t) => t + 1); }} /> : null}
      {dialog?.what === 'reserve' ? <ReserveIcnDialog projectId={id} place={{ setId: dialog.setId, path: dialog.path }} onClose={close} onDone={() => setTick((t) => t + 1)} /> : null}
    </div>
  );
}
