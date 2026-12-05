// The dialogs of SNS Management: a new structure, an import (checked before anything is written), one entry, and all entries of an
// additional structure. The project's own SNS is changed through its routes (/sns); additional structures through /sns-sets.

import { useEffect, useRef, useState } from 'react';
import { dmManagerApi, type SnsLite, type SnsSet } from '../../../api/dmManager';
import { s1000dApi, type ImportReport } from '../../../api/s1000d';
import { Icon } from '../../../components/Icon';
import { Callout, Field, Modal, Spinner, errText, useAsync } from '../../../components/ui';
import { csvRow } from '../../../lib/csv';
import { saveTextAs } from '../../../lib/saveTextAs';
import { useUi } from '../../../store/ui';

const MAIN = 'project';
const CSV_HINT = 'CSV, one entry per line: system,subsystem,assembly,title';
const CSV_SAMPLE = 'system,subsystem,assembly,title\n72,,,Engine\n72,10,,Block';

export async function exportStructure(set: SnsSet): Promise<void> {
  const rows = set.nodes.map((n) => { const [s = '', u = '', a = ''] = n.path.split('/'); return csvRow([s, u, a, n.title]); });
  await saveTextAs(`system,subsystem,assembly,title\r\n${rows.join('\r\n')}\r\n`, `sns-${set.name.replace(/[^\w-]+/g, '-').toLowerCase()}.csv`);
}

const summary = (nodes: SnsLite[]) => {
  const at = (l: number) => nodes.filter((n) => n.level === l).length;
  return `${nodes.length} entries: ${at(1)} system(s), ${at(2)} subsystem(s), ${at(3)} assembly(ies)`;
};

export function NewStructureDialog({ projectId, sets, fromPreset, onClose, onCreated }: { projectId: string; sets: SnsSet[]; /** start on the first maintained S1000D SNS */ fromPreset?: boolean; onClose: () => void; onCreated: (setId: string) => void }) {
  const toast = useUi((s) => s.toast);
  const presets = useAsync(() => s1000dApi.presets(), []);
  const [name, setName] = useState(''); const [from, setFrom] = useState(''); const [csv, setCsv] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => {
    const first = presets.data?.[0];
    if (fromPreset && first && !from) { setFrom(`preset:${first.id}`); setName((n) => n || first.name.slice(0, 80)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromPreset, presets.data]);
  const preset = from.startsWith('preset:') ? presets.data?.find((p) => p.id === from.slice(7)) : undefined;
  const create = async () => {
    setBusy(true); setError('');
    try {
      const source = from.startsWith('preset:') ? { presetId: from.slice(7) } : from.startsWith('copy:') ? { copyOf: from.slice(5) } : { text: csv, format: 'csv' as const };
      const made = await dmManagerApi.createSet(projectId, { name, ...source });
      toast(`Structure “${made.set.name}” created with ${made.set.nodes.length} entries`, 'success');
      onCreated(made.set.id);
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  return (
    <Modal title="New SNS structure" onClose={onClose} width={640} sticky={!!name.trim() || !!csv.trim()} buttons={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn primary" data-testid="sns-set-create" disabled={busy || !name.trim()} aria-busy={busy || undefined} onClick={() => void create()}>{busy ? <Spinner /> : null}Create structure</button>
    </>}>
      <div className="v2-stack" data-testid="sns-sets-dialog">
        <div className="pp-grid-2">
          <Field label="Name"><input className="input" data-testid="sns-set-name" maxLength={80} autoFocus value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Start from"><select className="select" data-testid="sns-set-from" value={from} onChange={(e) => setFrom(e.target.value)}>
            <option value="">Empty, or the CSV below</option>
            <optgroup label="A copy of">{sets.map((s) => <option key={s.id} value={`copy:${s.id}`}>{s.name}</option>)}</optgroup>
            {presets.data?.length ? <optgroup label="A maintained SNS (preset)">{presets.data.map((p) => <option key={p.id} value={`preset:${p.id}`}>{p.name} ({p.systems} systems)</option>)}</optgroup> : null}
          </select></Field>
        </div>
        {preset ? <p className="pp-note"><b>Source:</b> {preset.source}{preset.limitation ? <><br /><b>Limitation:</b> {preset.limitation}</> : null}</p> : null}
        {from ? null : <Field label="Entries (optional)" hint={CSV_HINT}><textarea className="input mono dmm-text" data-testid="sns-set-csv" rows={5} value={csv} placeholder={CSV_SAMPLE} onChange={(e) => setCsv(e.target.value)} /></Field>}
        {error ? <Callout tone="danger">{error}</Callout> : null}
      </div>
    </Modal>
  );
}

export function ImportDialog({ projectId, sets, selected, onClose, onDone }: { projectId: string; sets: SnsSet[]; selected: string; onClose: () => void; onDone: (setId: string) => void }) {
  const toast = useUi((s) => s.toast);
  const [target, setTarget] = useState('');        // '' = a new structure
  const [name, setName] = useState('');
  const [text, setText] = useState(''); const [format, setFormat] = useState<'csv' | 'json'>('csv');
  const [checked, setChecked] = useState<{ line: string; report?: ImportReport; ok: boolean } | null>(null);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const reset = () => { setChecked(null); setError(''); };
  const run = async (dryRun: boolean) => {
    setBusy(true); setError('');
    try {
      if (target === MAIN) {
        const report = await s1000dApi.importSns(projectId, format, text, dryRun);
        if (dryRun) setChecked({ line: `${report.added} to add · ${report.unchanged} unchanged · ${report.conflicts.length} with a different title (kept) · ${report.errors.length} error(s)`, report, ok: !report.errors.length && report.added > 0 });
        else { toast(`${report.added} entries added`, 'success'); onDone(MAIN); return; }
      } else {
        const out = target ? await dmManagerApi.updateSet(projectId, target, { text, format, dryRun }) : await dmManagerApi.createSet(projectId, { name, text, format, dryRun });
        if (dryRun) setChecked({ line: target ? `After the import: ${summary(out.set.nodes)} (${out.set.nodes.length - (sets.find((s) => s.id === target)?.nodes.length ?? 0)} new)` : summary(out.set.nodes), ok: out.set.nodes.length > 0 });
        else { toast(`Imported into “${out.set.name}”`, 'success'); onDone(out.set.id); return; }
      }
    } catch (e) { setChecked(null); setError(errText(e)); }
    setBusy(false);
  };
  const ready = !!text.trim() && (!!target || !!name.trim());
  return (
    <Modal title="Import an SNS structure" onClose={onClose} width={680} sticky={!!text.trim()} buttons={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn" data-testid="sns-import-check" disabled={!ready || busy} onClick={() => void run(true)}>Check</button>
      <button type="button" className="btn primary" data-testid="sns-import-go" disabled={!checked?.ok || busy} onClick={() => void run(false)}>{busy ? <Spinner /> : null}Import</button>
    </>}>
      <div className="v2-stack" data-testid="sns-import-dialog">
        <div className="pp-grid-2">
          <Field label="Import into"><select className="select" data-testid="sns-import-target" value={target} onChange={(e) => { setTarget(e.target.value); reset(); }}>
            <option value="">A new structure</option>
            {sets.map((s) => <option key={s.id} value={s.id}>{s.name}{s.id === selected ? ' (selected)' : ''}</option>)}
          </select></Field>
          {target ? <p className="pp-note">New entries are added; the entries already there stay.</p>
            : <Field label="Name of the new structure"><input className="input" data-testid="sns-import-name" maxLength={80} value={name} onChange={(e) => { setName(e.target.value); reset(); }} /></Field>}
        </div>
        <div className="row wrap">
          <button type="button" className="btn" onClick={() => file.current?.click()}><Icon name="upload" size={14} />Choose a CSV or JSON file…</button>
          <input ref={file} type="file" hidden accept=".csv,.json,text/csv,application/json" data-testid="sns-import-file" onChange={(e) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            void f.text().then((t) => { setText(t); setFormat(/\.json$/i.test(f.name) ? 'json' : 'csv'); reset(); if (!name) setName(f.name.replace(/\.[^.]+$/, '').slice(0, 80)); }, (x) => setError(errText(x)));
          }} />
          <select className="select dmm-auto" aria-label="Format" value={format} onChange={(e) => { setFormat(e.target.value as 'csv' | 'json'); reset(); }}><option value="csv">CSV</option><option value="json">JSON</option></select>
        </div>
        <Field label="Entries" hint={format === 'csv' ? CSV_HINT : 'JSON as exported from a project SNS: {"tree":[{"code","title","children"}]}'}>
          <textarea className="input mono dmm-text" data-testid="sns-import-text" rows={8} value={text} placeholder={format === 'csv' ? CSV_SAMPLE : ''} onChange={(e) => { setText(e.target.value); reset(); }} />
        </Field>
        {checked ? <Callout tone={checked.ok ? 'success' : 'warning'} title={checked.ok ? 'Checked: ready to import' : 'Nothing can be imported'} testId="sns-import-result">
          <div>{checked.line}</div>
          {checked.report?.errors.length ? <ul className="dmm-problems">{checked.report.errors.slice(0, 12).map((x, i) => <li key={i}>{String(x.line)}: {x.message}</li>)}</ul> : null}
        </Callout> : null}
        {error ? <Callout tone="danger">{error}</Callout> : null}
      </div>
    </Modal>
  );
}

export interface EntryTarget { parent: string; node?: SnsLite }
const LEVEL = ['system', 'subsystem', 'assembly'];
const CODE_HINT = ['2 or 3 letters or digits', '2 letters or digits (subsystem and sub-subsystem, for example 10)', '2 or 4 letters or digits'];

/** Add an entry below `target.parent`, or change `target.node` (its title, or its code with everything below it). */
export function EntryDialog({ projectId, set, target, onClose, onSaved }: { projectId: string; set: SnsSet; target: EntryTarget; onClose: () => void; onSaved: (path?: string) => void }) {
  const toast = useUi((s) => s.toast);
  const { node, parent } = target;
  const level = node ? node.level : parent ? parent.split('/').length + 1 : 1;
  const [code, setCode] = useState(node?.code ?? ''); const [title, setTitle] = useState(node?.title ?? '');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const c = code.trim().toUpperCase();
  const path = parent ? `${parent}/${c}` : c;
  const save = async () => {
    if (!c || busy) return;
    if (c.includes('/')) { setError(CODE_HINT[level - 1]); return; }
    if (set.nodes.some((n) => n.path === path && n.path !== node?.path)) { setError(`${path} is already in this structure.`); return; }
    setBusy(true); setError('');
    try {
      if (set.id === MAIN) {
        if (node) await s1000dApi.editSns(projectId, node.path, { title, ...(c !== node.code ? { code: c } : {}) });
        else await s1000dApi.addSns(projectId, path, title);
      } else {
        const moved = (p: string) => (p === node!.path ? path : p.startsWith(`${node!.path}/`) ? path + p.slice(node!.path.length) : p);
        const nodes = node ? set.nodes.map((n) => ({ path: moved(n.path), title: n.path === node.path ? title : n.title })) : [...set.nodes.map((n) => ({ path: n.path, title: n.title })), { path, title }];
        await dmManagerApi.updateSet(projectId, set.id, { nodes });
      }
      toast(node ? 'Entry saved' : `${LEVEL[level - 1][0].toUpperCase()}${LEVEL[level - 1].slice(1)} added`, 'success');
      onSaved(path);
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  return (
    <Modal title={node ? `Edit ${node.path}` : `Add ${LEVEL[level - 1]}${parent ? ` under ${parent}` : ''}`} onClose={onClose} width={460} buttons={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn primary" data-testid="sns-save" disabled={!c || busy} onClick={() => void save()}>{node ? 'Save' : 'Add'}</button>
    </>}>
      <form className="v2-stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label={`${LEVEL[level - 1][0].toUpperCase()}${LEVEL[level - 1].slice(1)} code`} hint={node ? `${CODE_HINT[level - 1]}. Not changeable while data modules use it.` : CODE_HINT[level - 1]}><input className="input mono" data-testid="sns-code" autoFocus maxLength={4} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <Field label="Title"><input className="input" data-testid="sns-title" maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        {error ? <Callout tone="danger">{error}</Callout> : null}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export function EditEntries({ projectId, set, onClose, onSaved }: { projectId: string; set: SnsSet; onClose: () => void; onSaved: () => void }) {
  const toast = useUi((s) => s.toast);
  const [name, setName] = useState(set.name);
  const [nodes, setNodes] = useState<Array<Pick<SnsLite, 'path' | 'title'>>>(set.nodes.map(({ path, title }) => ({ path, title })));
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const change = (i: number, k: 'path' | 'title', v: string) => setNodes(nodes.map((n, j) => (j === i ? { ...n, [k]: v } : n)));
  const save = async () => {
    setBusy(true); setError('');
    try { await dmManagerApi.updateSet(projectId, set.id, { name, nodes: nodes.filter((n) => n.path.trim()) }); toast('Structure saved', 'success'); onSaved(); } catch (e) { setError(errText(e)); setBusy(false); }
  };
  return (
    <Modal title={`Edit ${set.name}`} onClose={onClose} width={720} sticky buttons={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" data-testid="sns-set-save" disabled={busy || !name.trim()} onClick={() => void save()}>Save structure</button></>}>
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
