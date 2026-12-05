// JSG authoring and publishing (Joint Services Guide: User Handbook, Illustrated Spare Parts List).
//
//   GET  /api/jsg/types                    the document types of the JSG stencils, and which are built
//   GET  /api/jsg/schema                   the XSD itself
//   GET  /api/projects/:id/jsg             the project's JSG document (XML), its type and a fresh validation report   (viewer)
//   PUT  /api/projects/:id/jsg             save the XML { xml, baseHash } (baseHash mandatory, WP-11) - malformed refused, schema-invalid kept as a draft   (editor)
//   POST /api/projects/:id/jsg/validate    check { xml? } (default: the saved document)   (viewer)
//   POST /api/projects/:id/jsg/build       build the PDF with the JSG engine   (reviewer)
//   POST /api/projects/:id/jsg/preview     the editor's Quick preview: the saved document as a draft PDF (not the document's PDF)   (reviewer)
//   GET  /api/projects/:id/jsg/pdf         the last PDF built   (viewer)
//   POST /api/projects/:id/jsg/import-docx  a Word file (multipart `file`) in the JSG User Handbook or ISPL format -> replaces the document, copies its pictures   (editor)
//
// These routes are the JSG document surface. WP-15 (PUB-011): a JSG document is released through the shared release routes
// (POST /api/projects/:id/release, approve, reject), gated by the JSG publish check; GET /jsg/pdf says in X-Release-State and X-Pdf-Stale
// whether the file still matches the document and its release. The shared S1000D / JSS publish route refuses a JSG project (409 JSG_DOCUMENT).

import fs from 'fs';
import path from 'path';
import type { Express } from 'express';
import { requireAuth, requireProject, audit, projectDirFor } from '../context';
import { wrap, bad, notFound } from '../services/http';
import { readProjectJson } from '../services/projects';
import { JSG_TYPES, jsgTypeById } from '../services/jsg/registry';
import { JSG_XSD, isJsgProject, jsgTypeOfProject, readSource, writeSource, validateJsg, sourceHistory, sourceRevision, sourceRel } from '../services/jsg/service';
import { versionGuard } from '../services/versionGuard';
import { registerOneFileDocumentRoutes, actorOf } from './documentHistory';
import { PDF_NAME, lastJsgBuildState, type JsgBuild } from '../services/jsg/engine';
import { releaseStateOf } from '../services/release';
import * as jobs from '../services/jobs';
import { importDocx } from '../services/jsg/docx';
import { importIsplDocx } from '../services/jsg/docx-ispl';
import { diskUpload, discard, tooLarge } from '../services/uploads';
import { readPreviewPart } from '../services/previewPart';
import { markFor, readMark } from '../services/watermarkMark';

export function registerJsgRoutes(app: Express): void {
  app.get('/api/jsg/types', requireAuth(), wrap((_req, res) => {
    res.json({ types: JSG_TYPES.map((t) => ({ id: t.id, label: t.label, stencil: t.stencil, ready: t.ready, notReady: t.notReady })) });
  }));
  app.get('/api/jsg/schema', requireAuth(), wrap((_req, res) => { res.type('application/xml').send(fs.readFileSync(JSG_XSD, 'utf8')); }));

  const base = '/api/projects/:id/jsg';
  const log = (req: any, action: string, meta?: unknown): void => audit({ actorId: req.auth.user.id, actorUsername: req.auth.user.username, action, projectId: req.project.id, targetType: 'project', targetId: req.project.id, meta });
  const needJsg = (req: any): void => { if (!isJsgProject(req.project.id)) throw notFound('This project is not a JSG document project.'); };

  app.get(base, requireProject('viewer', { from: 'param', cap: 'project.read' }), wrap(async (req, res) => {
    needJsg(req);
    const { xml, hash } = readSource(req.project.id);
    const type = jsgTypeOfProject(req.project.id);
    res.json({ docType: type?.id ?? null, label: type?.label ?? null, stencil: type?.stencil ?? null, xml, hash, report: await validateJsg(xml) });
  }));

  app.put(base, requireProject('editor', { from: 'param', cap: 'dm.write' }), versionGuard('JSG document'), wrap(async (req, res) => {
    needJsg(req);
    const xml = req.body?.xml;
    if (typeof xml !== 'string') throw bad('Send the document as { "xml": "..." }.', 'BAD_BODY');
    const out = await writeSource(req.project.id, xml, res.locals.baseHash, actorOf(req));
    log(req, 'jsg.saved', { bytes: Buffer.byteLength(xml), errors: out.report.errors, warnings: out.report.warnings });
    res.json(out);
  }));

  // WP-11: the document's history (restore a previous save) and its check-outs by section, plate or appendix (decision D22)
  registerOneFileDocumentRoutes(app, {
    base, what: 'JSG document', auditPrefix: 'jsg', need: needJsg, rel: sourceRel, history: sourceHistory, revision: sourceRevision,
    save: async (req, projectId, xml, baseHash, reason) => { const o = await writeSource(projectId, xml, baseHash, actorOf(req), reason); return { hash: o.hash, ...(o.merged ? { merged: true, xml: o.xml } : {}) }; },
  });

  app.post(`${base}/validate`, requireProject('viewer', { from: 'param', cap: 'project.read' }), wrap(async (req, res) => {
    needJsg(req);
    const xml = typeof req.body?.xml === 'string' ? req.body.xml : readSource(req.project.id).xml;
    res.json(await validateJsg(xml));
  }));

  app.post(`${base}/build`, requireProject('reviewer', { from: 'param', cap: 'publish.build' }), wrap(async (req, res) => {
    needJsg(req);
    // WP-14: the JSG build is a job in a worker process, like every other build (the same runner for all three formats, PUB-027)
    const watermark = readMark(req.body?.watermark);
    const s = jobs.submit({ kind: 'jsg', projectId: req.project.id, params: { watermark }, actor: actorOf(req) });
    const out = await s.done as JsgBuild;
    log(req, 'jsg.built', { ms: out.totalMs, released: out.released, mark: out.mark, watermark: out.watermark });
    // WP-15 (PUB-011): the answer says what the PDF claims (released or NOT RELEASED) and carries the build report, as the S1000D / JSS build does
    res.set('X-Job-Id', s.id).json({
      ok: true, totalMs: out.totalMs, bytes: fs.statSync(out.pdf).size, warnings: out.warnings, releaseLabel: out.releaseLabel, released: out.released, warmFop: out.warmFop, mark: out.mark, watermark: out.watermark,
      pdfUrl: `/api/projects/${req.project.id}/jsg/pdf`, jobId: s.id, report: jobs.buildReport(req.project.id, s.id),
    });
  }));

  // The editor's Quick preview: the saved document built by the JSG engine as a draft beside the document's PDF (a job in the build lane).
  // Nothing is published: never released, no build state, no reload of the PDF views, not in the publication history.
  app.post(`${base}/preview`, requireProject('reviewer', { from: 'param', cap: 'publish.preview' }), wrap(async (req, res) => {
    needJsg(req);
    const part = readPreviewPart(req.body?.part);          // one module, the one the author is in; none: the whole document
    const watermark = readMark(req.body?.watermark);
    const out = await jobs.run<JsgBuild & { jobId?: string }>({ kind: 'jsg-preview', projectId: req.project.id, params: { watermark, ...(part ? { part } : {}) }, actor: actorOf(req) });
    res.set('X-Build-Ms', String(out.totalMs ?? '')).set('X-Job-Id', String(out.jobId ?? ''));
    res.type('application/pdf').sendFile(out.pdf);
  }));

  app.get(`${base}/pdf`, requireProject('viewer', { from: 'param', cap: 'project.read' }), wrap((req, res) => {
    needJsg(req);
    const abs = path.join(projectDirFor(req.project.id), PDF_NAME);
    if (!fs.existsSync(abs)) throw notFound('This document has not been built yet.');
    // WP-15 (PUB-011): whether the file still says the right thing: built from this content and for this release state (built before an approval, it says NOT RELEASED)
    const st = releaseStateOf(req.project.id, { reuse: true }); const built = lastJsgBuildState(req.project.id);
    const stale = !built || built.fingerprint !== st.fingerprint || built.released !== st.released;
    const released = !!built?.released && !stale;
    const name = `${(readProjectJson(req.project.id).name || req.project.id).replace(/[^\w.\- ]/g, '_')}${released ? '' : ' (NOT RELEASED)'}.pdf`;
    res.set('X-Release-State', released ? 'released' : 'not-released').set('X-Pdf-Stale', stale ? '1' : '0');
    res.type('application/pdf');
    if (req.query.download === '1') res.attachment(name);
    res.sendFile(abs);
  }));

  // WP-15 (PUB-011): the copy to hand out, as GET /publish/download does for the other formats: rebuilt first (as a job) when the file on disk no
  // longer says the right thing - built from older content, or before an approval (it then carries NOT RELEASED) - so after approval it is the
  // clean released copy, and until then it always carries the watermark.
  app.get(`${base}/pdf/download`, requireProject('reviewer', { from: 'param', cap: 'publish.build' }), wrap(async (req, res) => {
    needJsg(req);
    const abs = path.join(projectDirFor(req.project.id), PDF_NAME);
    const st = releaseStateOf(req.project.id); const built = lastJsgBuildState(req.project.id);
    const mark = markFor(readProjectJson(req.project.id), readMark(req.query.watermark));
    if (!fs.existsSync(abs) || !built || built.fingerprint !== st.fingerprint || built.released !== st.released || (built.mark ?? 'auto') !== mark) {
      await jobs.run<JsgBuild>({ kind: 'jsg', projectId: req.project.id, params: { watermark: mark }, actor: actorOf(req) });
    }
    const name = `${(readProjectJson(req.project.id).name || req.project.id).replace(/[^\w.\- ]/g, '_')}${st.released ? '' : ' (NOT RELEASED)'}.pdf`;
    log(req, 'jsg.downloaded', { released: st.released, mark });
    res.set('X-Release-State', st.released ? 'released' : 'not-released');
    res.type('application/pdf').attachment(name).sendFile(abs);
  }));

  // Import from Word: the filled handbook's styles are read (docx.ts), its pictures go to the project's Media folder, and the document is replaced (the old one is kept as a .bak beside it).
  const wordUpload = diskUpload({ files: 1 });
  app.post(`${base}/import-docx`, requireProject('editor', { from: 'param', cap: 'dm.write' }), (req, res, next) => wordUpload.single('file')(req, res, (err: unknown) => {
    if (!err) return next();
    return (err as { code?: string }).code === 'LIMIT_FILE_SIZE' ? res.status(413).json(tooLarge()) : next(err);
  }), wrap(async (req, res) => {
    needJsg(req);
    const file = (req as any).file as { path: string; originalname: string } | undefined;
    try {
      if (!file) throw bad('Send the Word file as the form field "file".', 'NO_FILE');
      const kind = jsgTypeOfProject(req.project.id)?.id;
      if (kind !== 'uhb' && kind !== 'ispl') throw bad('Only a User Handbook or an Illustrated Spare Parts List can be imported from Word.', 'IMPORT_TYPE');
      if (!/\.docx$/i.test(file.originalname)) throw bad('This is not a Word document (.docx). Save the file as .docx in Word first.', 'NOT_DOCX');
      let out;
      try { out = await (kind === 'ispl' ? importIsplDocx : importDocx)(file.path, { projectDir: projectDirFor(req.project.id) }); }
      catch (e) { throw bad(`This Word file could not be read: ${(e as Error).message}`, 'DOCX_UNREADABLE'); }
      const dir = projectDirFor(req.project.id); const src = path.join(dir, 'jsg-document.xml');
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, 'jsg-document.before-import.bak'));
      const saved = await writeSource(req.project.id, out.xml, undefined, actorOf(req), 'import from Word');
      log(req, 'jsg.imported', { file: file.originalname, pictures: out.media.length, chapters: out.report.chapters, errors: saved.report.errors });
      res.json({ ok: true, hash: saved.hash, report: saved.report, import: out.report, pictures: out.media.length });
    } finally { discard(file ? [file] : []); }
  }));

  void jsgTypeById;
}
