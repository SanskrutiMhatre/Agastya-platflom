// The content every NEW procedural data module of this project starts with. The sections are those of the S1000D procedure; a section
// left empty is written as "none".

import { useEffect, useState } from 'react';
import { dmManagerApi } from '../../api/dmManager';
import { emptyProcTemplate, type ProcItem, type ProcStep, type ProcTemplate } from '../../studio/core/procedTemplate';
import { Icon } from '../../components/Icon';
import { Callout, Loading, errText } from '../../components/ui';
import { useUi } from '../../store/ui';
import '../../styles/pages/dm-manager.css';

type Texts = 'requiredConditions' | 'warnings' | 'cautions' | 'closeConditions';
type Items = 'supportEquipment' | 'supplies' | 'spares';

export function ProcedureTemplate({ id, can }: { id: string; can: boolean }) {
  const toast = useUi((s) => s.toast);
  const [t, setT] = useState<ProcTemplate | null>(null);
  const [own, setOwn] = useState(false); const [dirty, setDirty] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  useEffect(() => { dmManagerApi.procedTemplate(id).then((r) => { setT(r.template ?? emptyProcTemplate()); setOwn(!!r.template); }).catch((e) => setError(errText(e))); }, [id]);
  if (!t) return error ? <Callout tone="danger">{error}</Callout> : <Loading />;
  const change = (patch: Partial<ProcTemplate>) => { setT({ ...t, ...patch }); setDirty(true); };
  const save = async (value: ProcTemplate | null) => {
    setBusy(true); setError('');
    try { const r = await dmManagerApi.saveProcedTemplate(id, value); setT(r.template ?? emptyProcTemplate()); setOwn(!!r.template); setDirty(false); toast(value ? 'Template saved: new procedural data modules start with it' : 'The standard template is used again', 'success'); }
    catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const remove = (label: string, onClick: () => void) => <button type="button" className="icon-btn" aria-label={label} title={label} disabled={!can} onClick={onClick}><Icon name="trash" size={14} /></button>;
  const addButton = (label: string, testid: string, onClick: () => void) => can ? <div><button type="button" className="btn sm" data-testid={testid} onClick={onClick}><Icon name="plus" size={14} />{label}</button></div> : null;
  const texts = (key: Texts, title: string, one: string) => (
    <div className="v2-stack">
      <h4>{title}</h4>
      {t[key].map((v, i) => <div key={i} className="row"><input className="input dmm-grow" data-testid={`pt-${key}-${i}`} aria-label={`${one} ${i + 1}`} value={v} disabled={!can} onChange={(e) => change({ [key]: t[key].map((x, j) => (j === i ? e.target.value : x)) })} />{remove(`Remove ${one.toLowerCase()} ${i + 1}`, () => change({ [key]: t[key].filter((_, j) => j !== i) }))}</div>)}
      {addButton(`Add ${one.toLowerCase()}`, `pt-add-${key}`, () => change({ [key]: [...t[key], ''] }))}
    </div>
  );
  const items = (key: Items, title: string) => {
    const set = (i: number, patch: Partial<ProcItem>) => change({ [key]: t[key].map((x, j) => (j === i ? { ...x, ...patch } : x)) });
    return (
      <div className="v2-stack">
        <h4>{title}</h4>
        {t[key].map((v, i) => <div key={i} className="row">
          <input className="input dmm-grow" aria-label={`${title} name ${i + 1}`} placeholder="Name" value={v.name} disabled={!can} onChange={(e) => set(i, { name: e.target.value })} />
          <input className="input mono dmm-path" aria-label={`${title} part number ${i + 1}`} placeholder="Part number (TBD)" maxLength={32} value={v.partNumber} disabled={!can} onChange={(e) => set(i, { partNumber: e.target.value })} />
          <input className="input mono dmm-path" aria-label={`${title} quantity ${i + 1}`} placeholder="Qty" maxLength={8} value={v.quantity} disabled={!can} onChange={(e) => set(i, { quantity: e.target.value })} />
          {remove(`Remove ${title.toLowerCase()} ${i + 1}`, () => change({ [key]: t[key].filter((_, j) => j !== i) }))}
        </div>)}
        {addButton('Add item', `pt-add-${key}`, () => change({ [key]: [...t[key], { name: '', partNumber: '', quantity: '1' }] }))}
      </div>
    );
  };
  const step = (i: number, patch: Partial<ProcStep>) => change({ steps: t.steps.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const move = (i: number, by: number) => { const s = [...t.steps]; [s[i], s[i + by]] = [s[i + by], s[i]]; change({ steps: s }); };
  const section = (title: string, children: React.ReactNode) => <section className="card pp-group" aria-label={title}><div className="card-head"><h3>{title}</h3></div><div className="card-body pp-form">{children}</div></section>;
  return (
    <div className="pp-form pp-narrow-wide" data-testid="proced-template">
      <div className="row wrap">
        <p className="faint dmm-grow">New procedural data modules start with this content. {own ? 'This project has its own template.' : 'The standard (empty) template is used now.'} Existing data modules are not changed.</p>
        {can && own ? <button type="button" className="btn" disabled={busy} onClick={() => void save(null)}>Use the standard template</button> : null}
        {can ? <button type="button" className="btn primary" data-testid="pt-save" disabled={busy || !dirty} onClick={() => void save(t)}>{dirty ? 'Save template' : 'Saved'}</button> : null}
      </div>
      {error ? <Callout tone="danger">{error}</Callout> : null}
      {section('Preliminary requirements', <>
        {texts('requiredConditions', 'Required conditions', 'Condition')}
        {items('supportEquipment', 'Support equipment')}
        {items('supplies', 'Consumables, materials and expendables')}
        {items('spares', 'Spares')}
        {texts('warnings', 'Safety conditions: warnings', 'Warning')}
        {texts('cautions', 'Safety conditions: cautions', 'Caution')}
      </>)}
      {section('Procedure steps', <>
        {t.steps.map((s, i) => (
          <div key={i} className="v2-stack dmm-set">
            <div className="row"><strong>Step {i + 1}</strong><input className="input dmm-grow" aria-label={`Step ${i + 1} title`} placeholder="Title (optional)" value={s.title} disabled={!can} onChange={(e) => step(i, { title: e.target.value })} />
              <button type="button" className="icon-btn" aria-label="Move step up" title="Move up" disabled={!can || i === 0} onClick={() => move(i, -1)}><Icon name="up" size={14} /></button>
              <button type="button" className="icon-btn" aria-label="Move step down" title="Move down" disabled={!can || i === t.steps.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={14} /></button>
              {remove(`Remove step ${i + 1}`, () => change({ steps: t.steps.filter((_, j) => j !== i) }))}</div>
            <input className="input" data-testid={`pt-step-${i}`} aria-label={`Step ${i + 1} text`} placeholder="What to do" value={s.text} disabled={!can} onChange={(e) => step(i, { text: e.target.value })} />
            <textarea className="input dmm-text" aria-label={`Step ${i + 1} sub-steps`} rows={2} placeholder="Sub-steps, one per line" value={s.substeps.join('\n')} disabled={!can} onChange={(e) => step(i, { substeps: e.target.value.split('\n') })} />
          </div>
        ))}
        {addButton('Add step', 'pt-add-step', () => change({ steps: [...t.steps, { title: '', text: '', substeps: [] }] }))}
      </>)}
      {section('Requirements after job completion', texts('closeConditions', 'Conditions', 'Condition'))}
    </div>
  );
}
