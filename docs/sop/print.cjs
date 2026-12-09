// Prints the SOP HTML to PDF with the installed Chrome (called by build.py).
const { chromium } = require(require('path').join(__dirname, '..', '..', 'frontend', 'node_modules', '@playwright', 'test'));
const dir = __dirname + '/';
(async () => { const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage();
  await p.goto('file://' + dir + 'Agastya-Platform-SOP.html', { waitUntil: 'networkidle' }); await p.evaluate(() => document.fonts.ready);
  const f = 'font-family:Arial,Liberation Sans,sans-serif;font-size:8px;width:100%;padding:0 18mm;color:#333;';
  await p.pdf({ path: dir + 'Agastya-Platform-SOP.pdf', format: 'A4', margin: { top: '18mm', bottom: '18mm', left: '18mm', right: '18mm' }, displayHeaderFooter: true, tagged: true, outline: true,
    headerTemplate: `<div style="${f}">Agastya Platform - Standard Operating Procedure - Draft 1.2</div>`,
    footerTemplate: `<div style="${f}text-align:right">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>` });
  await b.close(); })();
