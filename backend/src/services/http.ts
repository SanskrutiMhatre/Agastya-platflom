// Small request helpers shared by every router.

import type { Request, Response, NextFunction, RequestHandler } from 'express';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}

export const bad = (message: string, code?: string): HttpError => new HttpError(400, message, code);
export const notFound = (message = 'Not found'): HttpError => new HttpError(404, message, 'NOT_FOUND');
export const forbidden = (message = 'You do not have permission to do that.', code = 'FORBIDDEN'): HttpError => new HttpError(403, message, code);
export const conflict = (message: string, code?: string, extra?: Record<string, unknown>): HttpError => new HttpError(409, message, code, extra);

/** A full disk is the server's condition, not a bug in the request: say so (507) instead of an opaque 500 (measured on a 4.8 GB upload, Phase 18). */
export const diskFull = (e: unknown): HttpError | null => (['ENOSPC', 'EDQUOT'].includes((e as NodeJS.ErrnoException)?.code ?? '')
  ? new HttpError(507, 'The server has run out of disk space, so this could not be completed. Free space on the server (or ask its administrator to) and try again; nothing was changed.', 'DISK_FULL') : null);

/**
 * WP-06 (PLT-002): the database stayed locked by another process (a backup, an antivirus scan, reset-admin) longer than the 5 s busy
 * timeout. That is a passing condition of the server, not a bug: 503 with Retry-After, never a 500 or a lost sign-in.
 */
export const dbBusy = (e: unknown): HttpError | null => {
  const x = e as { errcode?: number; code?: string; message?: string } | null;
  return x && (x.errcode === 5 || x.errcode === 6 || x.code === 'SQLITE_BUSY' || /database is locked|database table is locked/i.test(String(x.message ?? '')))
    ? new HttpError(503, 'The server is busy for a moment (its database is in use). Try again in a few seconds; nothing was changed.', 'BUSY') : null;
};

/**
 * Final verification (2-hour soak): a file another program held open (a virus scan, the search indexer, a backup tool) for longer than the
 * write's retry window (storage/atomicWrite.ts FileBusyError, alone or inside a BatchWriteError). Nothing was changed; it passes by itself:
 * 503 FILE_BUSY with Retry-After, never a 500. `file` is for the server log and the audit row only; the answer does not name server paths.
 */
export const FILE_BUSY_RETRY_AFTER_S = 5;
export const fileBusy = (e: unknown): { error: HttpError; file: string } | null => {
  const x = e as { code?: string; file?: string; failure?: unknown } | null;
  const hit = x && x.code === 'FILE_BUSY' && typeof x.file === 'string' ? x
    : x && (x.failure as { code?: string } | undefined)?.code === 'FILE_BUSY' ? x.failure as { file?: string } : null;
  return hit ? { error: new HttpError(503, 'The file is in use by another program on the server (for example a virus scan), so it could not be saved just now. Nothing was changed; try again in a few seconds.', 'FILE_BUSY'), file: String(hit.file ?? '') } : null;
};
/** Who hears of a FILE_BUSY answer (app.ts: a warning in the server log and an audit row naming the file). A reporter never fails the answer. */
let fileBusyReporter: ((req: Request, file: string) => void) | null = null;
export const onFileBusy = (fn: ((req: Request, file: string) => void) | null): void => { fileBusyReporter = fn; };
export function answerFileBusy(req: Request, res: Response, busy: { error: HttpError; file: string }): void {
  try { if (fileBusyReporter) fileBusyReporter(req, busy.file); else console.warn('[api]', req.method, req.originalUrl, 'file busy:', busy.file); } catch { /* never fails the answer */ }
  res.setHeader('Retry-After', String(FILE_BUSY_RETRY_AFTER_S));
  res.status(503).json({ error: busy.error.message, code: busy.error.code, retryAfter: FILE_BUSY_RETRY_AFTER_S });
}

/** Wrap an async handler so a thrown HttpError becomes its JSON response and anything else a 500. */
export function wrap(fn: (req: Request, res: Response) => unknown | Promise<unknown>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve()
      .then(() => fn(req, res))
      .catch((e: unknown) => {
        if (e instanceof HttpError) {
          return res.status(e.status).json({ error: e.message, code: e.code, ...(e.extra ?? {}) });
        }
        const full = diskFull(e);
        if (full) { console.error('[api]', req.method, req.originalUrl, 'disk full:', (e as Error).message); return res.status(full.status).json({ error: full.message, code: full.code }); }
        const busy = dbBusy(e);
        if (busy && !res.headersSent) { console.warn('[api]', req.method, req.originalUrl, 'database busy'); res.setHeader('Retry-After', '3'); return res.status(busy.status).json({ error: busy.message, code: busy.code }); }
        const locked = fileBusy(e);
        if (locked && !res.headersSent) return answerFileBusy(req, res, locked);
        // PLT-019 / SEC-013: the message can name tables, paths or library internals; it goes to the server log under an id, the client gets the id only.
        const id = (req as any).requestId ?? '-';
        console.error(`[api] ${id}`, req.method, req.originalUrl, (e as Error).stack ?? e);
        if (res.headersSent) return next(e);
        return res.status(500).json({ error: 'Something went wrong on the server. If it happens again, give the administrator this reference.', code: 'INTERNAL', id });
      });
  };
}

/** The route parameter as a plain string (Express types allow string[]). */
export const param = (req: Request, name: string): string => String(req.params[name] ?? '');
