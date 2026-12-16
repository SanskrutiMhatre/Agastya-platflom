// Prints the SOP HTML files to PDF with the installed Chrome (called by build.py).
// Usage: node print.cjs [name ...]   (names without .html; default: all four SOPs)
// Set CHROME_PATH to use a browser at that path instead of the installed Chrome (for example /usr/bin/chromium on Linux).
const { chromium } = require(require('path').join(__dirname, '..', '..', 'frontend', 'node_modules', '@playwright', 'test'));
const dir = __dirname + '/';
const SOPS = [
  ['Agastya-Platform-SOP', 'SOP 1: General'],
  ['Agastya-SOP-2-S1000D', 'SOP 2: S1000D Authoring'],
  ['Agastya-SOP-3-JSS', 'SOP 3: JSS Authoring'],
  ['Agastya-SOP-4-JSG', 'SOP 4: JSG Authoring'],
];
const wanted = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  for (const [name, title] of SOPS) {
    if (wanted.length && !wanted.includes(name)) continue;
    const p = await b.newPage();
    await p.goto('file://' + dir + name + '.html', { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
    const f = 'font-family:Arial,Liberation Sans,sans-serif;font-size:8px;width:100%;padding:0 18mm;color:#333;';
    await p.pdf({ path: dir + name + '.pdf', format: 'A4', margin: { top: '18mm', bottom: '18mm', left: '18mm', right: '18mm' }, displayHeaderFooter: true, tagged: true, outline: true,
      headerTemplate: `<div style="${f}">Agastya Platform - ${title} - Draft 2.0</div>`,
      footerTemplate: `<div style="${f}text-align:right">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>` });
    await p.close();
  }
  await b.close();
})();
