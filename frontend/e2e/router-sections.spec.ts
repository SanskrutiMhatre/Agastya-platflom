// 2026-12-09, React Router 7 (the 6.x line has a high-severity advisory): v7 resolves a relative link drawn by a splat route ("settings/*") from
// the WHOLE address, so the project settings tabs led one level too deep and every catch-all `<Route path="*" element={<Navigate to="x">}>`
// would redirect forever. The three sectioned pages (project settings, platform settings, administration): their tabs reach their sibling
// pages, and an unknown or retired address lands on the section's first page (once - no loop).

import { test, expect } from '@playwright/test';
import { adminApi, newPerson } from './support/session';

test('project settings: the tabs reach their pages from any tab, and retired or unknown addresses land on a real page', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const admin = await adminApi(baseURL);
  const author = await newPerson(admin, browser, baseURL, 'rr7', 'Router Author');
  const pid = (await (await author.api.post('/api/projects/sample', { data: {} })).json()).project.id as string;
  const page = author.page;
  const base = `/projects/${pid}/settings`;
  try {
    await page.goto(`${base}/general`);
    await expect(page.getByLabel('Project name')).toBeVisible({ timeout: 30_000 });
    for (const [tab, path] of [['Publishing', 'publishing'], ['Team', 'team'], ['S1000D', 's1000d'], ['General', 'general'], ['Danger zone', 'danger']] as const) {
      await page.getByRole('tab', { name: tab }).click();
      await expect(page).toHaveURL(new RegExp(`${base}/${path}$`));
      await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
    }
    for (const [from, to] of [['', 'general'], ['/nonsense', 'general'], ['/nonsense/deeper', 'general'], ['/brand', 'publishing'], ['/members', 'team'], ['/sns/old', 's1000d']] as const) {
      await page.goto(`${base}${from}`);
      await expect(page).toHaveURL(new RegExp(`${base}/${to}$`));
    }
  } finally { await page.context().close(); }
  // platform settings and administration: an unknown address lands on the first page
  const ctx = await browser.newContext({ baseURL, storageState: await admin.storageState() });
  try {
    const p = await ctx.newPage();
    for (const [from, to] of [['/settings', '/settings/account'], ['/settings/nonsense', '/settings/account'], ['/settings/nonsense/deeper', '/settings/account'],
      ['/administrator', '/administrator/users'], ['/administrator/nonsense', '/administrator/users'], ['/administrator/sns-defaults', '/administrator/sns-presets']] as const) {
      await p.goto(from);
      await expect(p).toHaveURL(new RegExp(`${to}$`));
    }
  } finally { await ctx.close(); await admin.dispose(); }
});
