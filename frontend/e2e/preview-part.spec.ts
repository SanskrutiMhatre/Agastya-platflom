// The Quick preview of the JSS and JSG editors renders only the data module the author is in (owner request of 2026-12-03).

import { test, expect, request as pwRequest, type Page, type APIRequestContext } from '@playwright/test';

const PW = 'Correct-Horse-9!';
let page: Page;
let api: APIRequestContext;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser, baseURL }) => {
  const admin = await pwRequest.newContext({ baseURL });
  const setup = await (await admin.get('/api/auth/setup')).json();
  if (setup.setupRequired) await admin.post('/api/auth/setup', { data: { username: 'admin', password: PW, fullName: 'Site Admin' } });
  else expect((await admin.post('/api/auth/login', { data: { username: 'admin', password: PW } })).ok()).toBeTruthy();
  const who = `qp${Date.now() % 100000}`;
  const made = await admin.post('/api/team/users', { data: { username: who, fullName: 'Preview Tester', role: 'author' } });
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, baseURL });
  page = await ctx.newPage();
  page.on('pageerror', (e) => { throw new Error(`page error: ${e.message}`); });
  api = ctx.request;
  expect((await api.post('/api/auth/login', { data: { username: who, password: (await made.json()).tempPassword } })).ok()).toBeTruthy();
  expect((await api.post('/api/auth/onboarding', { data: { username: who, password: PW } })).ok()).toBeTruthy();
  await admin.dispose();
});
test.afterAll(async () => { await page.context().close(); });

const project = async (format: string): Promise<string> => {
  const r = await api.post('/api/projects', { data: { name: `Preview ${format} ${Date.now() % 100000}`, format, domain: 'land', manualType: 'uhb' } });
  expect(r.status()).toBe(201);
  return (await r.json()).project.id;
};

test('JSS: the preview is the section being written, with its own number', async () => {
  const pid = await project('jss');
  await page.goto(`/projects/${pid}/editor`);
  const paper = page.getByTestId('jss-paper');
  await expect(paper).toBeVisible({ timeout: 30_000 });
  const section = paper.locator('.jss-sec').filter({ has: page.locator('.jss-sec-title', { hasText: 'Miscellaneous' }) }).first();
  await section.locator('.jss-empty').first().click();
  await page.keyboard.type('Only this section is wanted.');
  const [request] = await Promise.all([page.waitForRequest((r) => r.url().endsWith('/jss/preview')), page.getByTestId('jss-quick-preview').click()]);
  expect(request.postDataJSON().part.kind).toBe('section');
  await expect(page.getByText(/Quick preview of section \d+\.\d+ .*Miscellaneous.* only/i)).toBeVisible({ timeout: 60_000 });
  if (process.env.QP_SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.QP_SHOTS}/jss.png` }); }
});

test('JSG: the same, following where the author clicks', async () => {
  const pid = await project('jsg');
  await page.goto(`/projects/${pid}/editor`);
  const heading = page.locator('#jsg-sec-0-1');
  await expect(heading).toBeAttached({ timeout: 30_000 });
  await heading.scrollIntoViewIfNeeded();
  await heading.click();
  const [request] = await Promise.all([page.waitForRequest((r) => r.url().endsWith('/jsg/preview')), page.getByTestId('jsg-quick-preview').click()]);
  expect(request.postDataJSON()).toEqual({ part: { kind: 'section', chapter: 0, index: 1 } });
  await expect(page.getByText(/Quick preview of Chapter 1, Section 2 .* only/i)).toBeVisible({ timeout: 60_000 });
});
