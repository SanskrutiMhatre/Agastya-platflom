// Labels and details of the data modules of an S1000D project, used by SNS Management and by the editor's data module list. A label names
// a manual or publication (Maintenance Manual, Operator Manual, IPC ...). Labels and the SNS association are kept beside the project; the
// data module's XML is never changed by them.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { dmManagerApi, type Label, type LabelColor, type ManagedDm, type Overview } from '../api/dmManager';
import { useUi } from '../store/ui';
import { Icon } from './Icon';
import { Callout, ConfirmModal, Field, Loading, Modal, errText, useAsync } from './ui';
import '../styles/pages/dm-manager.css';

const COLORS: Array<[LabelColor, string]> = [['accent', 'Accent'], ['info', 'Blue'], ['success', 'Green'], ['warning', 'Amber'], ['danger', 'Red']];

export const LabelTags = ({ ids, labels }: { ids: string[]; labels: Label[] }) => (
  <span className="row wrap dmm-tags">{ids.map((l) => { const label = labels.find((x) => x.id === l); return label ? <span key={l} className={`badge ${label.color}`} data-testid="dmm-tag">{label.name}</span> : null; })}</span>
);

/** Create, rename, recolour and delete the project's labels. */
export function LabelsDialog({ projectId, labels, can, onClose, onChanged }: { projectId: string; labels: Label[]; can: boolean; onClose: () => void; onChanged: () => void }) {
  const [name, setName] = useState(''); const [color, setColor] = useState<LabelColor>('accent'); const [error, setError] = useState(''); const [del, setDel] = useState<Label | null>(null);
  const toast = useUi((s) => s.toast);
  const run = async (fn: () => Promise<unknown>, done: string) => { setError(''); try { await fn(); toast(done, 'success'); onChanged(); } catch (e) { setError(errText(e)); } };
  const colors = (value: LabelColor, onChange: (c: LabelColor) => void, aria: string) => <select className="select dmm-auto" aria-label={aria} disabled={!can} value={value} onChange={(e) => onChange(e.target.value as LabelColor)}>{COLORS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  return (
    <Modal title="Labels" onClose={onClose} width={600} buttons={<button type="button" className="btn" onClick={onClose}>Close</button>}>
      <div className="v2-stack" data-testid="labels-dialog">
        <p className="faint">A label names a manual or publication, for example Maintenance Manual, Operator Manual or Illustrated Parts Catalogue. One data module can carry several.</p>
        {labels.length ? null : <p className="faint">No labels yet.</p>}
        {labels.map((l) => (
          <div key={l.id} className="row wrap">
            <input className="input dmm-grow" aria-label={`Name of ${l.name}`} defaultValue={l.name} maxLength={60} disabled={!can} onBlur={(e) => { if (e.target.value.trim() && e.target.value !== l.name) void run(() => dmManagerApi.updateLabel(projectId, l.id, { name: e.target.value }), 'Label renamed'); }} />
            {colors(l.color, (c) => void run(() => dmManagerApi.updateLabel(projectId, l.id, { color: c }), 'Label colour changed'), `Colour of ${l.name}`)}
            <span className={`badge ${l.color}`} title="Data modules carrying it">{l.count}</span>
            {can ? <button type="button" className="icon-btn" aria-label={`Delete ${l.name}`} title="Delete label" onClick={() => setDel(l)}><Icon name="trash" size={14} /></button> : null}
          </div>
        ))}
        {can ? (
          <form className="row wrap" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run(async () => { await dmManagerApi.createLabel(projectId, { name, color }); setName(''); }, 'Label created'); }}>
            <input className="input dmm-grow" aria-label="New label name" data-testid="label-name" placeholder="New label, e.g. Operator Manual" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
            {colors(color, setColor, 'Colour of the new label')}
            <button type="submit" className="btn primary" data-testid="label-add" disabled={!name.trim()}>Add</button>
          </form>
        ) : null}
        {error ? <Callout tone="danger">{error}</Callout> : null}
      </div>
      {del ? <ConfirmModal title={`Delete the label "${del.name}"?`} danger icon="trash" confirmLabel="Delete" body={<p>It is removed from {del.count} data module{del.count === 1 ? '' : 's'}. The modules themselves are not changed.</p>} onClose={() => setDel(null)} onConfirm={() => { const l = del; setDel(null); void run(() => dmManagerApi.deleteLabel(projectId, l.id), 'Label deleted'); }} /> : null}
    </Modal>
  );
}

/** One data module: its labels, its SNS structure and the publications that contain it. Each change is saved at once. */
export function DmDetails({ projectId, dm, overview, can, onClose, onChanged, onOpen, onIcn }: {
  projectId: string; dm: ManagedDm; overview: Overview; can: boolean; onClose: () => void; onChanged: () => void; onOpen?: () => void; onIcn?: () => void;
}) {
  const toast = useUi((s) => s.toast);
  const [name, setName] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true); setError('');
    try { await fn(); toast(done, 'success'); onChanged(); } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const assign = (b: { add?: string[]; remove?: string[]; snsSet?: string }, done: string) => run(() => dmManagerApi.assign(projectId, { dmcs: [dm.dmc], ...b }), done);
  const create = () => run(async () => {
    const made = await dmManagerApi.createLabel(projectId, { name, color: 'accent' }) as { label: { id: string } };
    await dmManagerApi.assign(projectId, { dmcs: [dm.dmc], add: [made.label.id] });
    setName('');
  }, 'Label created and added');
  const inPubs = overview.publications.filter((p) => dm.publications.includes(p.id));
  return (
    <Modal title="Data module details" onClose={onClose} width={640} buttons={<>
      {onIcn ? <button type="button" className="btn" onClick={onIcn}><Icon name="image" size={14} />Create ICN</button> : null}
      {onOpen ? <button type="button" className="btn" onClick={onOpen}><Icon name="editor" size={14} />Open in editor</button> : null}
      <button type="button" className="btn primary" onClick={onClose}>Done</button>
    </>}>
      <div className="v2-stack" data-testid="dm-details" aria-busy={busy || undefined}>
        <div className="dmm-dm"><strong>{dm.techName}{dm.infoName ? ` – ${dm.infoName}` : ''}</strong><span className="mono faint">{dm.dmc} · {dm.issueNumber}-{dm.inWork}</span></div>
        <div className="v2-stack" role="group" aria-label="Labels">
          <h3>Labels</h3>
          {overview.labels.length ? (
            <div className="row wrap">{overview.labels.map((l) => {
              const on = dm.labels.includes(l.id);
              return <button key={l.id} type="button" className={`dmm-chip${on ? ` on badge ${l.color}` : ''}`} aria-pressed={on} disabled={!can || busy} data-testid="dm-label-chip"
                onClick={() => void assign(on ? { remove: [l.id] } : { add: [l.id] }, on ? `“${l.name}” removed` : `“${l.name}” added`)}>{on ? <Icon name="check" size={12} /> : <Icon name="plus" size={12} />}{l.name}</button>;
            })}</div>
          ) : <p className="faint">This project has no labels yet.</p>}
          {can ? (
            <form className="row wrap" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void create(); }}>
              <input className="input dmm-grow" aria-label="New label for this data module" data-testid="dm-new-label" placeholder="New label, e.g. Illustrated Parts Catalogue" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
              <button type="submit" className="btn" disabled={busy || !name.trim()} data-testid="dm-new-label-add">Create and add</button>
            </form>
          ) : null}
          <p className="pp-note">Labels do not change the data module: its content, issue and approval stay as they are.</p>
        </div>
        <Field label="SNS structure" hint="“Decide from the code” picks the structure that holds the module’s system and subsystem.">
          <select className="select" data-testid="dm-sns" disabled={!can || busy} value={dm.snsChosen ? dm.snsSet ?? '' : ''} onChange={(e) => void assign({ snsSet: e.target.value }, 'SNS structure set')}>
            <option value="">Decide from the code{!dm.snsChosen && dm.snsSet ? ` (now ${overview.snsSets.find((s) => s.id === dm.snsSet)?.name ?? ''})` : ''}</option>
            {overview.snsSets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <div className="v2-stack">
          <h3>Publications</h3>
          {inPubs.length ? <ul className="dmm-publist">{inPubs.map((p) => <li key={p.id}><Link to={`/projects/${projectId}/${p.main ? 'publication' : 'publications'}`}>{p.title || '(untitled)'}</Link>{p.main ? <span className="badge accent">Main</span> : null}</li>)}</ul>
            : <p className="faint">Not in any publication. It waits under “Unassigned DMCs” on the <Link to={`/projects/${projectId}/publication`}>Publication page</Link>.</p>}
        </div>
        {error ? <Callout tone="danger">{error}</Callout> : null}
      </div>
    </Modal>
  );
}

/** `DmDetails` for a data module known by its file name (the editor's list). */
export function DmDetailsFor({ projectId, file, can, onClose, onChanged }: { projectId: string; file: string; can: boolean; onClose: () => void; onChanged?: () => void }) {
  const data = useAsync(() => dmManagerApi.overview(projectId), [projectId]);
  const dm = data.data?.dms.find((d) => d.file === file);
  if (data.data && dm) return <DmDetails projectId={projectId} dm={dm} overview={data.data} can={can} onClose={onClose} onChanged={() => { data.reload(); onChanged?.(); }} />;
  return <Modal title="Data module details" onClose={onClose}>{data.error || (data.data && !dm) ? <Callout tone="danger">{data.error || 'This data module is not saved in the project yet.'}</Callout> : <Loading />}</Modal>;
}
