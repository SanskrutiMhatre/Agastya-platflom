// Symbols inside a table cell, through the screens, in all three formats: a character and a picture of the project (owner request of 2026-12-03).

import { test, expect, request as pwRequest, type Page, type APIRequestContext } from '@playwright/test';

const PW = 'Correct-Horse-9!';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const ICN = 'ICN-SYM-A-000000-A-00001-00001-A-001-01';
let page: Page;
let api: APIRequestContext;
let errors: string[] = [];
let sample = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser, baseURL }) => {
  const admin = await pwRequest.newContext({ baseURL });
  const setup = await (await admin.get('/api/auth/setup')).json();
  if (setup.setupRequired) await admin.post('/api/auth/setup', { data: { username: 'admin', password: PW, fullName: 'Site Admin' } });
  else expect((await admin.post('/api/auth/login', { data: { username: 'admin', password: PW } })).ok()).toBeTruthy();
  const who = `sym${Date.now() % 100000}`;
  const made = await admin.post('/api/team/users', { data: { username: who, fullName: 'Symbol Tester', role: 'project_manager' } });
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, baseURL });
  page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  api = ctx.request;
  expect((await api.post('/api/auth/login', { data: { username: who, password: (await made.json()).tempPassword } })).ok()).toBeTruthy();
  expect((await api.post('/api/auth/onboarding', { data: { username: who, password: PW } })).ok()).toBeTruthy();
  await admin.dispose();
});
test.afterEach(() => { expect(errors).toEqual([]); errors = []; });
test.afterAll(async () => { await page.context().close(); });

const project = async (format: string): Promise<string> => {
  const r = await api.post('/api/projects', { data: { name: `Symbols ${format} ${Date.now() % 100000}`, format, domain: 'land', manualType: 'uhb' } });
  expect(r.status()).toBe(201);
  return (await r.json()).project.id;
};
const picker = () => page.getByTestId('symbol-picker');
const upload = async () => picker().getByLabel('Upload a symbol picture').setInputFiles({ name: 'lamp.png', mimeType: 'image/png', buffer: PNG });

test('JSG: a character and a picture symbol go into a table cell and are saved', async () => {
  const pid = await project('jsg');
  const xml = async () => (await (await api.get(`/api/projects/${pid}/jsg`)).json()).xml as string;
  await page.goto(`/projects/${pid}/editor`);
  const cell = page.locator('table.jsg-table').first().locator('[data-r="1"][data-c="0"] [contenteditable="true"]').first();
  await cell.scrollIntoViewIfNeeded();
  await cell.click(); await page.keyboard.type('Lamp ');
  await page.getByRole('tab', { name: 'Table', exact: true }).click();
  await page.locator('.jsg-tb[data-cmd="tsymbol"]').click();
  await picker().getByRole('button', { name: 'Ω', exact: true }).click();
  await page.locator('.jsg-tb[data-cmd="tsymbol"]').click();
  await upload();
  await expect(cell.locator('img.doc-symbol')).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect.poll(xml, { timeout: 20_000 }).toMatch(/Ω<symbol src="Media\/lamp\.png" height="5mm"\/>/);
  const built = await api.post(`/api/projects/${pid}/jsg/build`);
  expect(built.status(), await built.text()).toBe(200);
});

test('JSS: the same in a table of the JSS editor', async () => {
  const pid = await project('jss');
  const xml = async () => (await (await api.get(`/api/projects/${pid}/jss`)).json()).xml as string;
  await page.goto(`/projects/${pid}/editor`);
  const paper = page.getByTestId('jss-paper');
  await expect(paper).toBeVisible({ timeout: 30_000 });
  await paper.locator('.jss-empty').first().click(); await page.keyboard.type('Before.');
  await page.getByRole('tab', { name: 'Insert', exact: true }).click();
  await page.getByRole('button', { name: 'Insert a table' }).click();
  await page.locator('.jss-dialog').getByRole('button', { name: 'Insert table' }).click();
  const cell = paper.locator('td [data-edit="inline"]').first();
  await cell.click(); await page.keyboard.type('Lamp ');
  const symbol = paper.locator('.jss-ttools').getByRole('button', { name: 'Symbol…' }).filter({ visible: true });
  await symbol.click();
  await picker().getByRole('button', { name: '✓', exact: true }).click();
  await symbol.click();
  await upload();
  await expect(cell.locator('img.doc-symbol')).toBeVisible();
  await expect.poll(xml, { timeout: 20_000 }).toMatch(/<cell>Lamp ✓<symbol src="Media\/lamp\.png" height="5mm"\/>/);
});

test('S1000D: a picture symbol goes into a table entry, with its entity, and the publication builds', async () => {
  const pid = (await (await api.post('/api/projects/sample')).json()).project.id as string;
  sample = pid;
  const up = await api.post(`/api/projects/${pid}/graphics`, { multipart: { kind: 'icn', files: { name: `${ICN}.png`, mimeType: 'image/png', buffer: PNG } } });
  expect(up.ok(), await up.text()).toBeTruthy();
  const dms = (await (await api.get(`/api/projects/${pid}/dm-manager`)).json()).dms as Array<{ file: string }>;
  let file = ''; let data = { xml: '', hash: '' };
  for (const d of dms) {
    data = await (await api.get(`/api/projects/${pid}/dms/${encodeURIComponent(d.file)}`)).json();
    if (data.xml.includes('</description>')) { file = d.file; break; }
  }
  expect(file, 'the sample has a descriptive module').not.toBe('');
  const table = '<table><tgroup cols="1"><tbody><row><entry><para>Lampcell</para></entry></row></tbody></tgroup></table>';
  const at = data.xml.lastIndexOf('</levelledPara>');
  const withTable = at > 0 ? data.xml.slice(0, at) + table + data.xml.slice(at) : data.xml.replace('</description>', `${table}</description>`);
  const put = await api.put(`/api/projects/${pid}/dms/${encodeURIComponent(file)}`, { data: { xml: withTable, baseHash: data.hash } });
  expect(put.ok(), await put.text()).toBeTruthy();
  await page.goto(`/projects/${pid}/editor?file=${encodeURIComponent(file)}`);
  const entry = page.getByTestId('studio-host').getByText('Lampcell');
  await expect(entry).toBeVisible();
  await page.waitForLoadState('networkidle');
  await entry.click(); await page.keyboard.press('End');
  await page.getByTestId('toolbar-symbol').click();
  await page.getByRole('menuitem', { name: 'Picture symbol…' }).click();
  const dialog = page.locator('.modal').filter({ hasText: 'Picture symbol' });
  await dialog.locator('.symbol-pick').filter({ hasText: ICN }).click();
  await dialog.getByRole('button', { name: 'Insert' }).click();
  await expect(page.locator('.x-symbol-img')).toBeVisible();
  await page.keyboard.press('Control+s');
  const saved = async () => (await (await api.get(`/api/projects/${pid}/dms/${encodeURIComponent(file)}`)).json()).xml as string;
  await expect.poll(saved, { timeout: 20_000 }).toMatch(new RegExp(`<symbol infoEntityIdent="${ICN}" reproductionHeight="5mm"\\s*/>`));
  expect(await saved()).toMatch(new RegExp(`<!ENTITY ${ICN} SYSTEM "${ICN}\\.png" NDATA png`));
  // selected, it can be resized from its size bar; it stays where it is
  await page.locator('.x-symbol-img').click();
  const bar = page.locator('.x-symbol-chip.x-selected .x-symbol-bar');
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Height 10 mm' }).click();
  await page.locator('.x-symbol-chip.x-selected').getByRole('button', { name: 'Larger by 1 mm' }).click();
  const corner = (await page.locator('.x-symbol-chip.x-selected .x-symbol-handle').boundingBox())!;
  await page.mouse.move(corner.x + 5, corner.y + 5); await page.mouse.down(); await page.mouse.move(corner.x + 25, corner.y + 25, { steps: 4 }); await page.mouse.up();
  await page.keyboard.press('Control+s');
  await expect.poll(saved, { timeout: 20_000 }).toMatch(/reproductionHeight="(1[5-9]|2\d)(\.5)?mm"/);
  const built = await api.post(`/api/projects/${pid}/publish`, { data: {} });
  expect(built.status(), await built.text()).toBe(200);
});

test('S1000D: an empty table cell takes a picture symbol and a character, and Figure there means a symbol', async () => {
  const pid = sample;
  const dms = (await (await api.get(`/api/projects/${pid}/dm-manager`)).json()).dms as Array<{ file: string }>;
  const file = dms.find((d) => d.file.includes('040A'))!.file;
  const read = async () => (await (await api.get(`/api/projects/${pid}/dms/${encodeURIComponent(file)}`)).json()) as { xml: string; hash: string };
  const data = await read();
  const table = '<table><tgroup cols="2"><tbody><row><entry/><entry><para>Beside</para></entry></row></tbody></tgroup></table>';
  const at = data.xml.lastIndexOf('</levelledPara>');
  const put = await api.put(`/api/projects/${pid}/dms/${encodeURIComponent(file)}`, { data: { xml: data.xml.slice(0, at) + table + data.xml.slice(at), baseHash: data.hash } });
  expect(put.ok(), await put.text()).toBeTruthy();
  await page.goto(`/projects/${pid}/editor?file=${encodeURIComponent(file)}`);
  const cell = page.getByTestId('studio-host').locator('table').last().locator('td').first();
  await expect(page.getByTestId('studio-host').getByText('Beside')).toBeVisible();
  await page.waitForLoadState('networkidle');                          // the live document has settled: the page is not redrawn under the click
  await cell.click();
  await page.getByTestId('toolbar-symbol').click();
  await expect(page.getByRole('menuitem', { name: 'Picture symbol…' })).toBeEnabled();
  await page.getByRole('menuitem', { name: 'Special character…' }).click();
  await page.getByRole('button', { name: 'Ω', exact: true }).click();
  await cell.click();
  await page.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: /^Figure/ }).click();
  await expect(page.locator('.modal').filter({ hasText: 'Picture symbol' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+s');
  await expect.poll(async () => (await read()).xml, { timeout: 20_000 }).toMatch(/<entry>\s*<para>Ω<\/para>\s*<\/entry>/);
});
