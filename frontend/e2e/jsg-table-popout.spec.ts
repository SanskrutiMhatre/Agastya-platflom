// The JSG editor in a real browser: a table's column and row are resized by dragging their borders, and Quick preview and Generate open in windows of their own.

import { test, expect, request as pwRequest, type Page, type APIRequestContext } from '@playwright/test';

const PW = 'Correct-Horse-9!';
let page: Page;
let api: APIRequestContext;
let pid = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser, baseURL }) => {
  const admin = await pwRequest.newContext({ baseURL });
  const setup = await (await admin.get('/api/auth/setup')).json();
  if (setup.setupRequired) await admin.post('/api/auth/setup', { data: { username: 'admin', password: PW, fullName: 'Site Admin' } });
  else expect((await admin.post('/api/auth/login', { data: { username: 'admin', password: PW } })).ok()).toBeTruthy();
  const who = `tbl${Date.now() % 100000}`;
  const made = await admin.post('/api/team/users', { data: { username: who, fullName: 'Table Tester', role: 'author' } });
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, baseURL });
  page = await ctx.newPage();
  page.on('pageerror', (e) => { throw new Error(`page error: ${e.message}`); });
  api = ctx.request;
  expect((await api.post('/api/auth/login', { data: { username: who, password: (await made.json()).tempPassword } })).ok()).toBeTruthy();
  expect((await api.post('/api/auth/onboarding', { data: { username: who, password: PW } })).ok()).toBeTruthy();
  const p = await api.post('/api/projects', { data: { name: `Tables ${who}`, format: 'jsg', domain: 'land', manualType: 'uhb' } });
  expect(p.status()).toBe(201);
  pid = (await p.json()).project.id;
  await admin.dispose();
});
test.afterAll(async () => { await page.context().close(); });

const xml = async () => (await (await api.get(`/api/projects/${pid}/jsg`)).json()).xml as string;

test('dragging a column border and a row border resizes them, and the document keeps the sizes', async () => {
  await page.goto(`/projects/${pid}/editor`);
  const table = page.locator('table.jsg-table').first();
  await table.scrollIntoViewIfNeeded();
  const cell = table.locator('[data-r="1"][data-c="0"]');
  const before = (await cell.boundingBox())!;
  await page.mouse.move(before.x + before.width - 2, before.y + before.height / 2);
  await expect(table).toHaveCSS('cursor', 'col-resize');
  await page.mouse.down(); await page.mouse.move(before.x + before.width + 60, before.y + before.height / 2, { steps: 5 }); await page.mouse.up();
  await expect.poll(async () => (await cell.boundingBox())!.width).toBeGreaterThan(before.width + 40);

  const now = (await cell.boundingBox())!;
  await page.mouse.move(now.x + now.width / 2, now.y + now.height - 2);
  await expect(table).toHaveCSS('cursor', 'row-resize');
  await page.mouse.down(); await page.mouse.move(now.x + now.width / 2, now.y + now.height + 40, { steps: 5 }); await page.mouse.up();
  await expect.poll(async () => (await cell.boundingBox())!.height).toBeGreaterThan(now.height + 25);

  await page.keyboard.press('Control+s');
  await expect.poll(xml, { timeout: 15_000 }).toMatch(/<table[^>]*widths="[\d ]+"/);
  await expect.poll(xml, { timeout: 15_000 }).toMatch(/<row height="[\d.]+mm">/);
});

test('Quick preview and Generate open in their own windows and show the PDF there', async () => {
  await page.getByTestId('jsg-quick-preview').click();
  await expect(page.getByTestId('popout-quick')).toBeVisible({ timeout: 60_000 });
  for (const [mode, button] of [['quick', 'jsg-quick-preview'], ['build', 'jsg-generate']] as const) {
    const [win] = await Promise.all([page.waitForEvent('popup'), page.getByTestId(`popout-${mode}`).click()]);
    await expect(page.getByTestId('popped-note')).toBeVisible();
    await expect(page.getByTestId(button)).toBeEnabled({ timeout: 60_000 });
    await page.getByTestId(button).click();
    await expect(win.getByTestId('popout-pdf').locator('canvas').first()).toBeVisible({ timeout: 90_000 });
    if (process.env.POP_SHOTS) await win.screenshot({ path: `${process.env.POP_SHOTS}/${mode}.png` });
    await win.close();
  }
});
