// The Ancillary pages of an S1000D project: which of the generated front pages are printed and under which heading, the columns of the contents, how pages
// are numbered, whether the ICN is printed under a figure, and the DME footer. Everything is stored on the project (project.json), never on the shared
// house template, and a setting the project has not made follows the template.

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { contentApi } from '../../api';
import { PageHeader } from '../../components/PageHeader';
import { Callout, Field, Loading, errText } from '../../components/ui';
import { useProject } from '../../layouts/ProjectShell';
import { may } from '../../lib/roles';
import { useUi } from '../../store/ui';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const get = (o: unknown, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (isObj(v) ? v[k] : undefined), o);
/** `o` with `value` at `path`; nothing else is touched. */
function set(o: Obj, path: string, value: unknown): Obj {
  const [k, ...rest] = path.split('.');
  const at = o[k];
  return { ...o, [k]: rest.length ? set(isObj(at) ? at : {}, rest.join('.'), value) : value };
}

const PAGES = [
  { id: 'contents', label: 'Table of contents', key: 'showContents', title: 'toc', heading: 'Table of contents' },
  { id: 'illustrations', label: 'List of illustrations', key: 'showIllustrations', title: 'loi', heading: 'List of illustrations' },
  { id: 'abbreviations', label: 'List of abbreviations', key: 'showAbbreviations', title: 'loa', heading: 'List of abbreviations' },
] as const;

export function S1000dAncillaryPage() {
  const { summary, can } = useProject();
  const id = summary.project.id;
  const toast = useUi((s) => s.toast);
  const [data, setData] = useState<{ version: string; house: Obj; project: Obj } | null>(null);
  const [project, setProject] = useState<Obj>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => contentApi.settings(id)
    .then((d) => { setData(d); setProject(d.project); setDirty(false); setError(''); })
    .catch((e) => setError(errText(e))), [id]);
  useEffect(() => { void load(); }, [load]);

  if (!data) return error ? <div className="v2-page pp"><Callout tone="danger" title="The settings could not be read">{error}</Callout></div> : <Loading />;

  const house = data.house ?? {};
  const ro = !may(can, 'settings.write');
  const direct = project.pipeline === 's1000dtofo';
  const xignal = (get(project, 'overrides.layout.profile') ?? get(house, 'layout.profile')) === 'xignal';
  const generated = (get(project, 'frontMatter.style') ?? get(house, 'frontMatterDefaults.style')) === 's1000d';
  /** The project's own value, else the template's, else what the print engine does when neither says. */
  const value = <T,>(own: string, fromHouse: string, fallback: T): T => (get(project, own) ?? get(house, fromHouse) ?? fallback) as T;
  const toc = (key: string, fallback: boolean): boolean => value(`frontMatter.s1000d.${key}`, `frontMatterDefaults.s1000d.${key}`, fallback);
  const change = (path: string, v: unknown) => { setProject((p) => set(p, path, v)); setDirty(true); };

  const save = async () => {
    setBusy(true);
    try { await contentApi.saveSettings(id, { project, baseHash: data.version }); await load(); toast('Ancillary page settings saved', 'success'); }
    catch (e) { setError(errText(e)); }
    finally { setBusy(false); }
  };

  const check = (testid: string, label: string, checked: boolean, onChange: (v: boolean) => void, off = false) => (
    <label className="check"><input type="checkbox" data-testid={testid} checked={checked} disabled={ro || off} onChange={(e) => onChange(e.target.checked)} />{label}</label>
  );

  return (
    <div className="v2-page pp" data-testid="s1000d-ancillary">
      <PageHeader icon="file" title="Ancillary pages" sub="The pages in front of the content, the contents list, page numbering and what each page prints."
        actions={<>
          <button type="button" className="btn" onClick={() => void load()} disabled={busy}>Reload</button>
          <button type="button" className="btn primary" data-testid="anc-save" onClick={save} disabled={ro || busy || !dirty} aria-busy={busy || undefined}>{dirty ? 'Save settings' : 'Saved'}</button>
        </>} />
      {error ? <div className="pp-gap"><Callout tone="danger">{error}</Callout></div> : null}
      {ro ? <div className="pp-gap"><Callout tone="warning">You can read these settings but not change them.</Callout></div> : null}
      {!direct ? <div className="pp-gap"><Callout tone="warning">This project is published through the JSS book engine. Page numbering and the DME footer apply only to the direct S1000D engine.</Callout></div> : null}

      <section className="card pp-group pp-narrow" aria-labelledby="anc-pages-h">
        <div className="card-head"><h3 id="anc-pages-h">Front pages</h3></div>
        <div className="card-body pp-form">
          {generated ? <>
            <p className="faint">The title page is always printed. Switch the other pages on or off and word their headings.</p>
            {PAGES.map((p) => (
              <div key={p.id} className="pp-grid-2">
                {check(`anc-page-${p.id}`, p.label, toc(p.key, true), (v) => change(`frontMatter.s1000d.${p.key}`, v))}
                <Field label={`Heading of the ${p.label.toLowerCase()}`}>
                  <input className="input" data-testid={`anc-heading-${p.id}`} disabled={ro} placeholder={p.heading}
                    value={String(get(project, `frontMatter.labels.s1000d.${p.title}`) ?? '')} onChange={(e) => change(`frontMatter.labels.s1000d.${p.title}`, e.target.value)} />
                </Field>
              </div>
            ))}
          </> : <p>This project prints the stencil front pages. Choose them and their headings under <Link to={`/projects/${id}/settings/publishing`}>Settings &gt; Publishing &gt; Front matter</Link>.</p>}
        </div>
      </section>

      <section className="card pp-group pp-narrow" aria-labelledby="anc-toc-h">
        <div className="card-head"><h3 id="anc-toc-h">Table of contents</h3></div>
        <div className="card-body pp-form">
          {check('anc-toc-chapter', 'Show chapter numbers', toc('showChapterColumn', false), (v) => change('frontMatter.s1000d.showChapterColumn', v), !generated)}
          {check('anc-toc-page', 'Show page numbers', toc('showPageColumn', !xignal), (v) => change('frontMatter.s1000d.showPageColumn', v), !generated)}
        </div>
      </section>

      <section className="card pp-group pp-narrow" aria-labelledby="anc-num-h">
        <div className="card-head"><h3 id="anc-num-h">Page numbering</h3></div>
        <div className="card-body pp-form">
          <Field label="Page numbers">
            <select className="select" data-testid="anc-page-numbering" disabled={ro || !direct}
              value={value('overrides.layout.pages.numbering', 'layout.pages.numbering', 'chapter')} onChange={(e) => change('overrides.layout.pages.numbering', e.target.value)}>
              <option value="continuous">Continue through the whole publication</option>
              <option value="chapter">Restart at 1 for each data module</option>
            </select>
          </Field>
        </div>
      </section>

      <section className="card pp-group pp-narrow" aria-labelledby="anc-fig-h">
        <div className="card-head"><h3 id="anc-fig-h">Figures and footer</h3></div>
        <div className="card-body pp-form">
          {check('anc-icn', 'Print the ICN code under each figure', value<boolean>('overrides.layout.figures.showIcn', 'layout.figures.showIcn', true) !== false, (v) => change('overrides.layout.figures.showIcn', v))}
          {check('anc-dme', 'DME: write the footer code as enterprise code - data module code', !!value<boolean>('overrides.layout.footer.dme', 'layout.footer.dme', false), (v) => change('overrides.layout.footer.dme', v), !direct)}
          <p className="faint">The enterprise code is the responsible partner company&rsquo;s, as each data module states it.</p>
        </div>
      </section>
    </div>
  );
}
