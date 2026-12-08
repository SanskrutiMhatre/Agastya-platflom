// The Data Module Manager of an S1000D project: modules with their labels and SNS structures, ICN numbers from the hierarchy, the
// procedural data module template, and the project's additional publications (services/dmManager, icn, procedTemplate, publications).

import fs from 'fs';
import path from 'path';
import type { Express, Request, RequestHandler } from 'express';
import { requireProject, audit } from '../context';
import { wrap, param, bad, notFound, HttpError } from '../services/http';
import { diskUpload, discard, uploadedBytes, tooLarge } from '../services/uploads';
import { svgProblem } from '../services/assets';
import { listGraphics, placeGraphic } from '../services/graphics';
import { isS1000dProject } from '../services/projects';
import { versionGuard } from '../services/versionGuard';
import * as M from '../services/dmManager';
import * as P from '../services/publications';
import { checkIcn, icnHolder, icnParts, listReserved, nextIcn, picturesStored, releaseIcns, reserveIcns, setIcnTitle } from '../services/icn';
import { readTemplate, writeTemplate } from '../services/procedTemplate';
import * as publisher from '../services/publisher';
import { readMark } from '../services/watermarkMark';
import { candidates, canReadAs, composeStored, referenceActor } from '../services/pmNested';
import * as jobs from '../services/jobs';

/** Who asks, and for which project, on a request the project guard has let through. */
const who = (req: Request) => req as Request & { auth: { user: { id: string; username: string; role: string; fullName?: string; full_name?: string } }; project: { id: string; role: string } };
/** The same person as the SNS and ICN rules know them: a Project Manager, owner or administrator manages every structure and reservation. */
export const actorFor = (req: Request): M.Actor => { const { auth: { user }, project } = who(req); return { id: user.id, name: user.fullName ?? user.full_name ?? user.username, manage: user.role === 'admin' || project.role === 'owner' || project.role === 'manager' }; };

export function registerDmManagerRoutes(app: Express): void {
  const upload = diskUpload({ files: 1 });
  const batch = diskUpload({ files: 100 });
  const many: RequestHandler = (req, res, next) => batch.array('files', 100)(req, res, (err: unknown) => (err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE' ? res.status(413).json(tooLarge()) : next(err)));
  const base = '/api/projects/:id';
  const view = (min: string, cap = 'project.read'): RequestHandler => requireProject(min, { from: 'param', cap });
  const s1000d: RequestHandler = (req, res, next) => (isS1000dProject(who(req).project.id) ? next() : res.status(400).json({ error: 'This is for S1000D projects.', code: 'NOT_S1000D' }));
  const log = (req: Request, action: string, meta?: unknown) => { const { auth: { user }, project } = who(req); audit({ actorId: user.id, actorUsername: user.username, action, projectId: project.id, targetType: 'project', targetId: project.id, meta }); };
  const one: RequestHandler = (req, res, next) => upload.single('file')(req, res, (err: unknown) => (err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE' ? res.status(413).json(tooLarge()) : next(err)));

  // ── data modules, labels, SNS structures ───────────────────────────────
  app.get(`${base}/dm-manager`, view('viewer'), s1000d, wrap((req, res) => { res.json(M.overview(req.project.id, actorFor(req))); }));
  app.post(`${base}/dm-labels`, view('editor', 'dm.write'), s1000d, wrap((req, res) => { const label = M.createLabel(req.project.id, req.body ?? {}); log(req, 'dm.label.created', { name: label.name }); res.status(201).json({ label }); }));
  app.patch(`${base}/dm-labels/:labelId`, view('editor', 'dm.write'), s1000d, wrap((req, res) => { const label = M.updateLabel(req.project.id, param(req, 'labelId'), req.body ?? {}); log(req, 'dm.label.updated', { name: label.name }); res.json({ label }); }));
  app.delete(`${base}/dm-labels/:labelId`, view('editor', 'dm.write'), s1000d, wrap((req, res) => { M.deleteLabel(req.project.id, param(req, 'labelId')); log(req, 'dm.label.deleted', { label: param(req, 'labelId') }); res.json({ ok: true }); }));
  app.post(`${base}/dm-assign`, view('editor', 'dm.write'), s1000d, wrap((req, res) => { const out = M.assign(req.project.id, req.body ?? {}, actorFor(req)); log(req, 'dm.assigned', { modules: out.changed }); res.json(out); }));
  // SNS structures: an author makes and changes their own; the shared ones are the Project Manager's (services/dmManager.ts decides)
  app.post(`${base}/sns-sets`, view('editor', 'dm.write'), s1000d, wrap((req, res) => { const set = M.createSet(req.project.id, req.body ?? {}, actorFor(req)); const dry = req.body?.dryRun === true; if (!dry) log(req, 'sns.set.created', { name: set.name, entries: set.nodes.length }); res.status(dry ? 200 : 201).json({ set }); }));
  app.patch(`${base}/sns-sets/:setId`, view('editor', 'dm.write'), s1000d, wrap((req, res) => { const set = M.updateSet(req.project.id, param(req, 'setId'), req.body ?? {}, actorFor(req)); if (req.body?.dryRun !== true) log(req, 'sns.set.updated', { name: set.name, entries: set.nodes.length }); res.json({ set }); }));
  app.delete(`${base}/sns-sets/:setId`, view('editor', 'dm.write'), s1000d, wrap((req, res) => { M.deleteSet(req.project.id, param(req, 'setId'), actorFor(req)); log(req, 'sns.set.deleted', { set: param(req, 'setId') }); res.json({ ok: true }); }));

  // ── ICN from the hierarchy ─────────────────────────────────────────────
  app.get(`${base}/icn/next`, view('viewer'), s1000d, wrap((req, res) => { res.json(nextIcn(req.project.id, icnParts(req.query as Record<string, unknown>))); }));
  app.get(`${base}/icn/check`, view('viewer'), s1000d, wrap((req, res) => { res.json(checkIcn(req.project.id, req.query.icn)); }));
  app.post(`${base}/icn`, view('editor', 'graphics.write'), one, s1000d, wrap((req, res) => {
    const file = req.file;
    try {
      if (!file) throw bad('Choose the picture for this ICN.');
      const ext = path.extname(file.originalname).toLowerCase();
      if (ext === '.svg') { const why = svgProblem(uploadedBytes(file).toString('utf8').slice(0, 8 * 1024 * 1024)); if (why) throw bad(`SVG refused - ${why}.`, 'UNSAFE_SVG'); }
      // an ICN the author wrote (checked against the S1000D form), or the next one generated from the parts
      let icn: string;
      if (req.body?.icn) {
        const c = checkIcn(req.project.id, req.body.icn);
        if (c.problem) throw bad(c.problem, 'BAD_ICN');
        icn = c.icn;
      } else icn = nextIcn(req.project.id, icnParts(req.body ?? {})).icn;
      const holder = icnHolder(req.project.id, icn);
      if (holder) throw new HttpError(409, `${icn} is already used by a graphic of this project (${holder}).`, 'DUPLICATE');
      const place = placeGraphic(req.project.id, `${icn}${ext}`, 'icn');
      if (fs.existsSync(place.abs)) throw new HttpError(409, `${icn} is already used by a graphic of this project (${place.name}).`, 'DUPLICATE');
      fs.copyFileSync(String(file.path), place.abs);
      picturesStored(req.project.id, [place.name], req.body?.symbol === 'true', { [place.name.replace(/\.[^.]+$/, '').toLowerCase()]: String(req.body?.title ?? '') });
      log(req, 'graphics.added', { files: [place.name] });
      res.status(201).json({ icn, name: place.name, graphics: listGraphics(req.project.id).length });
    } finally { discard(file ? [file] : []); }
  }));

  // several pictures at once, each numbered (the "Add graphics" upload of an S1000D project). All are checked before any is stored.
  app.post(`${base}/icn/batch`, view('editor', 'graphics.write'), many, s1000d, wrap((req, res) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    try {
      if (!files.length) throw bad('No files uploaded.');
      const parts = icnParts(req.body ?? {});
      const symbol = req.body?.symbol === 'true';
      const problems: string[] = [];
      const named = new Set<string>();
      for (const f of files) {
        const ext = path.extname(f.originalname).toLowerCase();
        if (!/^\.(png|jpe?g|gif|svg|bmp|webp)$/.test(ext)) { problems.push(`${f.originalname}: not a picture the platform numbers (PNG, JPEG, GIF, SVG, BMP, WebP).`); continue; }
        if (ext === '.svg') { const why = svgProblem(uploadedBytes(f).toString('utf8').slice(0, 8 * 1024 * 1024)); if (why) problems.push(`${f.originalname}: SVG refused - ${why}.`); }
        if (/^ICN-/i.test(f.originalname)) {
          const c = checkIcn(req.project.id, f.originalname.replace(/\.[^.]+$/, ''));
          if (c.problem) problems.push(`${f.originalname}: ${c.problem}`);
          else if (c.usedBy || named.has(c.icn)) problems.push(`${f.originalname}: its ICN is already used${c.usedBy ? ` by ${c.usedBy}` : ' by another of these files'}.`);
          named.add(c.icn);
        }
      }
      if (problems.length) throw new HttpError(400, 'Nothing was added.', 'GRAPHICS_REFUSED', { problems });
      const added: Array<{ file: string; icn: string; name: string }> = [];
      // one title per file, in the order of the files (a JSON list; a file without one has none)
      let titles: unknown[] = [];
      try { const t = JSON.parse(String(req.body?.titles ?? '[]')); if (Array.isArray(t)) titles = t; } catch { /* no titles */ }
      for (const [i, f] of files.entries()) {
        // a file already named as an ICN keeps its (checked) name; every other gets the next number, which the file just stored takes out of play
        const icn = /^ICN-/i.test(f.originalname) ? f.originalname.replace(/\.[^.]+$/, '').toUpperCase() : nextIcn(req.project.id, parts).icn;
        const place = placeGraphic(req.project.id, `${icn}${path.extname(f.originalname).toLowerCase()}`, 'icn');
        fs.copyFileSync(String(f.path), place.abs);
        picturesStored(req.project.id, [place.name], symbol, { [place.name.replace(/\.[^.]+$/, '').toLowerCase()]: String(titles[i] ?? '') });
        added.push({ file: f.originalname, icn, name: place.name });
      }
      log(req, 'graphics.added', { files: added.map((a) => a.name) });
      res.status(201).json({ added });
    } finally { discard(files); }
  }));

  // numbers set aside for pictures still to come: made from a place in an SNS structure, listed, released
  app.get(`${base}/icn/reserved`, view('viewer'), s1000d, wrap((req, res) => { const me = actorFor(req); res.json({ reserved: listReserved(req.project.id).map((r) => ({ ...r, releasable: me.manage || r.byId === me.id })) }); }));
  app.post(`${base}/icn/reserve`, view('editor', 'graphics.write'), s1000d, wrap((req, res) => {
    const me = actorFor(req);
    const setId = String(req.body?.setId ?? '');
    if (setId) M.assertSnsSet(req.project.id, setId, me);
    const made = reserveIcns(req.project.id, icnParts(req.body?.parts ?? {}), req.body?.quantity, { setId, path: String(req.body?.path ?? ''), note: String(req.body?.note ?? '').trim(), titles: Array.isArray(req.body?.titles) ? (req.body.titles as unknown[]).slice(0, 100).map((t) => String(t ?? '')) : [] }, me);
    log(req, 'icn.reserved', { count: made.length, first: made[0].icn });
    res.status(201).json({ reserved: made });
  }));
  app.post(`${base}/icn/release`, view('editor', 'graphics.write'), s1000d, wrap((req, res) => {
    const icns = Array.isArray(req.body?.icns) ? (req.body.icns as unknown[]).map(String) : [];
    const released = releaseIcns(req.project.id, icns, actorFor(req));
    log(req, 'icn.released', { count: released });
    res.json({ released });
  }));

  app.post(`${base}/icn/title`, view('editor', 'graphics.write'), s1000d, wrap((req, res) => {
    const made = setIcnTitle(req.project.id, String(req.body?.icn ?? ''), req.body?.title, actorFor(req));
    log(req, 'icn.titled', { icn: made.icn, cleared: !made.title });
    res.json(made);
  }));

  // ── the procedural data module template ────────────────────────────────
  app.get(`${base}/proced-template`, view('viewer'), s1000d, wrap((req, res) => { res.json({ template: readTemplate(req.project.id) }); }));
  app.put(`${base}/proced-template`, view('manager', 'config.write'), s1000d, wrap((req, res) => {
    const template = writeTemplate(req.project.id, req.body?.template ?? null);
    log(req, 'proced.template.saved', { reset: !template });
    res.json({ template });
  }));

  // ── publications ───────────────────────────────────────────────────────
  app.get(`${base}/publications`, view('viewer'), s1000d, wrap((req, res) => { res.json({ publications: P.listPublications(req.project.id) }); }));
  // publication references (<pmRef>): what the publication named may refer to, and where each of its references leads
  app.get(`${base}/publication-refs`, view('viewer'), s1000d, wrap((req, res) => {
    const pubId = String(req.query.publication ?? P.MAIN_PUB);
    const canRead = canReadAs(req.auth.user.id, req.project.id);
    const stored = composeStored(req.project.id, pubId, canRead);
    res.json({ candidates: candidates(req.project.id, pubId, canRead), references: stored?.statuses ?? [] });
  }));
  app.get(`${base}/publications/:pubId`, view('viewer'), s1000d, wrap((req, res) => { res.json(P.readPublication(req.project.id, param(req, 'pubId'))); }));
  app.post(`${base}/publications`, view('editor', 'pm.write'), one, s1000d, wrap((req, res) => {
    try {
      const id = P.createPublication(req.project.id, req.body ?? {}, req.file ? uploadedBytes(req.file).toString('utf8') : undefined);
      log(req, req.file ? 'publication.imported' : 'publication.created', { publication: id });
      res.status(201).json({ id });
    } finally { discard(req.file ? [req.file] : []); }
  }));
  app.put(`${base}/publications/:pubId`, view('editor', 'pm.write'), s1000d, versionGuard('publication'), wrap((req, res) => { const out = P.updatePublication(req.project.id, param(req, 'pubId'), { ...(req.body ?? {}), baseHash: res.locals.baseHash }); log(req, 'publication.updated', { publication: param(req, 'pubId') }); res.json(out); }));
  app.delete(`${base}/publications/:pubId`, view('editor', 'pm.write'), s1000d, wrap((req, res) => { P.deletePublication(req.project.id, param(req, 'pubId')); log(req, 'publication.deleted', { publication: param(req, 'pubId') }); res.json({ ok: true }); }));
  app.post(`${base}/publications/:pubId/main`, view('manager', 'config.write'), s1000d, wrap((req, res) => { const out = P.makeMain(req.project.id, param(req, 'pubId')); log(req, 'publication.made-main', { publication: param(req, 'pubId'), previous: out.previous }); res.json(out); }));
  app.get(`${base}/publications/:pubId/xml`, view('viewer'), s1000d, wrap((req, res) => {
    const file = P.publicationFile(req.project.id, param(req, 'pubId'));
    const m = P.readPublication(req.project.id, param(req, 'pubId')).meta;
    res.type('application/xml').attachment(`PMC-${m.modelIdentCode}-${m.pmIssuer}-${m.pmNumber}-${m.pmVolume}.xml`).send(fs.readFileSync(file, 'utf8'));
  }));
  app.post(`${base}/publications/:pubId/build`, view('reviewer', 'publish.build'), s1000d, wrap(async (req, res) => {
    const pubId = param(req, 'pubId');
    P.buildInputs(req.project.id, pubId);                                  // refused here, before a job is queued
    const watermark = readMark(req.body?.watermark);
    const out = await jobs.run<publisher.PublicationBuildResult>({ kind: 'publication-set', projectId: req.project.id, params: { publication: pubId, watermark, ...referenceActor(req.project.id, pubId, req.auth.user.id) }, actor: { id: req.auth.user.id, username: req.auth.user.username } });
    log(req, 'publication.built', { publication: pubId, mark: out.mark, watermark: out.watermark });
    res.status(201).json({ totalMs: out.totalMs, mark: out.mark, watermark: out.watermark });
  }));
  app.get(`${base}/publications/:pubId/pdf`, view('viewer'), s1000d, wrap((req, res) => {
    P.publicationFile(req.project.id, param(req, 'pubId'));
    const pdf = P.publicationPdf(req.project.id, param(req, 'pubId'));
    if (!fs.existsSync(pdf)) throw notFound('This publication has not been built yet.');
    res.type('application/pdf');
    if (req.query.download === '1') res.attachment('publication.pdf');
    res.sendFile(pdf);
  }));
}
