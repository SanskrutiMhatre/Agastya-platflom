// Project settings: the project itself, the publishing configuration (Agastya V1's
// PublishSettings, reused), the team (who has access, and the activity of that team),
// and the danger zone.

import { formatLabel } from '../../components/project';
import { useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { contentApi, teamApi, workspaceApi, type GlobalRole, type ProjectRole } from '../../api';
import { ActivityView } from '../../components/ActivityView';
import { ExportProjectButton } from '../../components/DocCodes';
import { Icon } from '../../components/Icon';
import { PageHeader } from '../../components/PageHeader';
import { Callout, ConfirmModal, Field, Loading, Pill, errText, initialsOf, useAsync } from '../../components/ui';
import { canWrite, useProject } from '../../layouts/ProjectShell';
import { getPath, withPath } from '../../lib/configPath';
import { PROJECT_LABEL, may } from '../../lib/roles';
import { useSession } from '../../store/session';
import { useUi } from '../../store/ui';
import { PublishSettings } from './reused/PublishSettings';
import { S1000dConfig } from './S1000dConfig';
import { tablistKeys } from '../../components/a11y';
import { ProjectAccessPanel } from '../AccessAdmin';

const SHARE_ROLES: ProjectRole[] = ['viewer', 'reviewer', 'editor'];
const ROLE_HELP: Record<ProjectRole, string> = {
  viewer: 'Reads data modules, the publication and the PDF.',
  reviewer: 'Also validates, previews and builds the PDF.',
  editor: 'Also changes data modules and the publication, and requests releases.',
  manager: "Project Manager: assigns authors, approves releases, sees the team's activity.",
  owner: 'Owns the project: everything above, plus roles, the shared house template and deletion.',
};

function General() {
  const { id, can, summary, reload } = useProject();
  const toast = useUi((s) => s.toast);
  const ws = useAsync(() => workspaceApi.workspace(), []);
  const p = summary.project;
  const [name, setName] = useState(p.name);
  const [folder, setFolder] = useState(p.folder);
  const [side, setSide] = useState(p.sideText ?? { enabled: true, publisher: '', draftNote: true });
  // the header logo: the platform's default, a picture of the project's own (kept in its Media folder), or none
  const logoModeOf = (): 'default' | 'custom' | 'none' => (p.headerLogo === false ? 'none' : p.headerLogoFile ? 'custom' : 'default');
  const [logoMode, setLogoMode] = useState<'default' | 'custom' | 'none'>(logoModeOf());
  const [logoFile, setLogoFile] = useState(p.headerLogoFile ?? '');
  const [pubLogo, setPubLogo] = useState(p.publisherLogo !== false);
  // page numbering (direct S1000D engine): kept in the project's publishing settings, as under Ancillary pages
  const direct = p.format === 's1000d' && p.pipeline === 's1000dtofo';
  const pubSettings = useAsync(() => (direct ? contentApi.settings(id) : Promise.resolve(null)), [id, direct]);
  const savedNumbering: string = getPath(pubSettings.data?.project, 'overrides.layout.pages.numbering') ?? getPath(pubSettings.data?.house, 'layout.pages.numbering') ?? 'chapter';
  const [numberingChoice, setNumbering] = useState<string | null>(null);
  const numbering = numberingChoice ?? savedNumbering;
  const [uploading, setUploading] = useState(false);
  const [style, setStyle] = useState(p.templateRef);
  const [busy, setBusy] = useState(false);
  const owner = may(can, 'project.rename');   // the PATCH route's capability (owner)
  const dirty = name !== p.name || folder !== p.folder || JSON.stringify(side) !== JSON.stringify(p.sideText ?? { enabled: true, publisher: '', draftNote: true }) || (numbering !== savedNumbering) || pubLogo !== (p.publisherLogo !== false) || logoMode !== logoModeOf() || (logoMode === 'custom' && logoFile !== (p.headerLogoFile ?? '')) || style !== p.templateRef;

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try { const r = await contentApi.uploadMedia(id, file); setLogoFile(r.path.startsWith('Media/') ? r.path : `Media/${r.name}`); setLogoMode('custom'); }
    catch (e) { toast(errText(e), 'error'); } finally { setUploading(false); }
  };

  const save = async () => {
    if (logoMode === 'custom' && !logoFile) { toast('Choose a picture for the header logo, or use the default logo.', 'error'); return; }
    setBusy(true);
    try {
      if (direct && pubSettings.data && numbering !== savedNumbering) await contentApi.saveSettings(id, { project: withPath(pubSettings.data.project, 'overrides.layout.pages.numbering', numbering), baseHash: pubSettings.data.version });
      await workspaceApi.updateProject(id, { name, folder, ...(p.format === 's1000d' ? { sideText: side, headerLogo: logoMode !== 'none', headerLogoFile: logoMode === 'custom' ? logoFile : null, publisherLogo: pubLogo } : {}), ...(style !== p.templateRef ? { templateRef: style } : {}) }); toast('Project updated', 'success'); setNumbering(null); pubSettings.reload(); reload(); }
    catch (e) { toast(errText(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="pp-cols">
      <section className="card" aria-labelledby="ps-gen-h">
        <div className="card-head"><h3 id="ps-gen-h"><Icon name="settings" />Project</h3>{!owner ? <span className="faint">Only an owner can change these.</span> : null}</div>
        <div className="card-body pp-form">
          <div className="pp-grid-2">
            <Field label="Project name"><input className="input" value={name} disabled={!owner} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Folder" hint="Where this project is filed in the Workspace. Leave empty for no folder.">
              <input className="input" list="v2-pfolders" value={folder} disabled={!owner} onChange={(e) => setFolder(e.target.value)} />
              <datalist id="v2-pfolders">{(ws.data?.folders ?? []).map((f) => <option key={f.key} value={f.name} />)}</datalist>
            </Field>
          </div>
          {p.format === 's1000d' ? (
            <div className="pp-form" data-testid="page-furniture">
              <div className="sec-h">Page furniture</div>
              <fieldset className="pp-form" data-testid="header-logo">
                <legend>Logo in the page header</legend>
                <label className="check"><input type="radio" name="header-logo" checked={logoMode === 'default'} disabled={!owner} onChange={() => setLogoMode('default')} data-testid="header-logo-default" />The platform's default logo (L&amp;T)</label>
                <label className="check"><input type="radio" name="header-logo" checked={logoMode === 'custom'} disabled={!owner} onChange={() => setLogoMode('custom')} data-testid="header-logo-custom" />A picture of my own (PNG, JPEG or SVG)</label>
                {logoMode === 'custom' ? (
                  <div className="pp-form">
                    <input type="file" accept="image/png,image/jpeg,image/svg+xml" disabled={!owner || uploading} aria-label="Header logo picture" data-testid="header-logo-file" onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ''; }} />
                    {logoFile ? <span className="faint" data-testid="header-logo-name">{logoFile}</span> : <span className="faint">No picture chosen yet.</span>}
                  </div>
                ) : null}
                <label className="check"><input type="radio" name="header-logo" checked={logoMode === 'none'} disabled={!owner} onChange={() => setLogoMode('none')} data-testid="header-logo-none" />No logo (leave the header blank)</label>
              </fieldset>
              <label className="check"><input type="checkbox" checked={pubLogo} disabled={!owner} onChange={(e) => setPubLogo(e.target.checked)} data-testid="publisher-logo-default" />Print the default publisher logo on the cover when the title page has none of its own</label>
              <label className="check"><input type="checkbox" checked={side.enabled} disabled={!owner} onChange={(e) => setSide({ ...side, enabled: e.target.checked })} data-testid="side-text" />Print the side text in the left margin (publisher name, and a draft note until the publication is released)</label>
              {side.enabled ? <Field label="Publisher name in the side text" hint="Empty = the project's responsible partner company."><input className="input" value={side.publisher} disabled={!owner} onChange={(e) => setSide({ ...side, publisher: e.target.value })} data-testid="side-publisher" /></Field> : null}
              {direct ? (
                <Field label="Page numbers" hint="Where the page numbers restart. The same setting is under Ancillary pages.">
                  <select className="select" value={numbering} disabled={!owner || !pubSettings.data} onChange={(e) => setNumbering(e.target.value)} data-testid="page-numbering">
                    <option value="chapter">Restart at 1 for each data module</option>
                    <option value="continuous">Continue through the whole publication</option>
                  </select>
                </Field>
              ) : null}
            </div>
          ) : null}
          {p.type === 'S1000D' && p.format !== 'jss' && p.format !== 'jsg' ? (
            <Field label="House style" hint="The page furniture of the PDF: the reference S1000D layout (logo and company line, margin marks, mirrored header and footer) is the default of every S1000D project. An older project made on the plain style can change to it here; its data and settings are not touched.">
              <select className="select" value={style} disabled={!owner} onChange={(e) => setStyle(e.target.value)} data-testid="house-style">
                {[...new Set(['xignal-s1000d', 'default', p.templateRef])].map((r) => <option key={r} value={r}>{r === 'xignal-s1000d' ? 'S1000D reference layout (default)' : r === 'default' ? 'Plain style (older projects)' : r}</option>)}
              </select>
            </Field>
          ) : null}
          <Field label="Manual type" hint="Chosen when the project was created."><div className="input pp-readonly" data-testid="manual-type">{formatLabel(p)}</div></Field>
        </div>
        {owner ? <div className="card-foot"><button className="btn primary" disabled={!dirty || busy || !name.trim()} aria-busy={busy || undefined} onClick={save}>Save changes</button></div> : null}
      </section>

      <div className="pp-stack">
        <section className="card" data-testid="export-card" aria-labelledby="ps-exp-h">
          <div className="card-head"><h3 id="ps-exp-h"><Icon name="package" />Export this project</h3></div>
          <div className="card-body"><p>The whole project in one file (.jsspub.zip): its documents, pictures, settings, house style, logos and review comments. It works for a project made here and for one that was imported and edited. <strong>Import package</strong> brings it back as a new project, in the same format.</p></div>
          <div className="card-foot"><ExportProjectButton id={id} small={false} label="Export project" /></div>
        </section>
        <section className="card" aria-labelledby="ps-id-h">
          <div className="card-head"><h3 id="ps-id-h"><Icon name="info" />Identity</h3></div>
          <div className="card-body">
            <dl className="kv">
              <dt>Project id</dt><dd className="mono">{id}</dd>
              <dt>Type</dt><dd>{p.type}</dd>
              <dt>House template</dt><dd>{p.templateRef}</dd>
              <dt>Created</dt><dd>{new Date(p.createdAt).toLocaleString()}</dd>
              <dt>Owners</dt><dd>{p.owners.join(', ') || '—'}</dd>
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}

/** A username box that suggests matching accounts of one kind (authors, or Project Managers). */
function PersonPicker({ role, value, onChange, placeholder }: { role: GlobalRole; value: string; onChange: (v: string) => void; placeholder: string }) {
  const [suggest, setSuggest] = useState<Array<{ username: string; fullName: string }>>([]);
  const id = `v2-pick-${role}`;
  return (
    <>
      <input className="input" list={id} placeholder={placeholder} value={value} aria-label={placeholder}
        onChange={async (e) => { onChange(e.target.value); setSuggest(e.target.value.trim() ? await workspaceApi.searchUsers(e.target.value, role).catch(() => []) : []); }} />
      <datalist id={id}>{suggest.map((u) => <option key={u.username} value={u.username}>{u.fullName}</option>)}</datalist>
    </>
  );
}

function Team() {
  const { id, role, can } = useProject();
  const me = useSession((s) => s.user);
  const toast = useUi((s) => s.toast);
  const m = useAsync(() => workspaceApi.members(id), [id]);
  const [author, setAuthor] = useState('');
  const [authorRole, setAuthorRole] = useState<ProjectRole>('editor');
  const [manager, setManager] = useState('');
  const [remove, setRemove] = useState<{ userId: string; name: string } | null>(null);
  // FE-012: changing someone's access is confirmed first
  const [access, setAccess] = useState<{ userId: string; name: string; role: ProjectRole } | null>(null);
  const isOwner = role === 'owner' || me?.role === 'admin';
  const canManage = may(can, 'members.manage');

  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok, 'success'); m.reload(); } catch (e) { toast(errText(e), 'error'); } };

  if (m.loading && !m.data) return <Loading />;
  if (m.error || !m.data) return <Callout tone="danger" title="The team could not be read">{m.error}</Callout>;
  const rowRoles: ProjectRole[] = isOwner ? ['viewer', 'reviewer', 'editor', 'manager', 'owner'] : SHARE_ROLES;
  // A Project Manager cannot change an owner or another manager; only the owner can.
  const locked = (current: ProjectRole) => !canManage || (!isOwner && (current === 'owner' || current === 'manager'));

  return (
    <div className="pp-cols">
      <div className="pp-stack">
        <section className="card" data-testid="team-members" aria-labelledby="ps-team-h">
          <div className="card-head"><h3 id="ps-team-h"><Icon name="users" />People on this project<Pill>{m.data.members.length}</Pill></h3></div>
          <div className="table-wrap"><table className="table"><thead><tr><th>Person</th><th>Access</th><th><span className="sr">Actions</span></th></tr></thead>
            <tbody>{m.data.members.map((x) => (
              <tr key={x.userId}>
                <td><div className="row"><span className="avatar" aria-hidden="true">{initialsOf(x.fullName)}</span><div><strong>{x.fullName}</strong> <span className="faint">@{x.username}</span>{x.disabled ? <> <Pill tone="danger">disabled</Pill></> : null}{x.userId === me?.id ? <> <Pill>you</Pill></> : null}</div></div></td>
                <td className="pp-role-cell">{locked(x.role)
                  ? <Pill tone={x.role === 'owner' || x.role === 'manager' ? 'accent' : undefined}>{PROJECT_LABEL[x.role]}</Pill>
                  : <select className="select" value={x.role} aria-label={`Access of ${x.username}`} onChange={(e) => setAccess({ userId: x.userId, name: x.fullName, role: e.target.value as ProjectRole })}>{rowRoles.map((r) => <option key={r} value={r}>{PROJECT_LABEL[r]}</option>)}</select>}</td>
                <td className="num">{!locked(x.role) ? <button className="icon-btn" aria-label={`Remove ${x.username}`} title={`Remove ${x.username}`} onClick={() => setRemove({ userId: x.userId, name: x.fullName })}><Icon name="trash" /></button> : null}</td>
              </tr>))}</tbody></table></div>
        </section>
        {m.data.invitations.length ? (
          <section className="card" aria-labelledby="ps-inv-h">
            <div className="card-head"><h3 id="ps-inv-h"><Icon name="clock" />Invitations waiting<Pill tone="warning">{m.data.invitations.length}</Pill></h3></div>
            <div className="table-wrap"><table className="table"><tbody>{m.data.invitations.map((i) => (
              <tr key={i.id}><td><strong>{i.fullName}</strong> <span className="faint">@{i.username}</span></td><td><Pill>{PROJECT_LABEL[i.role]}</Pill></td>
                <td className="num">{canManage ? <button className="btn sm" onClick={() => act(() => workspaceApi.revokeInvite(id, i.id), 'Invitation withdrawn')}>Withdraw</button> : null}</td></tr>))}</tbody></table></div>
          </section>
        ) : null}
      </div>

      {canManage ? (
        <div className="pp-stack">
          <section className="card" aria-labelledby="ps-give-h">
            <div className="card-head"><h3 id="ps-give-h"><Icon name="invite" />Give an author access</h3></div>
            <form className="card-body pp-form" onSubmit={(e) => { e.preventDefault(); void act(async () => { await teamApi.assign(id, author.trim(), authorRole); setAuthor(''); }, 'Access given'); }}>
              <p>They get access straight away. Authors only see projects they own or are given access to.</p>
              <PersonPicker role="author" value={author} onChange={setAuthor} placeholder="Author's username" />
              <select className="select" value={authorRole} onChange={(e) => setAuthorRole(e.target.value as ProjectRole)} aria-label="Access level">{SHARE_ROLES.map((r) => <option key={r} value={r}>{PROJECT_LABEL[r]}</option>)}</select>
              <p className="pp-note">{ROLE_HELP[authorRole]}</p>
              <div><button className="btn primary" disabled={!author.trim()} data-testid="assign-author"><Icon name="invite" size={16} />Give access</button></div>
            </form>
          </section>
          {isOwner ? (
            <section className="card" aria-labelledby="ps-pm-h">
              <div className="card-head"><h3 id="ps-pm-h"><Icon name="shield" />Add a Project Manager</h3></div>
              <form className="card-body pp-form" onSubmit={(e) => { e.preventDefault(); void act(async () => { await teamApi.assign(id, manager.trim(), 'manager'); setManager(''); }, 'Project Manager added'); }}>
                <p>A Project Manager reviews this project's work, assigns authors and approves release requests.</p>
                <PersonPicker role="project_manager" value={manager} onChange={setManager} placeholder="Project Manager's username" />
                <p className="pp-note">{ROLE_HELP.manager}</p>
                <div><button className="btn primary" disabled={!manager.trim()} data-testid="assign-manager"><Icon name="shield" size={16} />Add Project Manager</button></div>
              </form>
            </section>
          ) : null}
        </div>
      ) : <Callout>Only the project's owner or its Project Manager can change who has access.</Callout>}
      {access ? <ConfirmModal title={`Give ${access.name} ${PROJECT_LABEL[access.role]} access?`} icon="users" tone="info" confirmLabel="Change access" onClose={() => setAccess(null)} onConfirm={() => { const a = access; setAccess(null); void act(() => workspaceApi.setMemberRole(id, a.userId, a.role), 'Access changed'); }} body="The change applies at once." /> : null}
      {remove ? <ConfirmModal title={`Remove ${remove.name}?`} danger icon="trash" confirmLabel="Remove" onClose={() => setRemove(null)} body="They lose access to this project immediately." onConfirm={() => { const r = remove; setRemove(null); void act(() => workspaceApi.removeMember(id, r.userId), 'Removed from the project'); }} /> : null}
    </div>
  );
}

function ProjectActivity() {
  const { id } = useProject();
  const [days, setDays] = useState(7);
  const rep = useAsync(() => teamApi.projectActivity(id, days), [id, days]);
  if (rep.loading && !rep.data) return <Loading />;
  if (rep.error || !rep.data) return <Callout tone="danger" title="The activity could not be read">{rep.error}</Callout>;
  return (
    <section className="card" aria-labelledby="ps-act-h">
      <div className="card-head"><h3 id="ps-act-h"><Icon name="activity" />Team activity<span className="faint">Who is working on this project, from its audit log.</span></h3>
        <select className="select pp-window" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Time window"><option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select>
      </div>
      <div className="card-body"><ActivityView report={rep.data} single /></div>
    </section>
  );
}

function Danger() {
  const { id, can, summary } = useProject();
  const nav = useNavigate();
  const toast = useUi((s) => s.toast);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  if (!may(can, 'project.delete')) return <Callout tone="warning">Only an owner can delete the project.</Callout>;
  const del = async () => {
    setBusy(true);
    try { await workspaceApi.deleteProject(id, summary.project.name); toast('Project deleted', 'success'); nav('/workspace'); }
    catch (e) { toast(errText(e), 'error'); setBusy(false); }
  };
  return (
    <section className="card pp-danger pp-narrow" aria-labelledby="ps-del-h">
      <div className="card-head"><h3 id="ps-del-h"><Icon name="alert" />Delete this project</h3></div>
      <div className="card-body pp-form">
        <p className="pp-lead">Removes the project and all {summary.dataModules.total} data modules, its publication, settings and built PDFs from the server. This cannot be undone.</p>
        <Field label={`Type “${summary.project.name}” to confirm`}><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Confirm project name" /></Field>
      </div>
      <div className="card-foot"><button className="btn danger solid" disabled={typed !== summary.project.name || busy} aria-busy={busy || undefined} onClick={del}><Icon name="trash" size={16} />Delete project</button></div>
    </section>
  );
}

function Publishing() {
  const { role, can, summary } = useProject();
  if (summary.project.format === 'jsg') return <Navigate to={`/projects/${summary.project.id}/settings/general`} replace />;
  return <>{!may(can, 'settings.write') ? <div className="pp-gap"><Callout tone="warning">You have {role} access: settings are read-only.</Callout></div> : null}<PublishSettings /></>;
}

export function ProjectSettingsPage() {
  const { role, can, summary } = useProject();
  const { pathname } = useLocation();
  const manages = may(can, 'members.manage');
  // the Publishing settings are those of the JSS and S1000D books; a JSG handbook or parts list takes everything from its own document (owner, 2026-12-07)
  const jsg = summary.project.format === 'jsg';
  const tabs = [
    { to: 'general', label: 'General' }, ...(summary.project.format === 's1000d' ? [{ to: 's1000d', label: 'S1000D' }] : []), ...(jsg ? [] : [{ to: 'publishing', label: 'Publishing' }]), { to: 'team', label: 'Team' },
    ...(manages ? [{ to: 'activity', label: 'Activity' }] : []), ...(may(can, 'access.manage') ? [{ to: 'access', label: 'Access' }] : []), { to: 'danger', label: 'Danger zone' },
  ];
  const on = (to: string) => new RegExp(`/settings/${to}(/|$)`).test(pathname);
  // React Router 7: a relative link drawn by a SPLAT route (this page is settings/*, and the sns/* and * redirects below) resolves from the WHOLE
  // address ("publishing" on /settings/general would be /settings/general/publishing), so those name the full address; the index and leaf
  // redirects resolve as before and stay relative
  const base = `/projects/${summary.project.id}/settings`;
  return (
    <div className="v2-page pp">
      <PageHeader icon="settings" title="Project settings" sub="Everything about this project that is not authoring."
        stats={[{ label: 'Members', value: summary.members }, { label: 'Type', value: formatLabel(summary.project) }, { label: 'Your access', value: PROJECT_LABEL[role], tone: 'accent' }]} />
      {/* the mockup's tab row (.tabs / .tab, the selected one underlined); each tab is an address */}
      <div className="tabs pp-tabs" role="tablist" aria-label="Project settings sections" onKeyDown={tablistKeys}>{tabs.map((t) => <Link key={t.to} to={`${base}/${t.to}`} role="tab" aria-selected={on(t.to)} className="tab">{t.label}</Link>)}</div>
      <Routes>
        <Route index element={<Navigate to="general" replace />} />
        <Route path="general" element={<General />} />
        <Route path="s1000d" element={<S1000dConfig />} />
        <Route path="publishing" element={<Publishing />} />
        {/* the Brand pack tab and the second SNS tab were removed (2026-11-26): the reference logos are the default, and the project's SNS lives under S1000D > SNS; old links land there */}
        <Route path="brand" element={<Navigate to="../publishing" replace />} />
        <Route path="sns/*" element={<Navigate to={`${base}/s1000d`} replace />} />
        <Route path="team" element={<Team />} />
        {manages ? <Route path="activity" element={<ProjectActivity />} /> : null}
        {may(can, 'access.manage') ? <Route path="access" element={<ProjectAccessPanel projectId={summary.project.id} />} /> : null}
        <Route path="members" element={<Navigate to="../team" replace />} />
        <Route path="danger" element={<Danger />} />
        <Route path="*" element={<Navigate to={`${base}/general`} replace />} />
      </Routes>
    </div>
  );
}
