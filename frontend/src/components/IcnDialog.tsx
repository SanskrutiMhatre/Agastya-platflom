// A new information control number (ICN, S1000D Chap 4.4) and its picture. The number is generated from its parts in either coding
// (model identification code based, or CAGE code based), the model-based SNS part chosen down the hierarchy of an SNS structure; or the
// author writes it. It is shown, checked against the S1000D form and against the project's graphics before anything is saved.

import { useEffect, useMemo, useState } from 'react';
import { dmManagerApi, type IcnParts, type ManagedDm, type Overview } from '../api/dmManager';
import { referenceApi } from '../api';
import { s1000dApi } from '../api/s1000d';
import { useUi } from '../store/ui';
import { Callout, Field, Loading, Modal, Spinner, errText, useAsync } from './ui';
import '../styles/pages/dm-manager.css';

type Parts = IcnParts & { method: 'mic' | 'cage' };

/** The parts of an ICN with their S1000D names, as the preview shows them. */
const segments = (p: Parts, uid: string): Array<[string, string]> => (p.method === 'cage'
  ? [['Originator (CAGE code)', p.originator], ['Unique identifier', uid], ['Issue number', p.issue], ['Security classification', p.security]]
  : [['Model identification code', p.mic], ['System difference code', p.sdc], ['SNS', `${p.system}${p.subSystem}${p.subSubSystem}${p.assy}`], ['Responsible partner company code', p.rpc],
    ['Originator (CAGE code)', p.originator], ['Unique identifier', uid], ['ICN variant code', p.variant], ['Issue number', p.issue], ['Security classification', p.security]]);

const codesOf = (code: Record<string, string>) => ({ mic: code.modelIdentCode, sdc: code.systemDiffCode, system: code.systemCode, subSystem: code.subSystemCode, subSubSystem: code.subSubSystemCode, assy: code.assyCode });

export function IcnDialog({ projectId, dm, snsPath, setId, initialFile, onClose, onCreated }: {
  projectId: string; /** start from this module's code */ dm?: ManagedDm | null; /** or from this place in a structure */ snsPath?: string; setId?: string;
  /** a picture already chosen where the dialog was opened */ initialFile?: File | null;
  onClose: () => void; onCreated?: (name: string) => void;
}) {
  const toast = useUi((s) => s.toast);
  const base = useAsync(async () => {
    const [bundle, reference, overview] = await Promise.all([s1000dApi.project(projectId), referenceApi.get(), dmManagerApi.overview(projectId)]);
    return { bundle, reference, overview: overview as Overview };
  }, [projectId]);
  const [p, setP] = useState<Parts | null>(null);
  const [structure, setStructure] = useState(setId ?? dm?.snsSet ?? '');
  const [source, setSource] = useState(dm?.file ?? '');
  const [file, setFile] = useState<File | null>(initialFile ?? null);
  const [view, setView] = useState('');
  const [made, setMade] = useState<{ icn: string; sequence: string } | null>(null);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'auto' | 'manual'>('auto'); const [own, setOwn] = useState('');
  const [verdict, setVerdict] = useState<{ icn: string; problem: string | null; usedBy: string | null; reserved?: boolean } | null>(null);

  const sets = useMemo(() => base.data?.overview.snsSets.filter((s) => s.nodes.length) ?? [], [base.data]);
  useEffect(() => {
    if (!base.data || p) return;
    const c = base.data.bundle.config; const code = dm?.code ?? {};
    const set = sets.find((s) => s.id === structure) ?? sets[0];
    if (set && set.id !== structure) setStructure(set.id);
    const [sys = '', sub = '', assy = ''] = (snsPath ?? '').split('/');
    const first = set?.nodes.find((n) => n.level === 1)?.code ?? '';
    setP({
      method: 'mic',
      mic: code.modelIdentCode || c.mic || base.data.overview.dms[0]?.code.modelIdentCode || '', sdc: code.systemDiffCode ?? 'A', system: code.systemCode ?? (sys || first),
      subSystem: code.subSystemCode ?? (sub[0] || '0'), subSubSystem: code.subSubSystemCode ?? (sub[1] || '0'), assy: code.assyCode ?? (assy || '00'),
      rpc: 'A', originator: c.originator.code || c.responsiblePartner.code || '', variant: 'A', issue: '001', security: c.security || '01',
    });
  }, [base.data, p, dm, snsPath, structure, sets]);

  // the generated number follows the parts
  useEffect(() => {
    if (!p || mode !== 'auto') return undefined;
    let live = true; setMade(null);
    const t = setTimeout(() => { dmManagerApi.nextIcn(projectId, p).then((r) => { if (live) { setMade(r as { icn: string; sequence: string }); setError(''); } }).catch((e) => { if (live) setError(errText(e)); }); }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [projectId, p, mode]);
  // a written number is checked as it is written
  useEffect(() => {
    if (mode !== 'manual' || !own.trim()) { setVerdict(null); return undefined; }
    let live = true; setVerdict(null);
    const t = setTimeout(() => { dmManagerApi.checkIcn(projectId, own.trim()).then((v) => { if (live) setVerdict(v); }).catch((e) => { if (live) setError(errText(e)); }); }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [projectId, own, mode]);
  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) { setView(''); return undefined; }
    const url = URL.createObjectURL(file); setView(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const nodes = useMemo(() => sets.find((s) => s.id === structure)?.nodes ?? [], [sets, structure]);
  const set = (k: Exclude<keyof Parts, 'method'>, v: string) => setP((x) => (x ? { ...x, [k]: v.toUpperCase() } : x));
  const pick = (label: string, testid: string, value: string, options: Array<[string, string]>, onPick: (v: string) => void, max: number) => (
    <Field label={label}>
      {options.length ? (
        <select className="select mono" data-testid={testid} value={value} onChange={(e) => onPick(e.target.value)}>
          {options.some(([v]) => v === value) ? null : <option value={value}>{value}</option>}
          {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ) : <input className="input mono" data-testid={testid} maxLength={max} value={value} onChange={(e) => onPick(e.target.value.toUpperCase())} />}
    </Field>
  );
  const option = (n: { code: string; title: string }): [string, string] => [n.code, `${n.code} – ${n.title || '(no title)'}`];
  const text = (k: Exclude<keyof Parts, 'method'>, label: string, max: number, testid?: string) => <Field label={label}><input className="input mono" data-testid={testid} maxLength={max} value={p![k]} onChange={(e) => set(k, e.target.value)} /></Field>;

  const icn = mode === 'auto' ? made?.icn ?? '' : own.trim();
  const ready = !!file && !!icn && (mode === 'auto' || (!!verdict && verdict.icn === icn.toUpperCase() && !verdict.problem && !verdict.usedBy));
  const create = async () => {
    if (!p || !file || !ready) return;
    setBusy(true); setError('');
    try {
      const out = await dmManagerApi.createIcn(projectId, mode === 'auto' ? p : own.trim(), file, false, title);
      toast(`Created ${out.icn}`, 'success'); onCreated?.(out.name); onClose();
    } catch (e) { setError(errText(e)); setBusy(false); }
  };
  const orgs = base.data?.reference.originators ?? [];
  const security = base.data?.reference.security.length ? base.data.reference.security : [{ code: '01', name: 'Unclassified' }];
  const issue = base.data?.bundle.issueLabel;
  return (
    <Modal title="Create an ICN" onClose={onClose} width={760} sticky buttons={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn primary" data-testid="icn-create" disabled={!ready || busy} aria-busy={busy || undefined} onClick={() => void create()}>{busy ? <Spinner /> : null}Create ICN</button>
    </>}>
      {!p || !base.data ? (base.error ? <Callout tone="danger">{base.error}</Callout> : <Loading />) : (
        <div className="v2-stack" data-testid="icn-dialog">
          <div role="radiogroup" aria-label="ICN number" className="v2-row">
            <label className="check"><input type="radio" name="icn-mode" data-testid="icn-mode-auto" checked={mode === 'auto'} onChange={() => { setMode('auto'); setError(''); }} />Generate the ICN automatically</label>
            <label className="check"><input type="radio" name="icn-mode" data-testid="icn-mode-manual" checked={mode === 'manual'} onChange={() => { setMode('manual'); setError(''); }} />Write the ICN myself</label>
          </div>
          {mode === 'manual' ? (
            <Field label="Information control number (ICN)" hint="It is checked against the S1000D form and against the project’s graphics."><input className="input mono" data-testid="icn-own" placeholder="ICN-…" value={own} onChange={(e) => { setOwn(e.target.value.toUpperCase()); setError(''); }} /></Field>
          ) : <>
            <div className="pp-grid-2">
              <Field label={`ICN coding${issue ? ` (S1000D Issue ${issue})` : ''}`}>
                <select className="select" data-testid="icn-method" value={p.method} onChange={(e) => setP({ ...p, method: e.target.value as Parts['method'] })}>
                  <option value="mic">Model identification code based</option>
                  <option value="cage">CAGE code based</option>
                </select>
              </Field>
              {p.method === 'mic' && base.data.overview.dms.length ? (
                <Field label="Take the codes from a data module">
                  <select className="select" data-testid="icn-source" value={source} onChange={(e) => {
                    setSource(e.target.value);
                    const d = base.data!.overview.dms.find((x) => x.file === e.target.value);
                    if (d) { setP({ ...p, ...codesOf(d.code) }); if (d.snsSet && sets.some((s) => s.id === d.snsSet)) setStructure(d.snsSet); }
                  }}>
                    <option value="">(choose the codes below)</option>
                    {base.data.overview.dms.map((d) => <option key={d.file} value={d.file}>{d.dmc} – {d.techName}</option>)}
                  </select>
                </Field>
              ) : <span />}
            </div>
            {p.method === 'mic' ? (
              <fieldset className="dmm-group">
                <legend>Model identification code and standard numbering system (SNS)</legend>
                <div className="pp-grid-2">
                  {text('mic', 'Model identification code', 14, 'icn-mic')}
                  {text('sdc', 'System difference code', 4)}
                  <Field label="SNS structure">
                    <select className="select" data-testid="icn-structure" value={structure} onChange={(e) => { setStructure(e.target.value); setSource(''); const n = sets.find((s) => s.id === e.target.value)?.nodes.find((x) => x.level === 1); if (n) setP({ ...p, system: n.code, subSystem: '0', subSubSystem: '0', assy: '00' }); }}>
                      {sets.length ? null : <option value="">(no SNS: type the codes)</option>}
                      {sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </Field>
                  {pick('System code', 'icn-system', p.system, nodes.filter((n) => n.level === 1).map(option), (v) => setP({ ...p, system: v, subSystem: '0', subSubSystem: '0', assy: '00' }), 3)}
                  {pick('Sub-system and sub-sub-system code', 'icn-subsystem', `${p.subSystem}${p.subSubSystem}`, nodes.filter((n) => n.level === 2 && n.path.startsWith(`${p.system}/`)).map(option), (v) => setP({ ...p, subSystem: v.slice(0, 1), subSubSystem: v.slice(1, 2), assy: '00' }), 2)}
                  {pick('Assembly code', 'icn-assembly', p.assy, nodes.filter((n) => n.level === 3 && n.path.startsWith(`${p.system}/${p.subSystem}${p.subSubSystem}/`)).map(option), (v) => set('assy', v), 4)}
                </div>
              </fieldset>
            ) : null}
            <fieldset className="dmm-group">
              <legend>Originator and identification</legend>
              <div className="pp-grid-2">
                {p.method === 'mic' ? text('rpc', 'Responsible partner company code (1 character)', 1) : null}
                {pick('Originator (CAGE code)', 'icn-originator', p.originator, orgs.map((o): [string, string] => [o.cage, `${o.cage} – ${o.name}`]), (v) => set('originator', v), 5)}
                <Field label="Unique identifier" hint="The next one this originator has not used."><input className="input mono" data-testid="icn-uid" readOnly value={made?.sequence ?? ''} placeholder="generated" /></Field>
                {p.method === 'mic' ? text('variant', 'ICN variant code', 1) : null}
                {text('issue', 'Issue number', 3)}
                <Field label="Security classification">
                  <select className="select" value={p.security} onChange={(e) => set('security', e.target.value)}>
                    {security.map((s) => <option key={s.code} value={s.code}>{s.code} – {s.name}</option>)}
                  </select>
                </Field>
              </div>
            </fieldset>
          </>}
          <Field label="Picture"><input type="file" data-testid="icn-file" accept=".png,.jpg,.jpeg,.gif,.svg,.bmp,.webp" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(''); }} />{file ? <span className="faint">{file.name}</span> : null}</Field>
          <Field label="Title of this ICN" hint="What the picture shows. Optional: it can be added later from the graphic."><input className="input" data-testid="icn-title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <div className="dmm-icn-result">
            <Callout tone={mode === 'manual' && verdict && (verdict.problem || verdict.usedBy) ? 'danger' : icn && (mode === 'auto' || verdict) ? 'success' : 'info'} title="ICN to be saved">
              <div className="mono dmm-icn-number" data-testid="icn-preview">{icn || '—'}</div>
              {mode === 'auto' && made ? <dl className="dmm-segments">{segments(p, made.sequence).map(([name, value]) => <div key={name}><dt>{name}</dt><dd className="mono">{value}</dd></div>)}</dl> : null}
              <div data-testid="icn-verdict">{mode === 'auto' ? (made ? 'Valid, and not used in this project.' : error ? '' : 'Generating…')
                : !own.trim() ? 'Write the ICN.' : !verdict ? 'Checking…' : verdict.reserved && !verdict.problem && !verdict.usedBy ? `${verdict.icn} is reserved: the picture is added under it.` : verdict.usedBy ? `${verdict.icn} is already used by a graphic of this project (${verdict.usedBy}).` : verdict.problem ?? 'Valid, and not used in this project.'}</div>
            </Callout>
            {view ? <img className="dmm-icn-view" src={view} alt="The chosen picture" /> : null}
          </div>
          {error ? <Callout tone="danger">{error}</Callout> : null}
        </div>
      )}
    </Modal>
  );
}
