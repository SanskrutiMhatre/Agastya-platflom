// The Data Module Manager of an S1000D project: the SNS hierarchy on the left, every data module on the right, with its labels (the
// manuals it belongs to), its SNS structure and the publications that contain it. Labelling reuses a module; nothing is copied.

import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { dmManagerApi, type Label, type LabelColor, type ManagedDm, type Overview, type SnsLite, type SnsSet } from '../../api/dmManager';
import { IcnDialog } from '../../components/IcnDialog';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { Callout, ConfirmModal, EmptyState, Field, Loading, Modal, errText, useAsync } from '../../components/ui';
import { useProject } from '../../layouts/ProjectShell';
import { may } from '../../lib/roles';
import { useUi } from '../../store/ui';
import '../../styles/pages/dm-manager.css';

const COLORS: Array<[LabelColor, string]> = [['accent', 'Accent'], ['info', 'Blue'], ['success', 'Green'], ['warning', 'Amber'], ['danger', 'Red']];
const inNode = (d: ManagedDm, path: string): boolean => {
  const c = d.code; const full = [c.systemCode, `${c.subSystemCode}${c.subSubSystemCode}`, c.assyCode].join('/');
  return full === path || full.startsWith(`${path}/`);
};

export function DataModulesPage() {
  const { id, can } = useProject();
  const nav = useNavigate();
  const toast = useUi((s) => s.toast);
  const data = useAsync(() => dmManagerApi.overview(id), [id]);
  const [setId, setSetId] = useState('project');
  const [node, setNode] = useState('');          // '' = all, '-' = outside the chosen structure
  const [find, setFind] = useState('');
  const [label, setLabel] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [dialog, setDialog] = useState<'labels' | 'sns' | null>(null);
  const [icn, setIcn] = useState<{ dm?: ManagedDm } | null>(null);
  const [error, setError] = useState('');
  const write = may(can, 'dm.write'); const manage = may(can, 'config.write');
  const o: Overview | null = data.data ?? null;
  const set = o?.snsSets.find((s) => s.id === setId) ?? o?.snsSets[0];

  const rows = useMemo(() => {
    const q = find.trim().toLowerCase();
    return (o?.dms ?? []).filter((d) => (!label || d.labels.includes(label))
      && (!node || (node === '-' ? d.snsSet !== set?.id : d.snsSet === set?.id && inNode(d, node)))
      && (!q || `${d.dmc} ${d.techName} ${d.infoName}`.toLowerCase().includes(q)));
  }, [o, find, label, node, set]);

  if (!o || !set) return data.error ? <div className="v2-page pp"><Callout tone="danger" title="The data modules could not be read">{data.error}</Callout></div> : <Loading />;

  const count = (path: string) => o.dms.filter((d) => d.snsSet === set.id && inNode(d, path)).length;
  const assign = async (b: { add?: string[]; remove?: string[]; snsSet?: string }, done: string) => {
    setError('');
    try { await dmManagerApi.assign(id, { dmcs: o.dms.filter((d) => picked.has(d.file)).map((d) => d.dmc), ...b }); toast(done, 'success'); data.reload(); }
    catch (e) { setError(errText(e)); }
  };
  const toggle = (file: string) => setPicked((s) => { const n = new Set(s); if (n.has(file)) n.delete(file); else n.add(file); return n; });
  const allShown = rows.length > 0 && rows.every((d) => picked.has(d.file));
  const labelById = new Map(o.labels.map((l) => [l.id, l]));
  const treeButton = (key: string, text: string, n: number, level = 0) => (
    <button key={key || 'all'} type="button" className="dmm-node" style={{ paddingLeft: `calc(var(--space-3) + ${level * 16}px)` }} aria-pressed={node === key} onClick={() => setNode(key)}>
      <span className="trunc">{text}</span><span className="count">{n}</span>
    </button>
  );

  return (
    <div className="v2-page pp" data-testid="dm-manager">
      <PageHeader icon="database" title="Data Module Manager" sub="Every data module with its place in the numbering, its labels and its publications."
        stats={[{ label: 'Data modules', value: o.dms.length }, { label: 'Labels', value: o.labels.length }, { label: 'SNS structures', value: o.snsSets.length }, { label: 'Publications', value: o.publications.length }]}
        actions={<>
          <button type="button" className="btn" data-testid="dmm-labels" onClick={() => setDialog('labels')}><Icon name="flag" size={14} />Labels</button>
          <button type="button" className="btn" data-testid="dmm-sns" onClick={() => setDialog('sns')}><Icon name="tree" size={14} />SNS structures</button>
          <Link className="btn" to={`/projects/${id}/publications`}><Icon name="book" size={14} />Publications</Link>
          {may(can, 'graphics.write') ? <button type="button" className="btn" data-testid="dmm-icn" onClick={() => setIcn({})}><Icon name="image" size={14} />Create ICN</button> : null}
          {write ? <button type="button" className="btn primary" data-testid="dmm-new" onClick={() => nav(`/projects/${id}/editor?create=1`)}><Icon name="plus" size={14} />New data module</button> : null}
        </>} />
      {error ? <div className="pp-gap"><Callout tone="danger">{error}</Callout></div> : null}
      <div className="dmm-layout">
        <section className="card dmm-tree" aria-label="Hierarchy">
          <div className="card-body pp-form">
            <Field label="SNS structure"><select className="select" data-testid="dmm-structure" value={set.id} onChange={(e) => { setSetId(e.target.value); setNode(''); }}>{o.snsSets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            <div className="dmm-nodes">
              {treeButton('', 'All data modules', o.dms.length)}
              {set.nodes.map((n) => treeButton(n.path, `${n.code}  ${n.title}`, count(n.path), n.level - 1))}
              {treeButton('-', 'Outside this structure', o.dms.filter((d) => d.snsSet !== set.id).length)}
            </div>
            {set.nodes.length ? null : <p className="pp-note">This structure has no entries yet.</p>}
          </div>
        </section>
        <section className="card dmm-list" aria-label="Data modules">
          <div className="card-body pp-form">
            <div className="row wrap">
              <input className="input search dmm-find" type="search" placeholder="Search code or title" aria-label="Search data modules" value={find} onChange={(e) => setFind(e.target.value)} />
              <select className="select dmm-auto" aria-label="Filter by label" data-testid="dmm-filter-label" value={label} onChange={(e) => setLabel(e.target.value)}><option value="">All labels</option>{o.labels.map((l) => <option key={l.id} value={l.id}>{l.name} ({l.count})</option>)}</select>
              <span className="faint">{rows.length} shown</span>
            </div>
            {write && picked.size ? (
              <div className="row wrap dmm-bulk" data-testid="dmm-bulk">
                <strong>{picked.size} selected</strong>
                <select className="select dmm-auto" aria-label="Add a label to the selection" data-testid="dmm-add-label" value="" onChange={(e) => e.target.value && void assign({ add: [e.target.value] }, 'Label added')}><option value="">Add label…</option>{o.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                <select className="select dmm-auto" aria-label="Remove a label from the selection" value="" onChange={(e) => e.target.value && void assign({ remove: [e.target.value] }, 'Label removed')}><option value="">Remove label…</option>{o.labels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                <select className="select dmm-auto" aria-label="Set the SNS structure of the selection" data-testid="dmm-set-sns" value="-" onChange={(e) => e.target.value !== '-' && void assign({ snsSet: e.target.value }, 'SNS structure set')}><option value="-">SNS structure…</option><option value="">Decide from the code</option>{o.snsSets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                <button type="button" className="btn sm" onClick={() => setPicked(new Set())}>Clear</button>
              </div>
            ) : null}
            {rows.length === 0 ? <EmptyState icon="file" title={o.dms.length ? 'Nothing matches' : 'No data modules yet'} /> : (
              <div className="table-wrap"><table className="table">
                <thead><tr>
                  <th><input type="checkbox" aria-label="Select all shown" checked={allShown} onChange={() => setPicked(allShown ? new Set() : new Set(rows.map((d) => d.file)))} /></th>
                  <th>Data module</th><th>Labels</th><th>SNS structure</th><th className="num">Publications</th><th><span className="faint">ICN</span></th>
                </tr></thead>
                <tbody>{rows.map((d) => (
                  <tr key={d.file} data-testid="dmm-row">
                    <td><input type="checkbox" aria-label={`Select ${d.dmc}`} checked={picked.has(d.file)} onChange={() => toggle(d.file)} /></td>
                    <td><Link className="dmm-dm" to={`/projects/${id}/editor?file=${encodeURIComponent(d.file)}`}><span>{d.techName}{d.infoName ? ` – ${d.infoName}` : ''}</span><span className="mono faint">{d.dmc} · {d.issueNumber}-{d.inWork}</span></Link></td>
                    <td><span className="row wrap">{d.labels.map((l) => <span key={l} className={`badge ${labelById.get(l)?.color ?? ''}`} data-testid="dmm-tag">{labelById.get(l)?.name}</span>)}</span></td>
                    <td>{o.snsSets.find((s) => s.id === d.snsSet)?.name ?? <span className="faint">—</span>}{d.snsChosen ? <span className="faint"> (chosen)</span> : null}</td>
                    <td className="num" title={o.publications.filter((p) => d.publications.includes(p.id)).map((p) => p.title).join(', ')}>{d.publications.length}</td>
                    <td>{may(can, 'graphics.write') ? <button type="button" className="icon-btn" title="Create an ICN for this data module" aria-label={`Create an ICN for ${d.dmc}`} onClick={() => setIcn({ dm: d })}><Icon name="image" size={14} /></button> : null}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </div>
        </section>
      </div>
      {dialog === 'labels' ? <Labels id={id} labels={o.labels} can={write} onClose={() => setDialog(null)} onChanged={data.reload} /> : null}
      {dialog === 'sns' ? <Structures id={id} sets={o.snsSets} can={manage} onClose={() => setDialog(null)} onChanged={data.reload} /> : null}
      {icn ? <IcnDialog projectId={id} dm={icn.dm} setId={icn.dm ? undefined : set.id} snsPath={icn.dm || node === '-' ? undefined : node} onClose={() => setIcn(null)} /> : null}
    </div>
  );
}

function Labels({ id, labels, can, onClose, onChanged }: { id: string; labels: Label[]; can: boolean; onClose: () => void; onChanged: () => void }) {
  const [name, setName] = useState(''); const [color, setColor] = useState<LabelColor>('accent'); const [error, setError] = useState(''); const [del, setDel] = useState<Label | null>(null);
  const run = async (fn: () => Promise<unknown>) => { setError(''); try { await fn(); onChanged(); } catch (e) { setError(errText(e)); } };
  const colors = (value: LabelColor, onChange: (c: LabelColor) => void, aria: string) => <select className="select dmm-auto" aria-label={aria} disabled={!can} value={value} onChange={(e) => onChange(e.target.value as LabelColor)}>{COLORS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  return (
    <Modal title="Labels" onClose={onClose} width={560} buttons={<button type="button" className="btn" onClick={onClose}>Close</button>}>
      <div className="v2-stack" data-testid="labels-dialog">
        <p className="faint">A label names a manual or publication, for example Maintenance Manual, Operator Manual or IPC. One data module can carry several.</p>
        {labels.map((l) => (
          <div key={l.id} className="row wrap">
            <input className="input dmm-grow" aria-label={`Name of ${l.name}`} defaultValue={l.name} disabled={!can} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== l.name) void run(() => dmManagerApi.updateLabel(id, l.id, { name: e.target.value })); }} />
            {colors(l.color, (c) => void run(() => dmManagerApi.updateLabel(id, l.id, { color: c })), `Colour of ${l.name}`)}
            <span className={`badge ${l.color}`}>{l.count}</span>
            {can ? <button type="button" className="icon-btn" aria-label={`Delete ${l.name}`} title="Delete label" onClick={() => setDel(l)}><Icon name="trash" size={14} /></button> : null}
          </div>
        ))}
        {can ? (
          <form className="row wrap" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run(async () => { await dmManagerApi.createLabel(id, { name, color }); setName(''); }); }}>
            <input className="input dmm-grow" aria-label="New label name" data-testid="label-name" placeholder="New label, e.g. Operator Manual" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            {colors(color, setColor, 'Colour of the new label')}
            <button type="submit" className="btn primary" data-testid="label-add" disabled={!name.trim()}>Add</button>
          </form>
        ) : null}
        {error ? <Callout tone="danger">{error}</Callout> : null}
      </div>
      {del ? <ConfirmModal title={`Delete the label "${del.name}"?`} danger icon="trash" confirmLabel="Delete" body={<p>It is removed from {del.count} data module{del.count === 1 ? '' : 's'}. The modules themselves are not changed.</p>} onClose={() => setDel(null)} onConfirm={() => { const l = del; setDel(null); void run(() => dmManagerApi.deleteLabel(id, l.id)); }} /> : null}
    </Modal>
  );
}

function Structures({ id, sets, can, onClose, onChanged }: { id: string; sets: SnsSet[]; can: boolean; onClose: () => void; onChanged: () => void }) {
  const [editing, setEditing] = useState<SnsSet | null>(null);
  const [name, setName] = useState(''); const [from, setFrom] = useState(''); const [csv, setCsv] = useState(''); const [error, setError] = useState(''); const [del, setDel] = useState<SnsSet | null>(null);
  const run = async (fn: () => Promise<unknown>) => { setError(''); try { await fn(); onChanged(); } catch (e) { setError(errText(e)); } };
  if (editing) return <EditStructure id={id} set={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />;
  return (
    <Modal title="SNS structures" onClose={onClose} width={680} sticky={!!csv.trim()} buttons={<button type="button" className="btn" onClick={onClose}>Close</button>}>
      <div className="v2-stack" data-testid="sns-sets-dialog">
        {sets.map((s) => (
          <div key={s.id} className="row wrap dmm-set">
            <span className="dmm-grow"><strong>{s.name}</strong> <span className="faint">{s.nodes.length} entries</span></span>
            {s.id === 'project' ? <Link className="btn sm" to={`/projects/${id}/settings/s1000d`}>Edit in settings</Link> : can ? <>
              <button type="button" className="btn sm" data-testid="sns-set-edit" onClick={() => setEditing(s)}>Edit</button>
              <button type="button" className="icon-btn" aria-label={`Delete ${s.name}`} title="Delete structure" onClick={() => setDel(s)}><Icon name="trash" size={14} /></button>
            </> : null}
          </div>
        ))}
        {can ? <>
          <h3>New structure</h3>
          <div className="pp-grid-2">
            <Field label="Name"><input className="input" data-testid="sns-set-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Start from"><select className="select" value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Empty, or the CSV below</option>{sets.map((s) => <option key={s.id} value={s.id}>A copy of {s.name}</option>)}</select></Field>
          </div>
          {from ? null : <Field label="Import (optional)" hint="CSV, one entry per line: system,subsystem,assembly,title"><textarea className="input mono dmm-text" data-testid="sns-set-csv" rows={5} value={csv} placeholder={'system,subsystem,assembly,title\n72,,,Engine\n72,10,,Block'} onChange={(e) => setCsv(e.target.value)} /></Field>}
          <div className="row wrap">
            <button type="button" className="btn primary" data-testid="sns-set-create" disabled={!name.trim()} onClick={() => void run(async () => { await dmManagerApi.createSet(id, { name, copyOf: from || undefined, text: from ? undefined : csv, format: 'csv' }); setName(''); setCsv(''); setFrom(''); })}>Create structure</button>
            <label className="btn">Load a CSV file<input type="file" hidden accept=".csv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(setCsv); }} /></label>
          </div>
        </> : <p className="faint">A Project Manager or owner creates and changes structures.</p>}
        {error ? <Callout tone="danger">{error}</Callout> : null}
      </div>
      {del ? <ConfirmModal title={`Delete the structure "${del.name}"?`} danger icon="trash" confirmLabel="Delete" body={<p>Data modules are not changed.</p>} onClose={() => setDel(null)} onConfirm={() => { const s = del; setDel(null); void run(() => dmManagerApi.deleteSet(id, s.id)); }} /> : null}
    </Modal>
  );
}

function EditStructure({ id, set, onClose, onSaved }: { id: string; set: SnsSet; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(set.name);
  const [nodes, setNodes] = useState<Array<Pick<SnsLite, 'path' | 'title'>>>(set.nodes.map(({ path, title }) => ({ path, title })));
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const change = (i: number, k: 'path' | 'title', v: string) => setNodes(nodes.map((n, j) => (j === i ? { ...n, [k]: v } : n)));
  const save = async () => {
    setBusy(true); setError('');
    try { await dmManagerApi.updateSet(id, set.id, { name, nodes: nodes.filter((n) => n.path.trim()) }); onSaved(); } catch (e) { setError(errText(e)); setBusy(false); }
  };
  return (
    <Modal title={`Edit ${set.name}`} onClose={onClose} width={720} sticky buttons={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" data-testid="sns-set-save" disabled={busy || !name.trim()} onClick={save}>Save structure</button></>}>
      <div className="v2-stack">
        <Field label="Name"><input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <p className="faint">A path is system, system/subsystem or system/subsystem/assembly, for example 72/10/00.</p>
        <div className="dmm-rows">
          {nodes.map((n, i) => (
            <div key={i} className="row">
              <input className="input mono dmm-path" aria-label={`Path ${i + 1}`} value={n.path} onChange={(e) => change(i, 'path', e.target.value.toUpperCase())} />
              <input className="input dmm-grow" aria-label={`Title ${i + 1}`} value={n.title} maxLength={300} onChange={(e) => change(i, 'title', e.target.value)} />
              <button type="button" className="icon-btn" aria-label={`Remove entry ${i + 1}`} title="Remove entry" onClick={() => setNodes(nodes.filter((_, j) => j !== i))}><Icon name="trash" size={14} /></button>
            </div>
          ))}
        </div>
        <div><button type="button" className="btn sm" data-testid="sns-set-add" onClick={() => setNodes([...nodes, { path: '', title: '' }])}><Icon name="plus" size={14} />Add entry</button></div>
        {error ? <Callout tone="danger">{error}</Callout> : null}
      </div>
    </Modal>
  );
}
