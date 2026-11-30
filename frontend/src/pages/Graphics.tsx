// Graphics Management on the main dashboard: one card per project the person can open, in a grid; opening a card shows that project's
// graphics (?project=<id>, so Back returns to the grid). Adding and deleting happens in each project's own Graphics page.

import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { graphicsApi } from '../api';
import { GraphicsView } from '../components/GraphicsView';
import { Icon } from '../components/Icon';
import { Callout, Empty, Loading, useAsync } from '../components/ui';
import '../styles/pages/admin.css';   // UI redesign screen 6: the administration look of the global pages
import { AdmHead, HealthTile } from './adminParts';

export function GraphicsPage() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [q, setQ] = useState('');
  const all = useAsync(() => graphicsApi.all(), []);
  const projects = all.data ?? [];
  const icns = projects.reduce((n, p) => n + p.graphics.filter((g) => g.kind === 'icn').length, 0);
  const symbols = projects.reduce((n, p) => n + p.graphics.filter((g) => g.kind === 'symbol').length, 0);

  const open = projects.find((p) => p.id === params.get('project'));
  const needle = q.trim().toLowerCase();
  const shown = projects.filter((p) => !needle || p.name.toLowerCase().includes(needle));
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

  return (
    <div className="v2-page adm">
      <AdmHead title="Graphics management" sub="ICN artwork and symbols across your projects. Open a project's Graphics to add or delete." />
      <section className="hh" aria-label="Graphics at a glance" data-testid="graphics-stats">
        <HealthTile label="Projects" tone="info" value={projects.length} line="with graphics you can open" />
        <HealthTile label="ICNs" tone={icns ? 'success' : undefined} value={icns} line="information control numbers" />
        <HealthTile label="Symbols" tone={symbols ? 'success' : undefined} value={symbols} line="reusable symbols" />
      </section>
      {all.error ? <Callout tone="danger">{all.error}</Callout> : null}
      {all.loading && !all.data ? <Loading /> : projects.length === 0 ? <Empty title="No projects yet">Graphics belong to projects. Create or open a project first.</Empty> : open ? (
        <section className="card mb4" aria-label={`Graphics of ${open.name}`} data-testid="graphics-open">
          <div className="card-head v2-gfx-project-head">
            <Link className="btn btn-sm" to="/graphics" data-testid="graphics-back"><Icon name="back" size={13} />All projects</Link>
            <h3 title={open.name}><Icon name="folder" />{open.name} <span className="count">{open.graphics.length}</span></h3>
            <button className="btn btn-sm" onClick={() => nav(`/projects/${open.id}/graphics`)}><Icon name="external" size={13} />Manage in project</button>
          </div>
          <div className="card-body"><GraphicsView key={open.id} projectId={open.id} graphics={open.graphics} empty="No graphics in this project." /></div>
        </section>
      ) : <>
        <input className="input search v2-gfx-find" placeholder="Find a project…" aria-label="Find a project" value={q} onChange={(e) => setQ(e.target.value)} />
        {shown.length === 0 ? <Empty title="No project matches" /> : (
          <ul className="v2-gfx-projects">
            {shown.map((p) => {
              const nIcn = p.graphics.filter((g) => g.kind === 'icn').length;
              return (
                <li key={p.id}>
                  <Link className="card link v2-gfx-card" to={`/graphics?project=${encodeURIComponent(p.id)}`} aria-label={`Graphics of ${p.name}`} data-testid="graphics-project">
                    <span className="v2-gfx-peek" aria-hidden="true">
                      {p.graphics.length ? p.graphics.slice(0, 4).map((g) => <img key={g.name} src={graphicsApi.url(p.id, g.name)} alt="" loading="lazy" />) : <Icon name="image" size={28} />}
                    </span>
                    <span className="v2-gfx-card-text">
                      <strong className="trunc" title={p.name}>{p.name}</strong>
                      <span className="faint">{p.graphics.length ? `${plural(nIcn, 'ICN')} · ${plural(p.graphics.length - nIcn, 'symbol')}` : 'No graphics'}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </>}
    </div>
  );
}
