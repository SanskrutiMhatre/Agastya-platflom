// The word-processor view of the ancillary pages, and the S1000D graphic chooser with generated ICNs (owner request of 2026-12-03).

import { test, expect, request as pwRequest, type Page, type APIRequestContext } from '@playwright/test';

const PW = 'Correct-Horse-9!';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
let page: Page;
let api: APIRequestContext;
const errors: string[] = [];

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser, baseURL }) => {
  const admin = await pwRequest.newContext({ baseURL });
  const setup = await (await admin.get('/api/auth/setup')).json();
  if (setup.setupRequired) await admin.post('/api/auth/setup', { data: { username: 'admin', password: PW, fullName: 'Site Admin' } });
  else expect((await admin.post('/api/auth/login', { data: { username: 'admin', password: PW } })).ok()).toBeTruthy();
  const who = `wd${Date.now() % 100000}`;
  const made = await admin.post('/api/team/users', { data: { username: who, fullName: 'Word Tester', role: 'project_manager' } });
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 950 }, baseURL });
  page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  api = ctx.request;
  expect((await api.post('/api/auth/login', { data: { username: who, password: (await made.json()).tempPassword } })).ok()).toBeTruthy();
  expect((await api.post('/api/auth/onboarding', { data: { username: who, password: PW } })).ok()).toBeTruthy();
  await admin.dispose();
});
test.afterEach(() => { expect(errors.splice(0)).toEqual([]); });
test.afterAll(async () => { await page.context().close(); });

const shot = async (name: string) => { if (process.env.QP_SHOTS) await page.screenshot({ path: `${process.env.QP_SHOTS}/${name}.png` }); };
const project = async (format: string): Promise<string> => {
  const r = await api.post('/api/projects', { data: { name: `Word ${format} ${Date.now() % 100000}`, format, domain: 'land', manualType: 'uhb' } });
  expect(r.status()).toBe(201);
  return (await r.json()).project.id;
};

test('JSS: the foreword is typed on the page, with bold, a symbol and a new paragraph, and saved', async () => {
  const pid = await project('jss');
  const read = async (id: string) => (await (await api.get(`/api/projects/${pid}/ancillary/${id}`)).json()).xml as string;
  await page.goto(`/projects/${pid}/ancillary`);
  await page.locator('[data-page="foreword"] .v2-anc-name').click();
  const sheet = page.getByTestId('anc-page');
  const para = sheet.getByRole('textbox', { name: /^Paragraph/ }).first();
  await expect(para).toBeVisible();
  await para.click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' Typed on the page. ');
  await page.keyboard.press('Control+b'); await page.keyboard.type('Boldly'); await page.keyboard.press('Control+b'); await page.keyboard.type(' now ');
  await sheet.getByRole('button', { name: 'Insert a symbol: a character or a picture' }).click();
  await page.getByTestId('symbol-picker').getByRole('button', { name: 'Ω', exact: true }).click();
  await para.click(); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter');
  await page.keyboard.type('A second paragraph.');
  await shot('ancillary-jss');
  await page.getByTestId('anc-save').click();
  await expect(page.locator('[data-page="foreword"]')).toContainText('edited');
  const xml = await read('foreword');
  expect(xml).toMatch(/Typed on the page\. <b>Boldly<\/b>/);
  expect(xml).toContain('Ω');
  expect(xml).toMatch(/<para>A second paragraph\.<\/para>/);
  expect(xml).toContain('<deflist>');
  await expect(sheet.getByRole('textbox', { name: 'E-mail Address' })).toBeVisible();
  // a table page and a picture page draw too
  for (const id of ['associatedHandbooks', 'demolition', 'safetyWarning', 'firstAid', 'recordOfChanges']) {
    const row = page.locator(`[data-page="${id}"] .v2-anc-name`);
    if (await row.count()) { await row.click(); await expect(page.getByTestId('anc-page').locator('.wp-page > *').first()).toBeVisible(); await shot(`ancillary-jss-${id}`); }
  }
  const built = await api.post(`/api/projects/${pid}/publish`, { data: {} });
  expect(built.status(), await built.text()).toBe(200);
});

test('JSG: a warning typed on the page keeps its bold', async () => {
  const pid = await project('jsg');
  await page.goto(`/projects/${pid}/ancillary`);
  await page.locator('[data-page="warning"] .v2-anc-name').click();
  const box = page.getByTestId('jsg-anc-lines');
  const add = page.getByRole('button', { name: 'warning', exact: false }).filter({ hasText: 'Add warning' });
  if (!(await box.getByRole('textbox').count())) await add.click();
  const line = box.getByRole('textbox').first();
  await line.click(); await page.keyboard.press('Control+a'); await page.keyboard.type('Keep ');
  await page.keyboard.press('Control+b'); await page.keyboard.type('clear'); await page.keyboard.press('Control+b');
  await page.keyboard.press('Enter'); await page.keyboard.type('Second warning.');
  await shot('ancillary-jsg');
  await page.locator('[data-page="cover"] .v2-anc-name').click();
  await expect(page.getByTestId('jsg-anc-cover')).toBeVisible();
  await shot('ancillary-jsg-cover');
  await page.getByTestId('jsg-anc-save').click();
  await expect(page.getByTestId('jsg-anc-save')).toBeDisabled({ timeout: 20_000 });
  const xml = (await (await api.get(`/api/projects/${pid}/jsg`)).json()).xml as string;
  expect(xml).toMatch(/<item>Keep <b>clear<\/b><\/item>\s*<item>Second warning\.<\/item>/);
});

test('S1000D: a figure and a symbol from this computer get generated ICNs, and are offered again from the project', async () => {
  const pid = (await (await api.post('/api/projects/sample')).json()).project.id as string;
  const dms = (await (await api.get(`/api/projects/${pid}/dm-manager`)).json()).dms as Array<{ file: string }>;
  let file = '';
  for (const d of dms) { const x = await (await api.get(`/api/projects/${pid}/dms/${encodeURIComponent(d.file)}`)).json(); if (x.xml.includes('</description>')) { file = d.file; break; } }
  const saved = async () => (await (await api.get(`/api/projects/${pid}/dms/${encodeURIComponent(file)}`)).json()).xml as string;
  const media = async () => (await (await api.get(`/api/projects/${pid}/graphics`)).json()).graphics as Array<{ name: string }>;
  await page.goto(`/projects/${pid}/editor?file=${encodeURIComponent(file)}`);
  const para = page.getByTestId('studio-host').locator('.x-para, [data-el="para"], p').filter({ hasText: /\w{4}/ }).first();
  await expect(para).toBeVisible();
  await page.waitForLoadState('networkidle');
  await para.click(); await page.keyboard.press('End');

  await page.getByTestId('toolbar-symbol').click();
  await page.getByRole('menuitem', { name: 'Picture symbol…' }).click();
  let dialog = page.locator('.modal').filter({ hasText: 'Picture symbol' });
  await dialog.getByLabel('Image file').setInputFiles({ name: 'warning-sign.png', mimeType: 'image/png', buffer: PNG });
  const originator = dialog.getByLabel('Originator (CAGE code)');
  if (!(await originator.inputValue())) await originator.fill('00001');
  const icn = dialog.getByLabel('Information control number (ICN)');
  await expect(icn).toHaveValue(/^ICN-.+-\d{5}-A-001-\d{2}$/);
  const first = await icn.inputValue();
  await shot('symbol-chooser');
  await dialog.getByRole('button', { name: 'Insert' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await media()).map((m) => m.name)).toContain(`${first}.png`);

  await expect(page.getByTestId('studio-host').locator('.x-symbol-img')).toBeVisible();
  await page.getByTestId('studio-host').getByText('The dummy unit has these dummy characteristics').click(); await page.keyboard.press('End');
  await page.getByTestId('studio-host').getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: 'Figure…' }).click();
  dialog = page.locator('.modal').filter({ hasText: 'Insert figure' });
  await dialog.getByLabel('Figure title').fill('Chosen from the project');
  await expect(dialog.locator('.symbol-pick').filter({ hasText: first })).toBeVisible();
  await dialog.getByLabel('Image file').setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: PNG });
  await expect(dialog.getByLabel('Information control number (ICN)')).toHaveValue(/^ICN-.+-\d{5}-A-001-\d{2}$/);
  const second = await dialog.getByLabel('Information control number (ICN)').inputValue();
  expect(second).not.toBe(first);
  await shot('figure-chooser');
  await dialog.getByRole('button', { name: 'Insert' }).click();
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press('Control+s');
  await expect.poll(saved, { timeout: 20_000 }).toContain(`infoEntityIdent="${second}"`);
  expect(await saved()).toContain(`infoEntityIdent="${first}"`);
  expect((await media()).map((m) => m.name)).toContain(`${second}.png`);
  const built = await api.post(`/api/projects/${pid}/publish`, { data: {} });
  expect(built.status(), await built.text()).toBe(200);
});

test('the ICN of a symbol is generated or written by the author, in the dialog and under Graphics', async () => {
  const pid = (await (await api.post('/api/projects/sample')).json()).project.id as string;
  const dms = (await (await api.get(`/api/projects/${pid}/dm-manager`)).json()).dms as Array<{ file: string }>;
  let file = '';
  for (const d of dms) { const x = await (await api.get(`/api/projects/${pid}/dms/${encodeURIComponent(d.file)}`)).json(); if (x.xml.includes('</description>')) { file = d.file; break; } }
  const saved = async () => (await (await api.get(`/api/projects/${pid}/dms/${encodeURIComponent(file)}`)).json()).xml as string;
  const media = async () => ((await (await api.get(`/api/projects/${pid}/graphics`)).json()).graphics as Array<{ name: string }>).map((m) => m.name);
  const own = 'ICN-MYMODEL-A-000000-A-00001-09999-A-001-01';
  await page.goto(`/projects/${pid}/editor?file=${encodeURIComponent(file)}`);
  const text = page.getByTestId('studio-host').getByText('The dummy unit has these dummy characteristics');
  await expect(text).toBeVisible(); await page.waitForLoadState('networkidle');
  await text.click(); await page.keyboard.press('End');
  await page.getByTestId('toolbar-symbol').click();
  await page.getByRole('menuitem', { name: 'Picture symbol…' }).click();
  const dialog = page.locator('.modal').filter({ hasText: 'Picture symbol' });
  const icn = dialog.getByLabel('Information control number (ICN)');
  const auto = dialog.getByRole('radio', { name: 'Generate the ICN automatically' });
  const write = dialog.getByRole('radio', { name: 'Write the ICN myself' });
  await expect(auto).toBeChecked();
  await expect(icn).toHaveAttribute('readonly', '');
  await dialog.getByLabel('Image file').setInputFiles({ name: 'sign.png', mimeType: 'image/png', buffer: PNG });
  const originator = dialog.getByLabel('Originator (CAGE code)');
  if (!(await originator.inputValue())) await originator.fill('00001');
  await expect(icn).toHaveValue(/^ICN-.+-\d{5}-A-001-\d{2}$/);
  await write.check();
  await expect(icn).toHaveValue('');
  await icn.fill('MYSIGN');
  await dialog.getByRole('button', { name: 'Insert' }).click();
  await expect(dialog).toContainText('An ICN starts with ICN-');
  await icn.fill(own);
  await shot('symbol-own-icn');
  await dialog.getByRole('button', { name: 'Insert' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await media()).toContain(`${own}.png`);
  await page.keyboard.press('Control+s');
  await expect.poll(saved, { timeout: 20_000 }).toContain(`<symbol infoEntityIdent="${own}"`);
  const built = await api.post(`/api/projects/${pid}/publish`, { data: {} });
  expect(built.status(), await built.text()).toBe(200);

  // the same two ways under Graphics
  await page.goto(`/projects/${pid}/graphics`);
  await page.getByRole('button', { name: 'Create ICN' }).click();
  await expect(page.getByTestId('icn-mode-auto')).toBeChecked();
  await page.getByTestId('icn-mode-manual').check();
  const other = 'ICN-MYMODEL-A-000000-A-00001-09998-A-001-01';
  await page.getByTestId('icn-file').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await page.getByTestId('icn-own').fill(own);
  await expect(page.getByTestId('icn-verdict')).toContainText('already used');
  await expect(page.getByTestId('icn-create')).toBeDisabled();
  await page.getByTestId('icn-own').fill('ICN-NOT-VALID');
  await expect(page.getByTestId('icn-verdict')).toContainText('Not a valid S1000D ICN');
  await page.getByTestId('icn-own').fill(other);
  await page.getByTestId('icn-create').click();
  await expect(page.getByTestId('icn-dialog')).toHaveCount(0);
  expect(await media()).toContain(`${other}.png`);
});

test('a page in front of a server that was not restarted says so instead of losing work', async () => {
  await page.route('**/api/version', (r) => r.fulfill({ json: { product: 'Agastya Platform', version: '2.0.0', apiVersion: 1, minClientVersion: '2.0.0' } }));
  await page.goto('/projects');
  await expect(page.getByTestId('version-mismatch')).toContainText('Stop the running server and start it again');
  await shot('old-server');
  await page.unroute('**/api/version');
});
