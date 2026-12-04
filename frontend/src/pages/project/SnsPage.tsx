// SNS Management of an S1000D project: the numbering structures (create, import, edit, export), the hierarchy of the chosen one, and the
// data modules numbered from it, with their labels and the publications that contain them. Associating or labelling a module never
// changes its XML; nothing is copied.

import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { dmManagerApi, type ManagedDm, type Overview, type SnsLite, type SnsSet } from '../../api/dmManager';
import { s1000dApi } from '../../api/s1000d';
import { DmDetails, LabelTags, LabelsDialog } from '../../components/DmLabels';
import { IcnDialog } from '../../components/IcnDialog';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { Callout, ConfirmModal, EmptyState, Loading, errText, useAsync } from '../../components/ui';
import { useProject } from '../../layouts/ProjectShell';
import { may } from '../../lib/roles';
import { useUi } from '../../store/ui';
import { EditEntries, EntryDialog, ImportDialog, NewStructureDialog, exportStructure, type EntryTarget } from './sns/StructureDialogs';
import '../../styles/pages/dm-manager.css';

const MAIN = 'project';
const inNode = (d: ManagedDm, path: string): boolean => {
  const c = d.code; const full = [c.systemCode, `${c.subSystemCode}${c.subSubSystemCode}`, c.assyCode].join('/');
  return full === path || full.startsWith(`${path}/`);
};
const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const KIND = ['system', 'subsystem', 'assembly'];

type Dialog = { what: 'labels' | 'new' | 'import' | 'entries' | 'delete-set' } | { what: 'entry'; target: EntryTarget } | { what: 'delete-entry'; node: SnsLite } | { what: 'details'; dmc: string } | { what: 'icn'; dm?: ManagedDm };

export function SnsPage() {
  const { id, can } = useProject();
  const nav = useNavigate();
  const toast = useUi((s) => s.toast);
  const data = useAsync(() => dmManagerApi.overview(id), [id]);
  const [setId, setSetId] = useState(MAIN);
  const [node, setNode] = useState('');          // '' = all, '-' = outside the chosen structure
  const [treeFind, setTreeFind] = useState('');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [find, setFind] = useState('');
  const [label, setLabel] = useState('');        // a label id, or '-' = modules without a label
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const write = may(can, 'dm.write'); const manage = may(can, 'config.write');
  const o: Overview | null = data.data ?? null;
  const set = o?.snsSets.find((s) => s.id === setId) ?? o?.snsSets[0];

  const rows = useMemo(() => {
    const q = find.trim().toLowerCase();
    const names = new Map((o?.labels ?? []).map((l) => [l.id, l.name]));
    return (o?.dms ?? []).filter((d) => (!label || (label === '-' ? !d.labels.length : d.labels.includes(label)))
      && (!node || (node === '-' ? d.snsSet !== set?.id : d.snsSet === set?.id && inNode(d, node)))
      && (!q || `${d.dmc} ${d.techName} ${d.infoName} ${d.labels.map((l) => names.get(l)).join(' ')}`.toLowerCase().includes(q)));
  }, [o, find, label, node, set]);

  const shownNodes = useMemo(() => {
    const all = set?.nodes ?? [];
    const q = treeFind.trim().toLowerCase();
    if (q) {
      const keep = new Set<string>();
      for (const n of all) if (`${n.code} ${n.path} ${n.title}`.toLowerCase().includes(q)) for (let p = n.path; p; p = parentOf(p)) keep.add(p);
      return all.filter((n) => keep.has(n.path));
    }
    return all.filter((n) => { for (let p = parentOf(n.path); p; p = parentOf(p)) if (closed.has(p)) return false; return true; });
  }, [set, treeFind, closed]);

  if (!o || !set) return data.error ? <div className="v2-page pp"><Callout tone="danger" title="The SNS could not be read">{data.error}</Callout></div> : <Loading />;

  const of = (s: SnsSet) => o.dms.filter((d) => d.snsSet === s.id);
  const mine = of(set);
  const count = (path: string) => mine.filter((d) => inNode(d, path)).length;
  const outside = o.dms.filter((d) => !d.snsSet).length;
  const choose = (s: string) => { setSetId(s); setNode(''); setTreeFind(''); setClosed(new Set()); };
  const close = () => setDialog(null);
  const saved = (select?: string) => { close(); data.reload(); if (select) choose(select); };
  const act = async (fn: () => Promise<unknown>, done: string, after?: () => void) => {
    setError(''); setBusy(true);
    try { await fn(); toast(done, 'success'); after?.(); data.reload(); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const assign = (b: { add?: string[]; remove?: string[]; snsSet?: string }, done: string) => act(() => dmManagerApi.assign(id, { dmcs: o.dms.filter((d) => picked.has(d.file)).map((d) => d.dmc), ...b }), done);
  const toggle = (file: string) => setPicked((s) => { const n = new Set(s); if (n.has(file)) n.delete(file); else n.add(file); return n; });
  const allShown = rows.length > 0 && rows.every((d) => picked.has(d.file));
  const hasKids = (path: string) => set.nodes.some((n) => parentOf(n.path) === path);
  const deleteEntry = (n: SnsLite) => act(
    () => (set.id === MAIN ? s1000dApi.deleteSns(id, n.path, true) : dmManagerApi.updateSet(id, set.id, { nodes: set.nodes.filter((x) => x.path !== n.path && !x.path.startsWith(`${n.path}/`)) })),
    'Entry deleted', () => { if (node === n.path || node.startsWith(`${n.path}/`)) setNode(''); });
  const nodeTitle = node === '-' ? 'Outside this structure' : node ? `${node.replace(/\//g, '-')} ${set.nodes.find((n) => n.path === node)?.title ?? ''}` : 'All data modules';
  const filterButton = (key: string, text: string, n: number) => (
    <button type="button" className="dmm-node" aria-pressed={node === key} onClick={() => setNode(key)}><span className="trunc">{text}</span><span className="count">{n}</span></button>
  );

  return (
    <div className="v2-page pp" data-testid="dm-manager">
      <PageHeader icon="tree" title="SNS Management" sub="The standard numbering system structures of this project, and the data modules numbered from them."
        stats={[{ label: 'SNS structures', value: o.snsSets.length }, { label: 'Entries in the selected one', value: set.nodes.length }, { label: 'Data modules', value: o.dms.length }, { label: 'Outside every structure', value: outside, tone: outside ? 'warn' : undefined }]}
        actions={<>
          <button type="button" className="btn" data-testid="dmm-labels" onClick={() => setDialog({ what: 'labels' })}><Icon name="flag" size={14} />Labels</button>
          {write ? <button type="button" className="btn" data-testid="dmm-new" onClick={() => nav(`/projects/${id}/editor?create=1`)}><Icon name="plus" size={14} />New data module</button> : null}
          {manage ? <>
            <button type="button" className="btn" data-testid="sns-import" onClick={() => setDialog({ what: 'import' })}><Icon name="upload" size={14} />Import structure</button>
            <button type="button" className="btn primary" data-testid="dmm-sns" onClick={() => setDialog({ what: 'new' })}><Icon name="folderPlus" size={14} />New structure</button>
          </> : null}
        </>} />
      {error ? <div className="pp-gap"><Callout tone="danger">{error}</Callout></div> : null}
      {!manage ? <div className="pp-gap"><Callout tone="info">A Project Manager or owner creates, imports and changes structures.</Callout></div> : null}
      <div className="dmm-layout">
        <div className="dmm-side">
          <section className="card" aria-label="SNS structures">
            <div className="card-head"><h3><Icon name="layers" />Structures</h3></div>
            <div className="card-body dmm-nodes" data-testid="dmm-structure">
              {o.snsSets.map((s) => (
                <button key={s.id} type="button" className="dmm-structure" data-testid="sns-structure" aria-pressed={s.id === set.id} onClick={() => choose(s.id)}>
                  <span className="dmm-dm"><span className="trunc">{s.name}</span><span className="faint">{s.nodes.length} entr{s.nodes.length === 1 ? 'y' : 'ies'} · {of(s).length} data module{of(s).length === 1 ? '' : 's'}</span></span>
                  {s.id === MAIN ? <span className="badge accent">Project</span> : null}
                </button>
              ))}
            </div>
          </section>
          <section className="card" aria-label="Hierarchy">
            <div className="card-head pp-head-wrap">
              <h3 className="trunc" title={set.name}><Icon name="tree" />{set.name}</h3>
              <div className="row wrap">
                <button type="button" className="icon-btn" title="Expand all" aria-label="Expand all" onClick={() => setClosed(new Set())}><Icon name="expand" size={14} /></button>
                <button type="button" className="icon-btn" title="Collapse all" aria-label="Collapse all" onClick={() => setClosed(new Set(set.nodes.filter((n) => n.level < 3).map((n) => n.path)))}><Icon name="collapse" size={14} /></button>
                <button type="button" className="icon-btn" title="Export as CSV" aria-label="Export as CSV" data-testid="sns-export" disabled={!set.nodes.length} onClick={() => void act(() => exportStructure(set), 'Structure exported')}><Icon name="download" size={14} /></button>
                {manage && set.id !== MAIN ? <>
                  <button type="button" className="icon-btn" title="Rename, or edit all entries" aria-label="Rename, or edit all entries" data-testid="sns-set-edit" onClick={() => setDialog({ what: 'entries' })}><Icon name="edit" size={14} /></button>
                  <button type="button" className="icon-btn" title="Delete structure" aria-label={`Delete ${set.name}`} onClick={() => setDialog({ what: 'delete-set' })}><Icon name="trash" size={14} /></button>
                </> : null}
              </div>
            </div>
            <div className="card-body pp-form">
              {set.nodes.length > 8 ? <input className="input search" type="search" placeholder="Find a code or title" aria-label="Search the hierarchy" value={treeFind} onChange={(e) => setTreeFind(e.target.value)} /> : null}
              <div className="dmm-nodes dmm-scroll">
                {filterButton('', 'All data modules', o.dms.length)}
                {shownNodes.map((n) => (
                  <div key={n.path} className="dmm-entry" data-testid="sns-entry" style={{ paddingLeft: `calc(var(--space-4) * ${n.level - 1})` }}>
                    {hasKids(n.path) && !treeFind ? <button type="button" className="icon-btn dmm-twist" aria-expanded={!closed.has(n.path)} aria-label={`${closed.has(n.path) ? 'Expand' : 'Collapse'} ${n.path}`} title={closed.has(n.path) ? 'Expand' : 'Collapse'} onClick={() => setClosed((c) => { const x = new Set(c); if (x.has(n.path)) x.delete(n.path); else x.add(n.path); return x; })}><Icon name={closed.has(n.path) ? 'right' : 'down'} size={14} /></button> : <span className="dmm-twist" />}
                    <button type="button" className="dmm-node" aria-pressed={node === n.path} title={`${n.path} ${n.title}`} onClick={() => setNode(n.path)}>
                      <span className="mono dmm-code">{n.code}</span><span className="trunc">{n.title || <span className="faint">no title</span>}</span><span className="count">{count(n.path)}</span>
                    </button>
                    {manage ? <span className="dmm-entry-actions">
                      {n.level < 3 ? <button type="button" className="icon-btn" title={`Add ${KIND[n.level]}`} aria-label={`Add below ${n.path}`} onClick={() => setDialog({ what: 'entry', target: { parent: n.path } })}><Icon name="plus" size={14} /></button> : null}
                      <button type="button" className="icon-btn" title="Edit entry" aria-label={`Edit ${n.path}`} onClick={() => setDialog({ what: 'entry', target: { parent: parentOf(n.path), node: n } })}><Icon name="edit" size={14} /></button>
                      <button type="button" className="icon-btn" title="Delete entry" aria-label={`Delete ${n.path}`} onClick={() => setDialog({ what: 'delete-entry', node: n })}><Icon name="trash" size={14} /></button>
                    </span> : null}
                  </div>
                ))}
                {filterButton('-', 'Outside this structure', o.dms.length - mine.length)}
              </div>
              {set.nodes.length ? null : <p className="pp-note">This structure has no entries yet.{manage ? ' Add a system, or import entries.' : ''}</p>}
              {manage ? <div className="row wrap">
                <button type="button" className="btn sm" data-testid="sns-add-system" onClick={() => setDialog({ what: 'entry', target: { parent: '' } })}><Icon name="plus" size={14} />Add system</button>
                {set.id === MAIN ? <Link className="btn sm" to={`/projects/${id}/settings/s1000d`} title="Presets, enforcement and the other S1000D settings">S1000D settings</Link> : null}
              </div> : null}
            </div>
          </section>
        </div>
        <section className="card dmm-list" aria-label="Data modules">
          <div className="card-head"><h3 className="trunc" title={nodeTitle}><Icon name="file" />{nodeTitle}</h3><span className="faint">{rows.length} of {o.dms.length}</span></div>
          <div className="card-body pp-form">
            <div className="row wrap">
              <input className="input search dmm-find" type="search" placeholder="Search code, title or label" aria-label="Search data modules" value={find} onChange={(e) => setFind(e.target.value)} />
              <select className="select dmm-auto" aria-label="Filter by label" data-testid="dmm-filter-label" value={label} onChange={(e) => setLabel(e.target.value)}><option value="">All labels</option>{o.labels.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.count})</option>)}<option value="-">Without a label</option></select>
            </div>
            {write && picked.size ? (
              <div className="row wrap dmm-bulk" data-testid="dmm-bulk">
                <strong>{picked.size} selected</strong>
                <select className="select dmm-auto" aria-label="Associate the selection with an SNS structure" data-testid="dmm-set-sns" disabled={busy} value="-" onChange={(e) => e.target.value !== '-' && void assign({ snsSet: e.target.value }, 'SNS structure set')}><option value="-">Associate with SNS…</option><option value="">Decide from the code</option>{o.snsSets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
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
                    <td>{o.snsSets.find((s) => s.id === d.snsSet)?.name ?? <span className="badge warning">None</span>}{d.snsChosen ? <span className="faint"> (chosen)</span> : null}</td>
                    <td title={o.publications.filter((p) => d.publications.includes(p.id)).map((p) => p.title).join(', ')}>{d.publications.length ? <span className="badge success">In {d.publications.length}</span> : <span className="badge warning">Unassigned</span>}</td>
                    <td className="dmm-row-actions">
                      <button type="button" className="icon-btn" title="Details: labels, SNS and publications" aria-label={`Details of ${d.dmc}`} data-testid="dmm-details" onClick={() => setDialog({ what: 'details', dmc: d.dmc })}><Icon name="sliders" size={14} /></button>
                      {may(can, 'graphics.write') ? <button type="button" className="icon-btn" title="Create an ICN for this data module" aria-label={`Create an ICN for ${d.dmc}`} onClick={() => setDialog({ what: 'icn', dm: d })}><Icon name="image" size={14} /></button> : null}
                    </td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </div>
        </section>
      </div>
      {dialog?.what === 'labels' ? <LabelsDialog projectId={id} labels={o.labels} can={write} onClose={close} onChanged={data.reload} /> : null}
      {dialog?.what === 'new' ? <NewStructureDialog projectId={id} sets={o.snsSets} onClose={close} onCreated={saved} /> : null}
      {dialog?.what === 'import' ? <ImportDialog projectId={id} sets={o.snsSets} selected={set.id} onClose={close} onDone={saved} /> : null}
      {dialog?.what === 'entries' ? <EditEntries projectId={id} set={set} onClose={close} onSaved={() => saved()} /> : null}
      {dialog?.what === 'entry' ? <EntryDialog projectId={id} set={set} target={dialog.target} onClose={close} onSaved={(path) => { saved(); if (path) setNode(path); }} /> : null}
      {dialog?.what === 'delete-entry' ? <ConfirmModal title="Delete this SNS entry?" danger icon="trash" confirmLabel="Delete" onClose={close}
        body={<p><span className="mono">{dialog.node.path}</span> {dialog.node.title}. Entries below it go too. An entry that data modules use cannot be deleted.</p>}
        onConfirm={() => { const n = dialog.node; close(); void deleteEntry(n); }} /> : null}
      {dialog?.what === 'delete-set' ? <ConfirmModal title={`Delete the structure "${set.name}"?`} danger icon="trash" confirmLabel="Delete" onClose={close}
        body={<p>Its {set.nodes.length} entries are removed. Data modules are not changed.</p>}
        onConfirm={() => { const s = set.id; close(); void act(() => dmManagerApi.deleteSet(id, s), 'Structure deleted', () => choose(MAIN)); }} /> : null}
      {dialog?.what === 'details' && o.dms.find((d) => d.dmc === dialog.dmc) ? <DmDetails projectId={id} dm={o.dms.find((d) => d.dmc === dialog.dmc)!} overview={o} can={write} onClose={close} onChanged={data.reload}
        onOpen={() => nav(`/projects/${id}/editor?file=${encodeURIComponent(o.dms.find((d) => d.dmc === dialog.dmc)!.file)}`)} onIcn={may(can, 'graphics.write') ? () => setDialog({ what: 'icn', dm: o.dms.find((d) => d.dmc === dialog.dmc) }) : undefined} /> : null}
      {dialog?.what === 'icn' ? <IcnDialog projectId={id} dm={dialog.dm} setId={dialog.dm ? undefined : set.id} snsPath={dialog.dm || node === '-' ? undefined : node} onClose={close} onCreated={() => data.reload()} /> : null}
    </div>
  );
}
