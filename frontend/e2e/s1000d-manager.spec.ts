import { expect, test, type Page } from '@playwright/test';

// The S1000D enhancements of 2026-12-03, through the screens: predefined language/country, the Data Module Manager with labels and SNS
// structures, an ICN built from the hierarchy, publications, the procedural template, the information name, graphics deletion and scale.
test.describe.configure({ mode: 'serial' });

const PW = 'Correct-Horse-9!';
let page: Page; let pid: string; let files: Array<{ file: string; code: Record<string, string> }>;

async function api<T>(p: Page, method: string, url: string, data?: unknown): Promise<T> {
  const r = await p.request.fetch(url, { method, data, headers: { origin: new URL(p.url()).origin } });
  expect(r.ok(), `${method} ${url} -> ${r.status()} ${await r.text()}`).toBeTruthy();
  return r.json() as Promise<T>;
}
const dialog = () => page.getByRole('dialog').last();

test.beforeAll(async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  await admin.goto('/');
  const s = await (await admin.request.get('/api/auth/setup')).json() as { setupRequired: boolean };
  if (s.setupRequired) await api(admin, 'POST', '/api/auth/setup', { username: 'admin', password: PW, fullName: 'Admin' });
  else await api(admin, 'POST', '/api/auth/login', { username: 'admin', password: PW });
  const name = `dmm${Date.now() % 1000000}`;
  const made = await api<{ tempPassword: string }>(admin, 'POST', '/api/team/users', { username: name, fullName: 'DM Manager', role: 'project_manager' });
  page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  await page.goto('/');
  await api(page, 'POST', '/api/auth/login', { username: name, password: made.tempPassword });
  await api(page, 'POST', '/api/auth/onboarding', { username: name, password: PW });
  pid = (await api<{ project: { id: string } }>(page, 'POST', '/api/projects/sample')).project.id;
  files = (await api<{ dms: typeof files }>(page, 'GET', `/api/projects/${pid}/dm-manager`)).dms;
});

test('a new S1000D project chooses language and country from lists', async () => {
  await page.goto('/projects');
  await page.getByRole('button', { name: 'New project' }).first().click();
  await page.getByTestId('wiz-start-create').click();
  await page.getByTestId('wiz-name').fill('Lists');
  await page.getByTestId('wiz-next').click();
  await page.getByTestId('wiz-language').selectOption('fr');
  await page.getByTestId('wiz-country').selectOption('FR');
  expect(await page.getByTestId('wiz-country').locator('option').count()).toBeGreaterThan(200);
});

test('labels, SNS structures and an ICN in the Data Module Manager', async () => {
  await page.goto(`/projects/${pid}/data-modules`);
  await expect(page.getByTestId('dmm-row')).toHaveCount(3);
  await page.getByTestId('dmm-labels').click();
  await page.getByTestId('label-name').fill('Maintenance Manual');
  await page.getByTestId('label-add').click();
  await expect(dialog().getByLabel('Name of Maintenance Manual')).toBeVisible();
  await dialog().getByRole('button', { name: 'Close' }).last().click();
  await page.getByLabel('Select all shown').check();
  await page.getByTestId('dmm-add-label').selectOption({ label: 'Maintenance Manual' });
  await expect(page.getByTestId('dmm-tag')).toHaveCount(3);

  await page.getByTestId('dmm-sns').click();
  await page.getByTestId('sns-set-name').fill('Engine variant');
  await page.getByTestId('sns-set-csv').fill('system,subsystem,assembly,title\n72,,,Engine\n72,10,,Block');
  await page.getByTestId('sns-set-create').click();
  await page.getByTestId('sns-set-edit').click();
  await page.getByTestId('sns-set-add').click();
  await dialog().getByLabel('Path 3').fill('72/20');
  await dialog().getByLabel('Title 3').fill('Head');
  await page.getByTestId('sns-set-save').click();
  await expect(dialog()).toContainText('3 entries');
  await dialog().getByRole('button', { name: 'Close' }).last().click();
  await page.getByTestId('dmm-structure').selectOption({ label: 'Engine variant' });
  await expect(page.getByRole('region', { name: 'Hierarchy' })).toContainText('Head');

  await page.getByTestId('dmm-icn').click();
  await page.getByTestId('icn-structure').selectOption({ label: 'Engine variant' });
  await page.getByTestId('icn-subsystem').selectOption('20');
  await page.getByTestId('icn-originator').fill('00001');
  await expect(page.getByTestId('icn-preview')).toHaveText(/^ICN-S1KSTUDIO-A-722000-A-00001-\d{5}-A-001-01$/);
  await page.getByTestId('icn-file').setInputFiles({ name: 'a.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>') });
  await page.getByTestId('icn-create').click();
  await expect(page.getByTestId('icn-dialog')).toHaveCount(0);
});

test('a second publication is created from a label, arranged and built', async () => {
  await page.goto(`/projects/${pid}/publication`);
  await page.getByTestId('all-publications').click();
  await expect(page.getByTestId('pub-card')).toHaveCount(1);
  await page.getByTestId('pub-new').click();
  await page.getByTestId('pub-title').fill('Operator Manual');
  await page.getByTestId('pub-label').selectOption({ index: 1 });
  await page.getByTestId('pub-create').click();
  await expect(page.getByTestId('pm-module')).toHaveCount(3);
  await page.getByTestId('pm-add-chapter').click();
  await page.getByTestId('pm-module').first().getByRole('button', { name: 'Remove from this publication' }).click();
  await page.getByTestId('pm-save').click();
  await expect(page.getByTestId('pm-save')).toHaveText('Saved');
  await dialog().getByRole('button', { name: 'Close' }).last().click();
  await expect(page.getByTestId('pub-card')).toHaveCount(2);
  await page.getByTestId('pub-build').click();
  await expect(page.getByTestId('pub-pdf')).toBeVisible({ timeout: 90_000 });
});

test('the procedural template is saved and a new module starts with it, its information name following the code', async () => {
  await page.goto(`/projects/${pid}/settings/s1000d`);
  await page.getByTestId('s1000d-tab-procedure').click();
  await page.getByTestId('pt-add-requiredConditions').click();
  await page.getByTestId('pt-requiredConditions-0').fill('Main power isolated');
  await page.getByTestId('pt-add-step').click();
  await page.getByTestId('pt-step-0').fill('Open the access panel.');
  await page.getByTestId('pt-save').click();
  await expect(page.getByTestId('pt-save')).toHaveText('Saved');

  await page.goto(`/projects/${pid}/editor?create=1`);
  const d = page.locator('.modal').filter({ hasText: 'New data module' });
  await d.getByLabel('Type', { exact: true }).selectOption('proced');
  const infoName = d.getByLabel('Information name');
  const info = d.getByLabel('Info code');
  await info.selectOption('040');
  await expect(infoName).toHaveValue(/description/i);
  await info.selectOption('520');
  await expect(infoName).toHaveValue(/remove/i);
  await d.getByLabel('Assy', { exact: true }).fill('77');
  await d.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('studio-host')).toContainText('Main power isolated');
  await expect(page.getByTestId('studio-host')).toContainText('Open the access panel.');
});

test('a graphic follows its reproduction scale and can be deleted', async () => {
  const all = await Promise.all(files.map(async (f) => ({ f: f.file, d: await api<{ xml: string; hash: string }>(page, 'GET', `/api/projects/${pid}/dms/${encodeURIComponent(f.file)}`) })));
  const withFigure = all.find((x) => x.d.xml.includes('<graphic '))!;
  await api(page, 'PUT', `/api/projects/${pid}/dms/${encodeURIComponent(withFigure.f)}`, { xml: withFigure.d.xml.replace('<graphic ', '<graphic reproductionScale="50" '), baseHash: withFigure.d.hash });
  await page.goto(`/projects/${pid}/editor?file=${encodeURIComponent(withFigure.f)}`);
  const img = page.locator('.x-graphic-img').first();
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => Math.abs(el.getBoundingClientRect().width / el.naturalWidth - 0.5) < 0.06 || el.style.width.includes('min('))).toBeTruthy();
  const before = await page.locator('.x-graphic-img').count();
  await page.locator('.x-graphic-wrap').first().hover();
  await page.locator('.x-graphic-del').first().click();
  await expect(page.locator('.x-graphic-img')).toHaveCount(before - 1);
});
