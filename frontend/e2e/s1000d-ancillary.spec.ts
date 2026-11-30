// An S1000D project's Ancillary pages (front pages, contents, page numbering, ICN, DME) and adding another publication into this one.

import { test, expect, request as pwRequest, type Page, type APIRequestContext } from '@playwright/test';

const PW = 'Correct-Horse-9!';
let page: Page;
let api: APIRequestContext;
let pid = '';
let master = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser, baseURL }) => {
  const admin = await pwRequest.newContext({ baseURL });
  const setup = await (await admin.get('/api/auth/setup')).json();
  if (setup.setupRequired) await admin.post('/api/auth/setup', { data: { username: 'admin', password: PW, fullName: 'Site Admin' } });
  else expect((await admin.post('/api/auth/login', { data: { username: 'admin', password: PW } })).ok()).toBeTruthy();
  const who = `anc${Date.now() % 100000}`;
  const made = await admin.post('/api/team/users', { data: { username: who, fullName: 'Ancillary Tester', role: 'author' } });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, baseURL });
  page = await ctx.newPage();
  page.on('pageerror', (e) => { throw new Error(`page error: ${e.message}`); });
  api = ctx.request;
  expect((await api.post('/api/auth/login', { data: { username: who, password: (await made.json()).tempPassword } })).ok()).toBeTruthy();
  expect((await api.post('/api/auth/onboarding', { data: { username: who, password: PW } })).ok()).toBeTruthy();
  const s = await api.post('/api/projects/sample', { data: {} });
  expect(s.status()).toBe(201);
  pid = (await s.json()).project.id;
  const m = await api.post('/api/projects', { data: { name: `Master ${who}` } });
  expect(m.status()).toBe(201);
  master = (await m.json()).project.id;
  await admin.dispose();
});
test.afterAll(async () => { await page.context().close(); });

test('the dashboard of an S1000D project has Ancillary pages, and its settings are saved on the project', async () => {
  await page.goto(`/projects/${pid}/home`);
  await page.getByRole('link', { name: 'Ancillary pages' }).first().click();
  await expect(page.getByTestId('s1000d-ancillary')).toBeVisible();
  await expect(page.getByTestId('anc-toc-chapter')).not.toBeChecked();
  await expect(page.getByTestId('anc-icn')).toBeChecked();
  await expect(page.getByTestId('anc-page-numbering')).toHaveValue('chapter');
  await page.getByTestId('anc-toc-chapter').check();
  await page.getByTestId('anc-toc-page').check();
  await page.getByTestId('anc-page-numbering').selectOption('continuous');
  await page.getByTestId('anc-icn').uncheck();
  await page.getByTestId('anc-dme').check();
  await page.getByTestId('anc-page-abbreviations').uncheck();
  await page.getByTestId('anc-heading-contents').fill('Contents of this manual');
  if (process.env.ANC_SHOTS) await page.screenshot({ path: `${process.env.ANC_SHOTS}/ancillary.png`, fullPage: true });
  await page.getByTestId('anc-save').click();
  await expect(page.getByTestId('anc-save')).toHaveText('Saved');
  const saved = (await (await api.get(`/api/projects/${pid}/settings`)).json()).project;
  expect(saved.overrides.layout).toMatchObject({ pages: { numbering: 'continuous' }, figures: { showIcn: false }, footer: { dme: true } });
  expect(saved.frontMatter.s1000d).toMatchObject({ showChapterColumn: true, showPageColumn: true, showAbbreviations: false });
  await page.reload();
  await expect(page.getByTestId('anc-dme')).toBeChecked();
  await expect(page.getByTestId('anc-heading-contents')).toHaveValue('Contents of this manual');
});

test('another project\'s publication is added into this one from the Publication page', async () => {
  await page.goto(`/projects/${master}/publication`);
  await page.getByRole('button', { name: /More: export or import/ }).click();
  await page.getByTestId('add-publication').click();
  await page.getByTestId('add-publication-project').selectOption(pid);
  if (process.env.ANC_SHOTS) await page.screenshot({ path: `${process.env.ANC_SHOTS}/add.png` });
  await page.getByTestId('add-publication-go').click();
  await expect(page.locator('.v2-toast', { hasText: '3 data modules copied' })).toBeVisible();
  await expect(page.getByTestId('pub-module')).toHaveCount(3);
});
