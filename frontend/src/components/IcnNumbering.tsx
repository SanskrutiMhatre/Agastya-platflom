// Numbering without writing numbers (owner's request of 2026-12-04): the parts of an ICN taken from the project's configuration and a place in an
// SNS structure; a quantity of numbers set aside for pictures to come; the pictures of an upload numbered in one step; and the list of the
// numbers still waiting for their picture.

import { useEffect, useMemo, useRef, useState } from 'react';
import { dmManagerApi, type IcnParts, type Overview, type ReservedIcn } from '../api/dmManager';
import { referenceApi } from '../api';
import { s1000dApi } from '../api/s1000d';
import { csvRow } from '../lib/csv';
import { saveTextAs } from '../lib/saveTextAs';
import { useUi } from '../store/ui';
import { Callout, EmptyState, Field, Loading, Modal, Spinner, ago, errText, useAsync } from './ui';
import { Icon } from './Icon';
import '../styles/pages/dm-manager.css';

type Parts = IcnParts & { method: 'mic' | 'cage' };
export interface SnsPlace { setId?: string; path?: string }

/** The parts of a new ICN, started from the project's configuration and a place in a structure; `fields` are the controls that change them. */
function useIcnParts(projectId: string, place: SnsPlace) {
  const base = useAsync(async () => {
    const [bundle, reference, overview] = await Promise.all([s1000dApi.project(projectId), referenceApi.get(), dmManagerApi.overview(projectId)]);
    return { bundle, reference, overview: overview as Overview };
  }, [projectId]);
  const [p, setP] = useState<Parts | null>(null);
  const [setId, setSetId] = useState(place.setId ?? '');
  const sets = useMemo(() => base.data?.overview.snsSets.filter((s) => s.nodes.length) ?? [], [base.data]);
  const nodes = useMemo(() => sets.find((s) => s.id === setId)?.nodes ?? [], [sets, setId]);
  useEffect(() => {
    if (!base.data || p) return;
    const c = base.data.bundle.config;
    const set = sets.find((s) => s.id === setId) ?? sets[0];
    if (set && set.id !== setId) setSetId(set.id);
    const [sys = '', sub = '', assy = ''] = (place.path ?? '').split('/');
    setP({
      method: 'mic', mic: c.mic || base.data.overview.dms[0]?.code.modelIdentCode || '', sdc: 'A',
      system: sys || set?.nodes.find((n) => n.level === 1)?.code || '00', subSystem: sub[0] || '0', subSubSystem: sub[1] || '0', assy: assy || '00',
      rpc: 'A', originator: c.originator.code || c.responsiblePartner.code || '', variant: 'A', issue: '001', security: c.security || '01',
    });
  }, [base.data, p, sets, setId, place.path]);

  const set = (patch: Partial<Parts>) => setP((x) => (x ? { ...x, ...patch } : x));
  const options = (level: number, prefix: string) => nodes.filter((n) => n.level === level && n.path.startsWith(prefix)).map((n): [string, string] => [n.code, `${n.code} – ${n.title || '(no title)'}`]);
  const pick = (label: string, testid: string, value: string, list: Array<[string, string]>, on: (v: string) => void, max: number) => (
    <Field label={label}>
      {list.length ? (
        <select className="select mono" data-testid={testid} value={value} onChange={(e) => on(e.target.value)}>
          {list.some(([v]) => v === value) ? null : <option value={value}>{value}</option>}
          {list.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      ) : <input className="input mono" data-testid={testid} maxLength={max} value={value} onChange={(e) => on(e.target.value.toUpperCase())} />}
    </Field>
  );
  const text = (k: 'mic' | 'sdc' | 'rpc' | 'variant' | 'issue', label: string, max: number) => <Field label={label}><input className="input mono" data-testid={`num-${k}`} maxLength={max} value={p![k]} onChange={(e) => set({ [k]: e.target.value.toUpperCase() } as Partial<Parts>)} /></Field>;
  const orgs = base.data?.reference.originators ?? [];
  const security = base.data?.reference.security.length ? base.data.reference.security : [{ code: '01', name: 'Unclassified' }];
  const fields = p ? (
    <>
      <div className="pp-grid-2">
        <Field label="ICN coding"><select className="select" data-testid="num-method" value={p.method} onChange={(e) => set({ method: e.target.value as Parts['method'] })}><option value="mic">Model identification code based</option><option value="cage">CAGE code based</option></select></Field>
        {pick('Originator (CAGE code)', 'num-originator', p.originator, orgs.map((o): [string, string] => [o.cage, `${o.cage} – ${o.name}`]), (v) => set({ originator: v }), 5)}
      </div>
      {p.method === 'mic' ? (
        <fieldset className="dmm-group">
          <legend>Standard numbering system</legend>
          <div className="pp-grid-2">
            <Field label="SNS structure">
              <select className="select" data-testid="num-structure" value={setId} onChange={(e) => { setSetId(e.target.value); const n = sets.find((s) => s.id === e.target.value)?.nodes.find((x) => x.level === 1); set({ system: n?.code ?? '00', subSystem: '0', subSubSystem: '0', assy: '00' }); }}>
                {sets.length ? null : <option value="">(no SNS: type the codes)</option>}
                {sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            {pick('System', 'num-system', p.system, options(1, ''), (v) => set({ system: v, subSystem: '0', subSubSystem: '0', assy: '00' }), 3)}
            {pick('Sub-system and sub-sub-system', 'num-subsystem', `${p.subSystem}${p.subSubSystem}`, options(2, `${p.system}/`), (v) => set({ subSystem: v.slice(0, 1), subSubSystem: v.slice(1, 2), assy: '00' }), 2)}
            {pick('Assembly (unit)', 'num-assembly', p.assy, options(3, `${p.system}/${p.subSystem}${p.subSubSystem}/`), (v) => set({ assy: v }), 4)}
          </div>
        </fieldset>
      ) : null}
      <details>
        <summary>Other parts of the number</summary>
        <div className="pp-grid-2 dmm-meta">
          {p.method === 'mic' ? <>{text('mic', 'Model identification code', 14)}{text('sdc', 'System difference code', 4)}{text('rpc', 'Responsible partner code', 1)}{text('variant', 'ICN variant code', 1)}</> : null}
          {text('issue', 'Issue number', 3)}
          <Field label="Security classification"><select className="select" value={p.security} onChange={(e) => set({ security: e.target.value })}>{security.map((s) => <option key={s.code} value={s.code}>{s.code} – {s.name}</option>)}</select></Field>
        </div>
      </details>
    </>
  ) : null;

  // the first number these parts give, as the server will make it
  const [next, setNext] = useState(''); const [problem, setProblem] = useState('');
  useEffect(() => {
    if (!p) return undefined;
    let live = true; setNext('');
    const t = setTimeout(() => { dmManagerApi.nextIcn(projectId, p).then((r) => { if (live) { setNext(r.icn); setProblem(''); } }).catch((e) => { if (live) setProblem(errText(e)); }); }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [projectId, p]);

  return { p, setId, fields, next, problem, loading: !p && !base.error, error: base.error };
}

const listText = (rows: ReservedIcn[]) => `icn,title,structure,sns,note\r\n${rows.map((r) => csvRow([r.icn, r.title ?? '', r.setId, r.path, r.note])).join('\r\n')}\r\n`;

/** The numbers a reservation of `count` will give, from the first: only the unique identifier counts up. */
function numbersFrom(first: string, count: number): string[] {
  const m = /^(.*-)(\d{5})(-.*)$/.exec(first);
  if (!m) return first ? [first] : [];
  return Array.from({ length: count }, (_, i) => `${m[1]}${String(Number(m[2]) + i).padStart(5, '0')}${m[3]}`);
}

/** Set aside a quantity of ICNs for a place in an SNS structure. */
export function ReserveIcnDialog({ projectId, place, onClose, onDone }: { projectId: string; place: SnsPlace; onClose: () => void; onDone: () => void }) {
  const toast = useUi((s) => s.toast);
  const f = useIcnParts(projectId, place);
  const [quantity, setQuantity] = useState('1'); const [note, setNote] = useState('');
  const [titles, setTitles] = useState<string[]>([]);
  const [made, setMade] = useState<ReservedIcn[] | null>(null);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const n = Number(quantity); const ok = Number.isInteger(n) && n >= 1 && n <= 100;
  const create = async () => {
    if (!f.p || !ok) return;
    setBusy(true); setError('');
    try {
      const path = f.p.method === 'mic' ? `${f.p.system}/${f.p.subSystem}${f.p.subSubSystem}/${f.p.assy}` : '';
      const r = await dmManagerApi.reserveIcns(projectId, { parts: f.p, quantity: n, setId: f.setId, path, note, titles: Array.from({ length: n }, (_, i) => titles[i] ?? '') });
      setMade(r.reserved); toast(`${r.reserved.length} ICN${r.reserved.length === 1 ? '' : 's'} created`, 'success'); onDone();
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  return (
    <Modal title="Create ICNs" onClose={onClose} width={720} sticky={!made}
      buttons={made ? <><button type="button" className="btn" onClick={() => void saveTextAs(listText(made), 'icn-list.csv')}><Icon name="download" size={14} />Download list</button><button type="button" className="btn primary" data-testid="reserve-done" onClick={onClose}>Done</button></>
        : <><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" data-testid="reserve-create" disabled={!f.next || !ok || busy} aria-busy={busy || undefined} onClick={() => void create()}>{busy ? <Spinner /> : null}Create {ok ? n : ''} ICN{n === 1 ? '' : 's'}</button></>}>
      {made ? (
        <div className="v2-stack" data-testid="reserve-result">
          <Callout tone="success" title={`${made.length} ICN${made.length === 1 ? '' : 's'} reserved`}>They are listed as Reserved until a picture is added under each.</Callout>
          <ul className="dmm-icn-list">{made.map((r) => <li key={r.icn} data-testid="reserve-icn"><span className="mono">{r.icn}</span>{r.title ? <> – {r.title}</> : null}</li>)}</ul>
        </div>
      ) : f.loading ? <Loading /> : !f.p ? <Callout tone="danger">{f.error}</Callout> : (
        <div className="v2-stack" data-testid="reserve-dialog">
          {f.fields}
          <div className="pp-grid-2">
            <Field label="Quantity" hint="1 to 100."><input className="input mono" type="number" min={1} max={100} data-testid="reserve-quantity" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
            <Field label="Note (optional)"><input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What the pictures are for" /></Field>
          </div>
          <Callout tone={f.problem ? 'danger' : f.next ? 'success' : 'info'} title="First number"><div className="mono dmm-icn-number" data-testid="reserve-next">{f.next || '—'}</div>{f.problem}</Callout>
          {ok && f.next ? (
            <fieldset className="dmm-group" data-testid="reserve-titles">
              <legend>Title of each ICN (optional)</legend>
              {numbersFrom(f.next, n).map((num, i) => (
                <Field key={num} label={num}><input className="input" maxLength={120} data-testid="reserve-title" value={titles[i] ?? ''} placeholder="What this picture shows" onChange={(e) => setTitles((t) => { const x = [...t]; x[i] = e.target.value; return x; })} /></Field>
              ))}
            </fieldset>
          ) : null}
          {error ? <Callout tone="danger">{error}</Callout> : null}
        </div>
      )}
    </Modal>
  );
}

/** The pictures of an upload, each given an ICN. `onPlain` keeps their own file names instead. */
export function NumberUploadDialog({ projectId, files, symbol, onClose, onDone, onPlain }: { projectId: string; files: File[]; symbol: boolean; onClose: () => void; onDone: () => void; onPlain: () => void }) {
  const toast = useUi((s) => s.toast);
  const f = useIcnParts(projectId, {});
  const [asSymbol, setAsSymbol] = useState(symbol);
  const [titles, setTitles] = useState<string[]>([]);       // one per file, in order
  const [done, setDone] = useState<Array<{ file: string; icn: string }> | null>(null);
  const [error, setError] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!f.p) return;
    setBusy(true); setError([]);
    try {
      const r = await dmManagerApi.createIcnBatch(projectId, f.p, files, asSymbol, titles);
      setDone(r.added); toast(`Added ${r.added.length} numbered graphic${r.added.length === 1 ? '' : 's'}`, 'success'); onDone();
    } catch (e) { const p = (e as { body?: { problems?: string[] } }).body?.problems; setError(p?.length ? p : [errText(e)]); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Number ${files.length} picture${files.length === 1 ? '' : 's'}`} onClose={onClose} width={720} sticky={!done}
      buttons={done ? <button type="button" className="btn primary" data-testid="num-done" onClick={onClose}>Done</button> : <>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn" data-testid="num-plain" disabled={busy} title="For logos and other files the publication names itself" onClick={onPlain}>Keep the file names</button>
        <button type="button" className="btn primary" data-testid="num-add" disabled={!f.next || busy} aria-busy={busy || undefined} onClick={() => void add()}>{busy ? <Spinner /> : null}Number and add</button>
      </>}>
      {done ? (
        <div className="v2-stack" data-testid="num-result">
          <ul className="dmm-icn-list">{done.map((a) => <li key={a.icn}><span>{a.file}</span> <span className="mono">{a.icn}</span></li>)}</ul>
        </div>
      ) : f.loading ? <Loading /> : !f.p ? <Callout tone="danger">{f.error}</Callout> : (
        <div className="v2-stack" data-testid="num-dialog">
          <p className="faint">Each picture gets the next ICN of these parts. A file already named as a valid ICN keeps its name.</p>
          <ul className="dmm-icn-list dmm-num-titles">{files.slice(0, 20).map((x, i) => (
            <li key={`${x.name}-${i}`}><span className="v2-trunc" title={x.name}>{x.name}</span>
              <input className="input" data-testid="num-title" aria-label={`Title of ${x.name}`} placeholder="Title of this ICN (optional)" maxLength={120} value={titles[i] ?? ''} onChange={(e) => setTitles((t) => { const n = [...t]; n[i] = e.target.value; return n; })} /></li>
          ))}{files.length > 20 ? <li className="faint">and {files.length - 20} more (without a title: add it later from the graphic)</li> : null}</ul>
          {f.fields}
          <label className="check"><input type="checkbox" data-testid="num-symbol" checked={asSymbol} onChange={(e) => setAsSymbol(e.target.checked)} />These are symbols (reusable icons, for text and table cells)</label>
          <Callout tone={f.problem ? 'danger' : f.next ? 'success' : 'info'} title="First number"><div className="mono dmm-icn-number" data-testid="num-next">{f.next || '—'}</div>{f.problem}</Callout>
          {error.length ? <Callout tone="danger" title="Nothing was added."><ul className="dmm-problems">{error.map((p) => <li key={p}>{p}</li>)}</ul></Callout> : null}
        </div>
      )}
    </Modal>
  );
}

/** The ICNs still waiting for their picture: give each one its picture, or release it. */
export function ReservedIcns({ projectId, can, tick = 0, within, onChanged }: { projectId: string; can: boolean; /** changes when the list should be read again */ tick?: number; /** only those of this place */ within?: SnsPlace; onChanged?: () => void }) {
  const toast = useUi((s) => s.toast);
  const data = useAsync(() => dmManagerApi.reservedIcns(projectId), [projectId, tick]);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState('');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<{ icn: string; value: string } | null>(null);       // the title being typed
  const inPlace = (data.data?.reserved ?? []).filter((r) => !within?.setId || (r.setId === within.setId && (!within.path || r.path === within.path || r.path.startsWith(`${within.path}/`))));
  const needle = q.trim().toLowerCase();
  const rows = inPlace
    .filter((r) => !needle || `${r.icn} ${r.title ?? ''} ${r.note} ${r.path.replace(/\//g, '-')}`.toLowerCase().includes(needle))
    .sort((a, b) => a.path.localeCompare(b.path) || a.icn.localeCompare(b.icn));
  const run = async (key: string, fn: () => Promise<unknown>, done: string, after?: () => void) => {
    setBusy(key); setError('');
    try { await fn(); toast(done, 'success'); after?.(); data.reload(); onChanged?.(); } catch (e) { setError(errText(e)); } finally { setBusy(''); }
  };
  if (!data.data) return data.error ? <Callout tone="danger">{errText(data.error)}</Callout> : <Loading />;
  return (
    <div className="v2-stack" data-testid="reserved-icns">
      <input ref={input} type="file" hidden accept=".png,.jpg,.jpeg,.gif,.svg,.bmp,.webp" data-testid="reserved-file" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; const icn = target.current; if (file) void run(icn, () => dmManagerApi.createIcn(projectId, icn, file), `Picture added under ${icn}`); }} />
      {error ? <Callout tone="danger">{error}</Callout> : null}
      {inPlace.length === 0 ? <EmptyState icon="hash" title="No reserved ICNs">Create ICNs from an SNS entry; they wait here for their pictures.</EmptyState> : (
        <>
          <div className="dmm-reserved-bar">
            <input className="input search dmm-find" type="search" placeholder="Search a title, an ICN or an SNS code" aria-label="Search the reserved ICNs" data-testid="reserved-search" value={q} onChange={(e) => setQ(e.target.value)} />
            <span className="faint" data-testid="reserved-count">{rows.length === inPlace.length ? `${inPlace.length} waiting for a picture` : `${rows.length} of ${inPlace.length} shown`}</span>
          </div>
          {rows.length === 0 ? <p className="faint dmm-empty">No reserved ICN matches “{q}”.</p> : (
            <div className="table-wrap"><table className="table dmm-reserved">
              <thead><tr><th>Title</th><th>ICN</th><th>SNS</th><th><span className="dmm-sr">Actions</span></th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.icn} data-testid="reserved-row" title={`Reserved by ${r.byName}, ${ago(r.at)}`}>
                  <td className="dmm-reserved-title">
                    {editing?.icn === r.icn ? (
                      <form className="dmm-title-edit" onSubmit={(e) => { e.preventDefault(); const t = editing.value; void run(`t-${r.icn}`, () => dmManagerApi.titleIcn(projectId, r.icn, t), t.trim() ? 'Title saved' : 'Title removed', () => setEditing(null)); }}>
                        <input className="input" autoFocus maxLength={120} aria-label={`Title of ${r.icn}`} data-testid="reserved-title-input" value={editing.value} placeholder="What this picture shows" onChange={(e) => setEditing({ icn: r.icn, value: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEditing(null); }} />
                        <button type="submit" className="btn sm primary" data-testid="reserved-title-save" disabled={!!busy}>Save</button>
                        <button type="button" className="btn sm" onClick={() => setEditing(null)}>Cancel</button>
                      </form>
                    ) : (
                      <>
                        {r.title ? <b data-testid="reserved-title">{r.title}</b> : <span className="faint">No title</span>}
                        {can && r.releasable ? <button type="button" className="btn sm dmm-title-btn" data-testid="reserved-title-edit" aria-label={r.title ? `Change the title of ${r.icn}` : `Add a title to ${r.icn}`} onClick={() => setEditing({ icn: r.icn, value: r.title ?? '' })}><Icon name={r.title ? 'edit' : 'plus'} size={14} />{r.title ? 'Edit' : 'Add title'}</button> : null}
                        {r.note ? <div className="faint">{r.note}</div> : null}
                      </>
                    )}
                  </td>
                  <td><span className="mono dmm-reserved-icn">{r.icn}</span></td>
                  <td className="mono">{r.path.replace(/\//g, '-') || '—'}</td>
                  <td className="dmm-row-actions">
                    {can ? <button type="button" className="btn sm" data-testid="reserved-attach" disabled={!!busy} onClick={() => { target.current = r.icn; input.current?.click(); }}>{busy === r.icn ? <Spinner /> : <Icon name="upload" size={14} />}Add picture</button> : null}
                    {can && r.releasable ? <button type="button" className="btn sm" title="Give this number back: it never gets a picture" aria-label={`Release ${r.icn}`} disabled={!!busy} onClick={() => void run(`r-${r.icn}`, () => dmManagerApi.releaseIcns(projectId, [r.icn]), 'ICN released')}><Icon name="trash" size={14} />Release</button> : null}
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </>
      )}
    </div>
  );
}
