/**
 * pdfmake as ES modules, patched at build time (VAPT 2026-12-16: removes 'unsafe-eval' from the application's Content-Security-Policy).
 *
 * The Studio's PDF export used to fetch the unminified pdfmake bundle and its three font files as text, patch the bundle in the browser
 * (src/studio/export/pdfmake-patch.ts) and evaluate each file with `new Function`, which needs 'unsafe-eval'. This plugin applies the very
 * same patch function to the same files while building and wraps each CommonJS/UMD file as an ES module
 * (`const module = { exports: {} }; (function (module, exports) { ... }).call(globalThis, module, module.exports); export default module.exports`),
 * so the browser loads them with a plain `import()` from the application's own origin.
 *
 * Like the URL assets they replace (WP-18, FE-031), each file exists once in dist/assets: the page and the PDF worker are two Rollup graphs,
 * and both emit the same file name with the same bytes. `virtual:pdfmake-modules` gives the code their URLs and the list of patches applied.
 * The dev server serves the same modules from memory. The unit tests (MODE "test") keep the in-memory path of fonts.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';
import { patchPdfmakeSource, type PatchId } from './src/studio/export/pdfmake-patch';
import { JUSTIFY } from './src/studio/export/pdf-theme';

const VIRTUAL = 'virtual:pdfmake-modules';
const RESOLVED = '\0' + VIRTUAL;
const DEV_PREFIX = '/@agastya-pdfmake/';
const FILES = { pdfmake: 'pdfmake.js', helvetica: 'standard-fonts/Helvetica.js', roboto: 'fonts/Roboto.js', courier: 'standard-fonts/Courier.js' } as const;
type Name = keyof typeof FILES;

interface Built { name: Name; code: string; fileName: string }

function build(root: string): { files: Built[]; applied: PatchId[]; missing: PatchId[] } {
  const require = createRequire(path.join(root, 'package.json'));
  const dir = path.dirname(require.resolve('pdfmake/build/pdfmake.js'));
  let applied: PatchId[] = []; let missing: PatchId[] = [];
  const files = (Object.keys(FILES) as Name[]).map((name) => {
    let source = fs.readFileSync(path.join(dir, FILES[name]), 'utf8');
    if (name === 'pdfmake') ({ source, applied, missing } = patchPdfmakeSource(source, JUSTIFY.shrink));
    // webpack's and core-js's ways of finding the global object, each tried only when `globalThis` is missing (never, in a supported
    // browser): written as `globalThis` so the files hold no Function constructor at all
    source = source.replace(/(?:new )?Function\((["'])return this\1\)\(\)/g, 'globalThis');
    const code = `// ${FILES[name]} from pdfmake${name === 'pdfmake' ? `, patched (${applied.join(', ')})` : ''}: see frontend/vite-pdfmake-modules.ts\n`
      + 'const module = { exports: {} };\n(function (module, exports) {\n' + source + '\n}).call(globalThis, module, module.exports);\nexport default module.exports;\n';
    const hash = crypto.createHash('sha256').update(code).digest('hex').slice(0, 10);
    return { name, code, fileName: `assets/pdfmake-${name}-${hash}.js` };
  });
  return { files, applied, missing };
}

export function pdfmakeModules(): Plugin {
  let built: ReturnType<typeof build> | null = null;
  let serve = false;
  let base = '/';
  const get = (root: string) => (built ??= build(root));
  let root = process.cwd();
  return {
    name: 'agastya-pdfmake-modules',
    configResolved(c) { root = c.root; serve = c.command === 'serve'; base = c.base || '/'; },
    resolveId(id) { return id === VIRTUAL ? RESOLVED : null; },
    load(id) {
      if (id !== RESOLVED) return null;
      const b = get(root);
      const urls = Object.fromEntries(b.files.map((f) => [f.name, serve ? DEV_PREFIX + path.basename(f.fileName) : base + f.fileName]));
      if (!serve) for (const f of b.files) this.emitFile({ type: 'asset', fileName: f.fileName, source: f.code });
      return `export const PDFMAKE_MODULES = ${JSON.stringify(urls)};\nexport const PDFMAKE_PATCHES = ${JSON.stringify({ applied: b.applied, missing: b.missing })};\n`;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith(DEV_PREFIX)) return next();
        const f = get(root).files.find((x) => DEV_PREFIX + path.basename(x.fileName) === req.url!.split('?')[0]);
        if (!f) return next();
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.end(f.code);
      });
    },
  };
}
