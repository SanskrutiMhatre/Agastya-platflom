// The Reference drop-down of the S1000D editor (owner request of 2026-12-05): internal, data module and outside-publication references in one menu.
import { test, expect, request as pwRequest } from '@playwright/test';
const PW = 'Correct-Horse-9!';
test('the three kinds of reference are one Reference drop-down in the toolbar and in the Insert ribbon', async ({ browser, baseURL }) => {
  const admin = await pwRequest.newContext({ baseURL });
  // the specs of one run share a server: an earlier one may have created the administrator already
  const setup = await (await admin.get('/api/auth/setup')).json();
  if (setup.setupRequired) await admin.post('/api/auth/setup', { data: { username: 'admin', password: PW, fullName: 'A' } });
  else expect((await admin.post('/api/auth/login', { data: { username: 'admin', password: PW } })).ok()).toBeTruthy();
  const made = await admin.post('/api/team/users', { data: { username: 'refm', fullName: 'Ref', role: 'project_manager' } });
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, baseURL }); const page = await ctx.newPage();
  await ctx.request.post('/api/auth/login', { data: { username: 'refm', password: (await made.json()).tempPassword } });
  await ctx.request.post('/api/auth/onboarding', { data: { username: 'refm', password: PW } });
  const pid = (await (await ctx.request.post('/api/projects/sample')).json()).project.id;
  const dms = (await (await ctx.request.get(`/api/projects/${pid}/dm-manager`)).json()).dms as Array<{ file: string }>;
  await page.goto(`/projects/${pid}/editor?file=${encodeURIComponent(dms[0].file)}`);
  const host = page.getByTestId('studio-host');
  await expect(host.locator('.x-para').first()).toBeVisible(); await page.waitForLoadState('networkidle');
  await host.locator('.x-para').first().click();
  // toolbar
  await page.getByTestId('toolbar-reference').click();
  await expect(page.getByRole('menuitem')).toHaveCount(3);
  await page.keyboard.press('Escape');
  // ribbon
  await page.getByTestId('ribbon-toggle').click();
  await page.getByRole('tab', { name: 'Insert' }).click();
  const btn = page.locator('.ribbon-panel:visible [data-menu="reference"]');
  await expect(btn).toBeEnabled();
  await btn.click();
  await page.getByRole('menuitem', { name: /External publication reference/ }).click();
  await expect(page.locator('.modal').filter({ hasText: /external publication reference/i })).toBeVisible();
});
