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
import { checkIcn, icnHolder, icnParts, nextIcn } from '../services/icn';
import { readTemplate, writeTemplate } from '../services/procedTemplate';
import * as publisher from '../services/publisher';
import * as jobs from '../services/jobs';

/** Who asks, and for which project, on a request the project guard has let through. */
const who = (req: Request) => req as Request & { auth: { user: { id: string; username: string } }; project: { id: string } };

export function registerDmManagerRoutes(app: Express): void {
  const upload = diskUpload({ files: 1 });
  const base = '/api/projects/:id';
  const view = (min: string, cap = 'project.read'): RequestHandler => requireProject(min, { from: 'param', cap });
  const s1000d: RequestHandler = (req, res, next) => (isS1000dProject(who(req).project.id) ? next() : res.status(400).json({ error: 'This is for S1000D projects.', code: 'NOT_S1000D' }));
  const log = (req: Request, action: string, meta?: unknown) => { const { auth: { user }, project } = who(req); audit({ actorId: user.id, actorUsername: user.username, action, projectId: project.id, targetType: 'project', targetId: project.id, meta }); };
  const one: RequestHandler = (req, res, next) => upload.single('file')(req, res, (err: unknown) => (err && (err as { code?: string }).code === 'LIMIT_FILE_SIZE' ? res.status(413).json(tooLarge()) : next(err)));

  // ── data modules, labels, SNS structures ───────────────────────────────
  app.get(`${base}/dm-manager`, view('viewer'), s1000d, wrap((req, res) => { res.json(M.overview(req.project.id)); }));
  app.post(`${base}/dm-labels`, view('editor', 'dm.write'), s1000d, wrap((req, res) => { const label = M.createLabel(req.project.id, req.body ?? {}); log(req, 'dm.label.created', { name: label.name }); res.status(201).json({ label }); }));
  app.patch(`${base}/dm-labels/:labelId`, view('editor', 'dm.write'), s1000d, wrap((req, res) => { const label = M.updateLabel(req.project.id, param(req, 'labelId'), req.body ?? {}); log(req, 'dm.label.updated', { name: label.name }); res.json({ label }); }));
  app.delete(`${base}/dm-labels/:labelId`, view('editor', 'dm.write'), s1000d, wrap((req, res) => { M.deleteLabel(req.project.id, param(req, 'labelId')); log(req, 'dm.label.deleted', { label: param(req, 'labelId') }); res.json({ ok: true }); }));
  app.post(`${base}/dm-assign`, view('editor', 'dm.write'), s1000d, wrap((req, res) => { const out = M.assign(req.project.id, req.body ?? {}); log(req, 'dm.assigned', { modules: out.changed }); res.json(out); }));
  app.post(`${base}/sns-sets`, view('manager', 'config.write'), s1000d, wrap((req, res) => { const set = M.createSet(req.project.id, req.body ?? {}); const dry = req.body?.dryRun === true; if (!dry) log(req, 'sns.set.created', { name: set.name, entries: set.nodes.length }); res.status(dry ? 200 : 201).json({ set }); }));
  app.patch(`${base}/sns-sets/:setId`, view('manager', 'config.write'), s1000d, wrap((req, res) => { const set = M.updateSet(req.project.id, param(req, 'setId'), req.body ?? {}); if (req.body?.dryRun !== true) log(req, 'sns.set.updated', { name: set.name, entries: set.nodes.length }); res.json({ set }); }));
  app.delete(`${base}/sns-sets/:setId`, view('manager', 'config.write'), s1000d, wrap((req, res) => { M.deleteSet(req.project.id, param(req, 'setId')); log(req, 'sns.set.deleted', { set: param(req, 'setId') }); res.json({ ok: true }); }));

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
      log(req, 'graphics.added', { files: [place.name] });
      res.status(201).json({ icn, name: place.name, graphics: listGraphics(req.project.id).length });
    } finally { discard(file ? [file] : []); }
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
    const out = await jobs.run<publisher.PublicationBuildResult>({ kind: 'publication-set', projectId: req.project.id, params: { publication: pubId }, actor: { id: req.auth.user.id, username: req.auth.user.username } });
    log(req, 'publication.built', { publication: pubId });
    res.status(201).json({ totalMs: out.totalMs });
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
