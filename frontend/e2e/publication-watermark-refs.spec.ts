import { expect, test, type Page } from '@playwright/test';

// Through the screens (owner's request of 2026-12-04): a publication refers to another one and is built with the watermark chosen for that
// build; the project's watermark setting on Review and release; the choice on a JSS document's Publication page.
test.describe.configure({ mode: 'serial' });

const PW = 'Correct-Horse-9!';
let page: Page; let pid: string;

async function api<T>(p: Page, method: string, url: string, data?: unknown): Promise<T> {
  const r = await p.request.fetch(url, { method, data, headers: { origin: new URL(p.url()).origin } });
  expect(r.ok(), `${method} ${url} -> ${r.status()} ${await r.text()}`).toBeTruthy();
  return r.json() as Promise<T>;
}

test.beforeAll(async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  await admin.goto('/');
  const s = await (await admin.request.get('/api/auth/setup')).json() as { setupRequired: boolean };
  if (s.setupRequired) await api(admin, 'POST', '/api/auth/setup', { username: 'admin', password: PW, fullName: 'Admin' });
  else await api(admin, 'POST', '/api/auth/login', { username: 'admin', password: PW });
  const name = `wm${Date.now() % 1000000}`;
  const made = await api<{ tempPassword: string }>(admin, 'POST', '/api/team/users', { username: name, fullName: 'Watermark Manager', role: 'project_manager' });
  page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await page.goto('/');
  await api(page, 'POST', '/api/auth/login', { username: name, password: made.tempPassword });
  await api(page, 'POST', '/api/auth/onboarding', { username: name, password: PW });
  pid = (await api<{ project: { id: string } }>(page, 'POST', '/api/projects/sample')).project.id;
  await api(page, 'POST', `/api/projects/${pid}/publications`, { copyOf: 'main', title: 'Annexure Book', pmNumber: '70007' });
});

test('a publication refers to another one and is built with the watermark chosen for the build', async () => {
  await page.goto(`/projects/${pid}/publication`);
  await expect(page.getByTestId('pub-tree')).toBeVisible();
  await page.getByRole('button', { name: /^More: export or import/ }).click();
  await page.getByTestId('reference-publication').click();
  const option = page.getByTestId('pm-ref-option').filter({ hasText: 'Annexure Book' });
  await option.getByRole('radio').check();
  await page.getByTestId('pm-ref-add').click();
  await expect(page.getByTestId('pub-tree')).toContainText('Annexure Book');
  await expect(page.getByTestId('broken-refs')).toHaveCount(0);
  await page.getByTestId('save-publication').click();
  await expect(page.getByTestId('unsaved-bar')).toHaveCount(0);

  await page.getByTestId('watermark-choice').selectOption('draft');
  await expect(page.getByTestId('watermark-effect')).toContainText('DRAFT');
  await page.getByTestId('build-publication').click();
  await expect(page.getByText(/Publication built in .*stamped DRAFT/).first()).toBeVisible({ timeout: 90_000 });
});

test("the project's watermark setting is saved on Review and release and offered on the Publication page", async () => {
  await page.goto(`/projects/${pid}/release`);
  await page.getByTestId('wm-mark').selectOption('none');
  await page.getByRole('button', { name: 'Save watermark' }).click();
  await expect(page.getByTestId('download-pdf')).toContainText('no watermark');
  await page.goto(`/projects/${pid}/publication`);
  await expect(page.getByTestId('watermark-choice').locator('option').first()).toHaveText('Project setting: No watermark');
  await expect(page.getByTestId('watermark-effect')).toContainText('No watermark');
});

test("a JSS document's Publication page builds with the chosen watermark", async () => {
  const jss = (await api<{ project: { id: string } }>(page, 'POST', '/api/projects', { name: `Marked ${Date.now() % 100000}`, format: 'jss', domain: 'land', manualType: 'uhb' })).project.id;
  await page.goto(`/projects/${jss}/publication`);
  await expect(page.getByTestId('pub-layout')).toBeVisible();
  await page.getByTestId('watermark-choice').selectOption('draft');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith(`/api/projects/${jss}/publish`));
  await page.getByTestId('build-publication-top').click();
  expect((await sent).postDataJSON()).toMatchObject({ watermark: 'draft' });
  await expect(page.getByText(/Publication built in/).first()).toBeVisible({ timeout: 90_000 });
});
