// Security headers (audit WP-03: ENT-012, FE-017). One middleware for every response.
//
// The application (the SPA and its static files) gets a Content-Security-Policy that loads nothing from any other origin
// (it doubles as the proof for gate G-OFF-2 that the product works offline) and runs no inline script:
//   * no 'unsafe-eval' (VAPT 2026-12-16): the Studio's PDF export patched the pdfmake bundle at run time and evaluated it; the same
//     patch is now applied at build time and pdfmake loads as ES modules of this origin (frontend/vite-pdfmake-modules.ts), and the
//     PDF viewer runs pdf.js with isEvalSupported false.
//   * 'wasm-unsafe-eval' and blob: workers: XSD validation runs xmllint compiled to WebAssembly in a worker.
//   * style 'unsafe-inline': React style attributes and the editors' computed styles.
// API responses (JSON, PDFs, HTML previews shown in the application's own frames) keep their own content and get only
// the framing rule, nosniff and the referrer rule, so a published HTML preview is not broken by the application policy.
import type { Request, Response, NextFunction } from 'express';
import { config } from '../config';

export const APP_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // blob: and data: reach only content the page already holds (pdf.js reads a rendered PDF from a blob: URL, the Studio reads its own
  // pictures); no other origin is reachable, so the offline proof stands.
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "frame-src 'self' blob: data:",
  "media-src 'self' blob: data:",
  "object-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  // WP-26: HSTS on a TLS answer of a Mode B server only. Never in Mode A: a header on "localhost" would bind every other local web server
  // of the machine to HTTPS. No includeSubDomains and no preload (intranet names; audit ENT-001).
  if (req.secure && config.mode === 'server' && config.hstsMaxAge > 0) res.setHeader('Strict-Transport-Security', `max-age=${config.hstsMaxAge}`);
  if (req.path.startsWith('/api/')) {
    res.setHeader('Content-Security-Policy', API_CSP);
    lockActiveContent(res);
  } else res.setHeader('Content-Security-Policy', APP_CSP);
  next();
}

const API_CSP = "frame-ancestors 'self'";

/*
  VAPT 2026-12-16: an editor uploaded an SVG with a <script> to a project's pictures, and GET /api/projects/:id/media/x.svg served it
  as image/svg+xml under the API's framing-only policy, so opening that address ran the script on the application's origin, as the
  person who opened it (an administrator, say). The same holds for any stored file a browser treats as a document: SVG, XML (an XHTML
  namespace runs script), XHTML and HTML. Such an answer gets a policy that runs no script and loads nothing but its own pictures and
  styles, in a sandbox (a unique origin: no cookie, no API call). A route that set its own policy keeps it (the HTML previews already
  do the same). Pictures shown with <img>, fetched as data or drawn by the editors are unaffected: a policy only binds a document.
*/
const ACTIVE_TYPES = /^\s*(image\/svg\+xml|application\/(?:[\w.+-]+\+)?xml|text\/xml|application\/xhtml\+xml|text\/html)\b/i;
export const STORED_FILE_CSP = "default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; sandbox; frame-ancestors 'self'";

function lockActiveContent(res: Response): void {
  const writeHead = res.writeHead;
  res.writeHead = function lockedWriteHead(this: Response, ...args: unknown[]) {
    if (res.getHeader('Content-Security-Policy') === API_CSP && ACTIVE_TYPES.test(String(res.getHeader('Content-Type') ?? ''))) {
      res.setHeader('Content-Security-Policy', STORED_FILE_CSP);
    }
    return (writeHead as (...a: unknown[]) => Response).apply(this, args);
  } as typeof res.writeHead;
}
