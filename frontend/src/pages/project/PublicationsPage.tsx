// Every publication module of an S1000D project. The main one is edited, reviewed and released on the Publication page; the others are
// created, arranged, built, imported and exported here, and any of them can be made the main one.

import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { dmManagerApi, type ManagedDm, type Overview, type PmNode, type Publication, type PublicationDetail, type PublicationMeta } from '../../api/dmManager';
import { LabelTags } from '../../components/DmLabels';
import { ReferencePublication, referenceEntry, referenceName } from '../../components/PublicationRefs';
import { Icon } from '../../components/Icon';
import { IsoSelect } from '../../components/IsoSelect';
import { PageHeader } from '../../components/PageHeader';
import { Callout, ConfirmModal, EmptyState, Field, Loading, Modal, Spinner, errText, fmtDate, useAsync } from '../../components/ui';
import { useProject } from '../../layouts/ProjectShell';
import { WatermarkChoice } from '../../components/WatermarkChoice';
import type { PdfMark } from '../../lib/watermark';
import { may } from '../../lib/roles';
import { useUi } from '../../store/ui';
import '../../styles/pages/dm-manager.css';

const codeOf = (p: PublicationMeta) => `PMC-${p.modelIdentCode}-${p.pmIssuer}-${p.pmNumber}-${p.pmVolume} · ${p.issueNumber}-${p.inWork}`;
const same = (a: Record<string, string> | undefined, b: Record<string, string>) => !!a && Object.keys(b).every((k) => (a[k] ?? '') === (b[k] ?? ''));

export function PublicationsPage() {
  const { id, can } = useProject();
  const toast = useUi((s) => s.toast);
  const list = useAsync(() => dmManagerApi.publications(id), [id]);
  const [creating, setCreating] = useState<{ copyOf?: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ what: 'delete' | 'main'; p: Publication } | null>(null);
  const [busy, setBusy] = useState(''); const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const [watermark, setWatermark] = useState<PdfMark | undefined>(undefined);
  const write = may(can, 'pm.write');

  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key); setError('');
    try { await fn(); toast(done, 'success'); list.reload(); } catch (e) { setError(errText(e)); } finally { setBusy(''); }
  };
  if (!list.data) return list.error ? <div className="v2-page pp"><Callout tone="danger" title="The publications could not be read">{list.error}</Callout></div> : <Loading />;

  return (
    <div className="v2-page pp" data-testid="publications">
      <PageHeader icon="book" title="Publications" sub="The publication modules of this project. All of them reuse the same data modules."
        actions={write ? <>
          <button type="button" className="btn" onClick={() => file.current?.click()}><Icon name="upload" size={14} />Import PMC</button>
          <input ref={file} type="file" hidden accept=".xml,text/xml,application/xml" data-testid="pub-import-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run('import', () => dmManagerApi.importPublication(id, f), 'Publication imported'); }} />
          <button type="button" className="btn primary" data-testid="pub-new" onClick={() => setCreating({})}><Icon name="plus" size={14} />Create new publication</button>
        </> : null} />
      {error ? <div className="pp-gap"><Callout tone="danger">{error}</Callout></div> : null}
      {may(can, 'publish.build') && list.data.some((p) => !p.main) ? <div className="pp-gap pp-narrow-wide"><WatermarkChoice projectId={id} released={false} value={watermark} onChange={setWatermark} fieldId="pubs-wm" /></div> : null}
      {list.data.length === 0 ? <EmptyState icon="book" title="No publication yet" /> : list.data.map((p) => (
        <section key={p.id} className="card pp-gap" data-testid="pub-card" aria-label={p.title}>
          <div className="card-body dmm-pub">
            <div className="dmm-grow">
              <div className="row wrap"><strong>{p.title || '(untitled)'}</strong>{p.main ? <span className="badge accent">Main publication</span> : <span className="badge">Draft output</span>}</div>
              <div className="mono faint">{codeOf(p)}</div>
              <div className="faint">{p.modules} data module{p.modules === 1 ? '' : 's'} · {p.chapters} chapter{p.chapters === 1 ? '' : 's'} · changed {fmtDate(p.updatedAt)}</div>
            </div>
            <div className="row wrap">
              {p.main ? <Link className="btn sm primary" to={`/projects/${id}/publication`}>Edit and build</Link> : <>
                {write ? <button type="button" className="btn sm" data-testid="pub-edit" onClick={() => setEditing(p.id)}><Icon name="edit" size={14} />Edit</button> : null}
                {may(can, 'publish.build') ? <button type="button" className="btn sm primary" data-testid="pub-build" disabled={!!busy || !p.modules} onClick={() => void run(`build-${p.id}`, () => dmManagerApi.buildPublication(id, p.id, watermark), 'PDF built')}>{busy === `build-${p.id}` ? <Spinner /> : <Icon name="play" size={14} />}Build PDF</button> : null}
                {p.hasPdf ? <a className="btn sm" data-testid="pub-pdf" href={dmManagerApi.pdfUrl(id, p.id)} target="_blank" rel="noreferrer"><Icon name="eye" size={14} />Open PDF</a> : null}
                {p.hasPdf ? <a className="btn sm" href={dmManagerApi.pdfUrl(id, p.id, true)}><Icon name="download" size={14} />PDF</a> : null}
              </>}
              <a className="btn sm" href={dmManagerApi.xmlUrl(id, p.id)} download><Icon name="xml" size={14} />Export</a>
              {write ? <button type="button" className="btn sm" onClick={() => setCreating({ copyOf: p.id })}><Icon name="copy" size={14} />Copy</button> : null}
              {!p.main && may(can, 'config.write') ? <button type="button" className="btn sm" data-testid="pub-main" onClick={() => setConfirm({ what: 'main', p })}>Make main</button> : null}
              {!p.main && write ? <button type="button" className="icon-btn" title="Delete publication" aria-label={`Delete ${p.title}`} onClick={() => setConfirm({ what: 'delete', p })}><Icon name="trash" size={14} /></button> : null}
            </div>
          </div>
        </section>
      ))}
      {creating ? <NewPublication id={id} copyOf={creating.copyOf} all={list.data} onClose={() => setCreating(null)} onCreated={(pid) => { setCreating(null); list.reload(); setEditing(pid); }} /> : null}
      {editing ? <EditPublication id={id} pubId={editing} onClose={() => { setEditing(null); list.reload(); }} /> : null}
      {confirm ? <ConfirmModal title={confirm.what === 'delete' ? `Delete "${confirm.p.title}"?` : `Make "${confirm.p.title}" the main publication?`} danger={confirm.what === 'delete'} confirmLabel={confirm.what === 'delete' ? 'Delete' : 'Make main'}
        body={<p>{confirm.what === 'delete' ? 'The publication module and its PDF are removed. Data modules are not changed.' : 'The Publication page, review and release will work on it from now on. The current main publication is kept in this list.'}</p>}
        onClose={() => setConfirm(null)} onConfirm={() => { const c = confirm; setConfirm(null); void run(c.p.id, () => (c.what === 'delete' ? dmManagerApi.deletePublication(id, c.p.id) : dmManagerApi.makeMain(id, c.p.id)), c.what === 'delete' ? 'Publication deleted' : 'This is the main publication now'); }} /> : null}
    </div>
  );
}

function MetaFields({ m, set }: { m: Partial<PublicationMeta>; set: (k: keyof PublicationMeta, v: string) => void }) {
  const field = (k: keyof PublicationMeta, label: string, max: number) => <Field label={label}><input className="input mono" data-testid={`pub-${k}`} maxLength={max} value={m[k] ?? ''} onChange={(e) => set(k, e.target.value.toUpperCase())} /></Field>;
  return (
    <>
      <Field label="Title"><input className="input" data-testid="pub-title" maxLength={200} value={m.title ?? ''} onChange={(e) => set('title', e.target.value)} /></Field>
      <div className="pp-grid-2">
        {field('modelIdentCode', 'Model code', 14)}{field('pmIssuer', 'Issuing authority (CAGE)', 5)}{field('pmNumber', 'Publication number', 5)}{field('pmVolume', 'Volume', 2)}{field('issueNumber', 'Issue number', 3)}{field('inWork', 'In work', 2)}
        <Field label="Language"><IsoSelect kind="language" value={m.language ?? 'en'} onChange={(v) => set('language', v)} /></Field>
        <Field label="Country"><IsoSelect kind="country" value={m.country ?? 'IN'} onChange={(v) => set('country', v)} /></Field>
      </div>
    </>
  );
}

function NewPublication({ id, copyOf, all, onClose, onCreated }: { id: string; copyOf?: string; all: Publication[]; onClose: () => void; onCreated: (pubId: string) => void }) {
  const base = all.find((p) => p.id === (copyOf ?? 'main')) ?? all[0];
  const next = String(Math.max(0, ...all.map((p) => Number(p.pmNumber) || 0)) + 1).padStart(5, '0');
  const labels = useAsync(() => dmManagerApi.overview(id), [id]);
  const [m, setM] = useState<Partial<PublicationMeta>>(() => ({ title: copyOf ? `${base?.title ?? ''} (copy)` : '', modelIdentCode: base?.modelIdentCode, pmIssuer: base?.pmIssuer, pmNumber: next, pmVolume: base?.pmVolume ?? '00', issueNumber: '001', inWork: '00', language: base?.language ?? 'en', country: base?.country ?? 'IN' }));
  const [labelId, setLabelId] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true); setError('');
    try { const r = await dmManagerApi.createPublication(id, { ...m, ...(copyOf ? { copyOf } : labelId ? { labelId } : {}) }); onCreated(r.id); } catch (e) { setError(errText(e)); setBusy(false); }
  };
  return (
    <Modal title={copyOf ? 'Copy a publication' : 'Create new publication'} onClose={onClose} width={680} sticky buttons={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" data-testid="pub-create" disabled={busy || !m.title?.trim()} onClick={create}>Create</button></>}>
      <div className="v2-stack">
        <MetaFields m={m} set={(k, v) => setM({ ...m, [k]: v })} />
        {copyOf ? null : <Field label="Start with" hint="A label brings in every data module that carries it."><select className="select" data-testid="pub-label" value={labelId} onChange={(e) => setLabelId(e.target.value)}><option value="">An empty publication</option>{(labels.data?.labels ?? []).map((l) => <option key={l.id} value={l.id}>Modules labelled {l.name} ({l.count})</option>)}</select></Field>}
        {error ? <Callout tone="danger">{error}</Callout> : null}
      </div>
    </Modal>
  );
}

function EditPublication({ id, pubId, onClose }: { id: string; pubId: string; onClose: () => void }) {
  const data = useAsync(async () => { const [pub, overview] = await Promise.all([dmManagerApi.publication(id, pubId), dmManagerApi.overview(id)]); return { pub, overview }; }, [id, pubId]);
  return data.data ? <Editor id={id} pub={data.data.pub} overview={data.data.overview} onClose={onClose} />
    : <Modal title="Publication" onClose={onClose}>{data.error ? <Callout tone="danger">{data.error}</Callout> : <Loading />}</Modal>;
}

function Editor({ id, pub, overview, onClose }: { id: string; pub: PublicationDetail; overview: Overview; onClose: () => void }) {
  const toast = useUi((s) => s.toast);
  const [meta, setMeta] = useState<PublicationMeta>(pub.meta);
  const [entries, setEntries] = useState<PmNode[]>(() => structuredClone(pub.entries));
  const [hash, setHash] = useState(pub.hash);
  const [dirty, setDirty] = useState(false); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<number[] | null>(null); const [leaving, setLeaving] = useState(false);
  const [referring, setReferring] = useState<number[] | null>(null);
  const refs = useAsync(() => dmManagerApi.publicationRefs(id, pub.id), [id, pub.id, hash]);
  const nameOf = (n: PmNode): { title: string; sub: string } => {
    if (n.type === 'pmRef') { const r = referenceName(n as Record<string, unknown>, refs.data ?? undefined); return { title: r.title, sub: `${r.code} · ${r.sub}` }; }
    const d = overview.dms.find((x) => same(n.dmCode, x.code) || (n.href && n.href.endsWith(x.file)));
    return d ? { title: `${d.techName}${d.infoName ? ` – ${d.infoName}` : ''}`, sub: d.dmc } : { title: n.title || n.href || 'Reference outside this project', sub: n.type };
  };
  /** Change the list that holds the entry at `path` (indices from the root). */
  const edit = (path: number[], fn: (list: PmNode[], i: number) => void) => {
    const next = structuredClone(entries); let list = next;
    for (const i of path.slice(0, -1)) list = (list[i].children ??= []);
    fn(list, path[path.length - 1]); setEntries(next); setDirty(true);
  };
  const move = (path: number[], by: number) => edit(path, (l, i) => { const j = i + by; if (j >= 0 && j < l.length) [l[i], l[j]] = [l[j], l[i]]; });
  const add = (dms: ManagedDm[]) => {
    const next = structuredClone(entries); let list = next;
    for (const i of adding ?? []) list = (list[i].children ??= []);
    list.push(...dms.map((d): PmNode => ({ type: 'dm', title: d.techName || d.dmc, dmCode: d.code, techName: d.techName, infoName: d.infoName })));
    setEntries(next); setDirty(true); setAdding(null);
  };
  const filesIn = (list: PmNode[], out = new Set<string>()): Set<string> => {
    for (const n of list) {
      if (n.type === 'folder') { filesIn(n.children ?? [], out); continue; }
      const d = overview.dms.find((x) => same(n.dmCode, x.code) || (n.href && n.href.endsWith(x.file)));
      if (d) out.add(d.file);
    }
    return out;
  };
  const unassigned = overview.dms.length - filesIn(entries).size;
  const save = async () => {
    setBusy(true); setError('');
    try { const r = await dmManagerApi.savePublication(id, pub.id, { baseHash: hash, meta, entries }); setHash(r.hash); setDirty(false); toast('Publication saved', 'success'); }
    catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const render = (list: PmNode[], at: number[]) => (
    <ul className="dmm-pm">
      {list.map((n, i) => {
        const path = [...at, i]; const folder = n.type === 'folder'; const t = folder ? null : nameOf(n);
        return (
          <li key={path.join('.')} data-testid={folder ? 'pm-chapter' : 'pm-module'}>
            <div className="row">
              <Icon name={folder ? 'folder' : 'file'} size={14} />
              {folder ? <input className="input dmm-grow" aria-label="Chapter title" value={n.title ?? ''} onChange={(e) => edit(path, (l, k) => { l[k] = { ...l[k], title: e.target.value }; })} />
                : <span className="dmm-grow dmm-dm"><span>{t!.title}</span><span className="mono faint">{t!.sub}</span></span>}
              {folder ? <button type="button" className="btn sm" data-testid="pm-add-modules" onClick={() => setAdding(path)}>Add modules</button> : null}
              {folder ? <button type="button" className="icon-btn" title="Reference a publication in this chapter" aria-label="Reference a publication in this chapter" onClick={() => setReferring(path)}><Icon name="link" size={14} /></button> : null}
              <button type="button" className="icon-btn" title="Move up" aria-label="Move up" disabled={i === 0} onClick={() => move(path, -1)}><Icon name="up" size={14} /></button>
              <button type="button" className="icon-btn" title="Move down" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(path, 1)}><Icon name="down" size={14} /></button>
              <button type="button" className="icon-btn" title="Remove from this publication" aria-label="Remove from this publication" onClick={() => edit(path, (l, k) => { l.splice(k, 1); })}><Icon name="trash" size={14} /></button>
            </div>
            {folder ? render(n.children ?? [], path) : null}
          </li>
        );
      })}
    </ul>
  );
  return (
    <Modal title={`Edit ${pub.meta.title}`} onClose={() => (dirty ? setLeaving(true) : onClose())} width={860} sticky buttons={<>
      <button type="button" className="btn" onClick={() => (dirty ? setLeaving(true) : onClose())}>Close</button>
      <button type="button" className="btn primary" data-testid="pm-save" disabled={!dirty || busy} onClick={save}>{dirty ? 'Save publication' : 'Saved'}</button>
    </>}>
      <div className="v2-stack" data-testid="pm-editor">
        <details><summary>Publication metadata</summary><div className="v2-stack dmm-meta"><MetaFields m={meta} set={(k, v) => { setMeta({ ...meta, [k]: v }); setDirty(true); }} /></div></details>
        <div className="row wrap">
          <h3 className="dmm-grow">Structure</h3>
          <span className={`badge${unassigned ? ' warning' : ' success'}`} data-testid="pm-unassigned">{unassigned} unassigned</span>
          <button type="button" className="btn sm" data-testid="pm-add-chapter" onClick={() => { setEntries([...entries, { type: 'folder', title: 'New chapter', children: [] }]); setDirty(true); }}><Icon name="folderPlus" size={14} />Add chapter</button>
          <button type="button" className="btn sm" onClick={() => setAdding([])}><Icon name="plus" size={14} />Add modules</button>
          <button type="button" className="btn sm" data-testid="pm-add-ref" onClick={() => setReferring([])}><Icon name="link" size={14} />Reference a publication</button>
        </div>
        {entries.length ? render(entries, []) : <p className="faint">Empty. Add a chapter or data modules.</p>}
        {error ? <Callout tone="danger">{error}</Callout> : null}
      </div>
      {referring ? <ReferencePublication projectId={id} publication={pub.id} onClose={() => setReferring(null)} onAdd={(c) => {
        const next = structuredClone(entries); let list = next;
        for (const i of referring) list = (list[i].children ??= []);
        list.push(referenceEntry(c) as PmNode); setEntries(next); setDirty(true); setReferring(null);
      }} /> : null}
      {adding ? <AddModules overview={overview} inPublication={filesIn(entries)} onClose={() => setAdding(null)} onAdd={add} /> : null}
      {leaving ? <ConfirmModal title="Close without saving?" danger confirmLabel="Close" body={<p>Your changes to this publication are lost.</p>} onClose={() => setLeaving(false)} onConfirm={onClose} /> : null}
    </Modal>
  );
}

function AddModules({ overview, inPublication, onClose, onAdd }: { overview: Overview; inPublication: ReadonlySet<string>; onClose: () => void; onAdd: (dms: ManagedDm[]) => void }) {
  const [label, setLabel] = useState(''); const [find, setFind] = useState(''); const [picked, setPicked] = useState<Set<string>>(new Set());
  const q = find.trim().toLowerCase();
  const shown = overview.dms.filter((d) => (!label || d.labels.includes(label)) && (!q || `${d.dmc} ${d.techName} ${d.infoName}`.toLowerCase().includes(q)));
  // unassigned first; a module already in this publication can still be placed a second time, but "Select all" leaves it out
  const ordered = [...shown].sort((a, b) => Number(inPublication.has(a.file)) - Number(inPublication.has(b.file)));
  return (
    <Modal title="Add data modules" onClose={onClose} width={680} buttons={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" data-testid="pm-add-confirm" disabled={!picked.size} onClick={() => onAdd(overview.dms.filter((d) => picked.has(d.file)))}>Add {picked.size || ''}</button></>}>
      <div className="v2-stack">
        <div className="row wrap">
          <input className="input search dmm-find" type="search" placeholder="Search code or title" aria-label="Search data modules" value={find} onChange={(e) => setFind(e.target.value)} />
          <select className="select dmm-auto" aria-label="Filter by label" value={label} onChange={(e) => setLabel(e.target.value)}><option value="">All labels</option>{overview.labels.map((l) => <option key={l.id} value={l.id}>Labelled {l.name}</option>)}</select>
          <button type="button" className="btn sm" data-testid="pm-pick-all" onClick={() => setPicked(new Set(shown.filter((d) => !inPublication.has(d.file)).map((d) => d.file)))}>Select all unassigned shown</button>
        </div>
        <div className="dmm-rows">
          {ordered.length ? null : <p className="faint">No data module matches.</p>}
          {ordered.map((d) => <label key={d.file} className="check"><input type="checkbox" checked={picked.has(d.file)} onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(d.file)) n.delete(d.file); else n.add(d.file); return n; })} /><span className="dmm-dm dmm-grow"><span>{d.techName} – {d.infoName}</span><span className="mono faint">{d.dmc}</span></span><LabelTags ids={d.labels} labels={overview.labels} />{inPublication.has(d.file) ? <span className="badge success">In this publication</span> : <span className="badge warning">Unassigned</span>}</label>)}
        </div>
      </div>
    </Modal>
  );
}
