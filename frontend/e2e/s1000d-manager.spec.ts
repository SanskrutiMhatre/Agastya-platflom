import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';

const PARTS_FIXTURE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'dm21', '5-0', 'DMC-EXAMPLE-A-00-00-05-00A-941A-D_001-00_EN-US.XML');

// The S1000D enhancements of 2026-12-03, through the screens: predefined language/country, the Data Module Manager with labels and SNS
// structures, an ICN built from the hierarchy, publications, the procedure editor and the project's starting structure (kept from the editor
// since 2026-12-04, no longer a Settings screen), the information name, graphics deletion and scale.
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

test('SNS Management: labels, structures, the hierarchy and an ICN built from it', async () => {
  await page.goto(`/projects/${pid}/data-modules`);                      // the old address leads to SNS Management
  await expect(page).toHaveURL(/\/sns$/);
  await expect(page.getByRole('link', { name: 'SNS Management' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'DM Manager' })).toHaveCount(0);
  await expect(page.getByTestId('dmm-row')).toHaveCount(3);
  await page.getByTestId('dmm-labels').click();
  await page.getByTestId('label-name').fill('Maintenance Manual');
  await page.getByTestId('label-add').click();
  await expect(dialog().getByLabel('Name of Maintenance Manual')).toBeVisible();
  await dialog().getByRole('button', { name: 'Close' }).last().click();
  await page.getByLabel('Select all shown').check();
  await page.getByTestId('dmm-add-label').selectOption({ label: 'Maintenance Manual' });
  await expect(page.getByTestId('dmm-tag')).toHaveCount(3);

  // one module's own labels, from its details
  await page.getByTestId('dmm-details').first().click();
  await page.getByTestId('dm-new-label').fill('Operator Manual');
  await page.getByTestId('dm-new-label-add').click();
  await expect(page.getByTestId('dm-label-chip').filter({ hasText: 'Operator Manual' })).toHaveAttribute('aria-pressed', 'true');
  await dialog().getByRole('button', { name: 'Done' }).click();
  await page.getByTestId('dmm-filter-label').selectOption({ label: 'Operator Manual (1)' });
  await expect(page.getByTestId('dmm-row')).toHaveCount(1);
  await page.getByTestId('dmm-filter-label').selectOption('');

  // a project has one SNS: its entries come from an import (or the S1000D default), or are added one by one
  await page.getByTestId('sns-import').click();
  await page.getByTestId('sns-import-text').fill('system,subsystem,assembly,title\n72,,,Engine\n72,10,,Block');
  await page.getByTestId('sns-import-check').click();
  await expect(page.getByTestId('sns-import-result')).toContainText('2 to add');
  await page.getByTestId('sns-import-go').click();
  await expect(page.getByTestId('sns-structure').filter({ hasText: 'Project SNS' })).toHaveAttribute('aria-pressed', 'true');
  const tree = page.getByRole('region', { name: 'Hierarchy' });
  await expect(tree).toContainText('Block');
  await tree.getByTestId('sns-entry').filter({ hasText: 'Engine' }).hover();
  await tree.getByRole('button', { name: 'Add below 72' }).click();
  await page.getByTestId('sns-code').fill('20');
  await page.getByTestId('sns-title').fill('Head');
  await page.getByTestId('sns-save').click();
  await expect(tree).toContainText('Head');
  await tree.getByTestId('sns-entry').filter({ hasText: 'Head' }).hover();
  await tree.getByRole('button', { name: 'Add below 72/20' }).click();
  await page.getByTestId('sns-code').fill('01');
  await page.getByTestId('sns-title').fill('Valve cover');
  await page.getByTestId('sns-save').click();
  await expect(tree).toContainText('Valve cover');
  await expect(page.getByTestId('dmm-sns')).toHaveCount(0);                // no second structure can be made
  await expect(page.getByTestId('sns-structure')).toHaveCount(1);

  await page.goto(`/projects/${pid}/graphics`);
  await page.getByTestId('graphics-icn').click();
  await page.getByTestId('icn-structure').selectOption({ label: 'Project SNS' });
  await page.getByTestId('icn-subsystem').selectOption('20');
  await page.getByTestId('icn-originator').fill('00001');
  await expect(page.getByTestId('icn-preview')).toHaveText(/^ICN-S1KSTUDIO-A-722000-A-00001-\d{5}-A-001-01$/);
  await page.getByTestId('icn-method').selectOption('cage');
  await expect(page.getByTestId('icn-preview')).toHaveText(/^ICN-00001-\d{5}-001-01$/);
  await page.getByTestId('icn-method').selectOption('mic');
  await expect(page.getByTestId('icn-preview')).toHaveText(/^ICN-S1KSTUDIO-A-722000-/);
  await page.getByTestId('icn-file').setInputFiles({ name: 'a.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>') });
  await page.getByTestId('icn-create').click();
  await expect(page.getByTestId('icn-dialog')).toHaveCount(0);
});

test('from an SNS entry: a new data module starts filled in, ICNs are reserved in quantity and take pictures, uploads are numbered', async () => {
  await page.goto(`/projects/${pid}/sns`);
  await page.getByTestId('sns-structure').filter({ hasText: 'Project SNS' }).click();
  const tree = page.getByRole('region', { name: 'Hierarchy' });
  const valve = tree.getByTestId('sns-entry').filter({ hasText: 'Valve cover' });
  await valve.getByRole('button', { name: /Valve cover/ }).click();
  await expect(page.getByTestId('sns-crumbs')).toContainText('Project SNS');
  await expect(page.getByTestId('sns-crumbs')).toContainText('01 – Valve cover');
  await valve.hover();
  await valve.getByRole('button', { name: 'New data module at 72/20/01' }).click();
  const d = page.locator('.modal').filter({ hasText: 'New data module' });
  await expect(d.getByLabel('Assy', { exact: true })).toHaveValue('01');
  await expect(d.getByLabel('Technical name')).toHaveValue('Valve cover');
  await expect(d.locator('.dmc-preview')).toContainText('-A-72-20-01-');
  await d.getByRole('button', { name: 'Cancel' }).click();

  await page.goto(`/projects/${pid}/sns`);
  await page.getByTestId('sns-structure').filter({ hasText: 'Project SNS' }).click();
  await valve.hover();
  await valve.getByRole('button', { name: 'Create ICNs at 72/20/01' }).click();
  await page.getByTestId('num-originator').fill('00001');
  await page.getByTestId('reserve-quantity').fill('3');
  await page.getByTestId('reserve-title').first().fill('Valve cover, front');
  await expect(page.getByTestId('reserve-next')).toHaveText(/^ICN-S1KSTUDIO-A-722001-A-00001-\d{5}-A-001-01$/);
  await page.getByTestId('reserve-create').click();
  await expect(page.getByTestId('reserve-icn')).toHaveCount(3);
  await page.getByTestId('reserve-done').click();
  await page.getByTestId('sns-tab-reserved').click();
  await expect(page.getByTestId('reserved-row')).toHaveCount(3);
  await expect(page.getByTestId('reserved-title')).toHaveText('Valve cover, front');
  // a number reserved without a title can be given one later
  await page.getByRole('button', { name: /^Add a title to / }).first().click();
  await page.getByTestId('reserved-title-input').fill('Valve cover, rear');
  await page.getByTestId('reserved-title-save').click();
  await expect(page.getByTestId('reserved-title')).toHaveText(['Valve cover, front', 'Valve cover, rear']);
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('reserved-attach').first().click();
  await (await chooser).setFiles({ name: 'valve.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>') });
  await expect(page.getByTestId('reserved-row')).toHaveCount(2);

  await page.goto(`/projects/${pid}/graphics`);
  await page.getByTestId('graphics-file').setInputFiles(['one', 'two'].map((n, i) => ({ name: `${n}.svg`, mimeType: 'image/svg+xml', buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${i + 3}" height="3"/>`) })));
  await page.getByTestId('num-originator').fill('00001');
  await page.getByTestId('num-symbol').check();
  await page.getByTestId('num-add').click();
  await expect(page.getByTestId('num-result').locator('li')).toHaveCount(2);
  await page.getByTestId('num-done').click();
  await expect(page.locator('[data-testid="graphic"][data-kind="symbol"][data-name^="ICN-"]')).toHaveCount(2);
});

test('a new S1000D project starts with an empty SNS and can take the S1000D default', async () => {
  const empty = (await api<{ project: { id: string } }>(page, 'POST', '/api/projects', { name: `Empty ${Date.now() % 100000}`, format: 's1000d', s1000d: { mic: 'DEMOEMPTY', issue: '4-2', responsiblePartner: { code: 'F6117', name: 'Demo' }, originator: { code: 'F6117', name: 'Demo' } } })).project.id;
  await page.goto(`/projects/${empty}/sns`);
  await expect(page.getByTestId('sns-root')).toBeVisible();
  await expect(page.getByTestId('sns-empty')).toBeVisible();
  await expect(page.getByTestId('sns-structure')).toHaveCount(1);          // its own SNS, still without entries
  await page.getByTestId('sns-empty-default').click();
  await expect(page.getByTestId('sns-set-from')).not.toHaveValue('');
  await page.getByTestId('sns-set-create').click();
  await expect(page.getByTestId('sns-empty')).toHaveCount(0);
  await expect(page.getByTestId('sns-structure')).toHaveCount(1);
  expect(await page.getByTestId('sns-entry').count()).toBeGreaterThan(3);
});

test('an illustrated parts list is edited as illustrations with their tables, and previewed', async () => {
  const made = await api<{ project: { id: string } }>(page, 'POST', '/api/projects', { name: `Parts ${Date.now() % 100000}`, pipeline: 's1000dtofo', s1000d: { mic: 'EXAMPLE', issue: '5.0', responsiblePartner: { code: '00000', name: 'Example Company' } } });
  const id = made.project.id; const file = path.basename(PARTS_FIXTURE);
  await api(page, 'POST', `/api/projects/${id}/dms`, { file, xml: fs.readFileSync(PARTS_FIXTURE, 'utf8') });
  await page.goto(`/projects/${id}/editor?file=${encodeURIComponent(file)}`);
  const host = page.getByTestId('studio-host');
  const block = host.locator('.x-ipd-figure').first();
  await expect(block.locator('.x-ipd-caption')).toHaveText('Parts of Figure 1');
  await expect(block.locator('.x-ipd-row')).toHaveCount(3);
  // a new part: its dialog refuses what the schema would, then writes it into this figure's table
  await block.locator('[data-op="ipd-add"]').click();
  const part = page.locator('.modal').filter({ hasText: 'Item sequence number' });
  await part.getByTestId('part-manufacturer').fill('X');
  await part.getByRole('button', { name: 'Apply' }).click();
  await expect(part.getByRole('alert')).toContainText('CAGE');
  await part.getByTestId('part-manufacturer').fill('F6117');
  await part.getByTestId('part-partNumber').fill('SEAL-9');
  await part.getByTestId('part-name').fill('Seal ring');
  await part.getByRole('button', { name: 'Apply' }).click();
  const row = block.locator('.x-ipd-row').filter({ hasText: 'SEAL-9' });
  await expect(row).toContainText('Seal ring');
  // the nomenclature cell is typed into directly
  const field = row.getByText('Seal ring');                         // the column is narrower now and the text may wrap: click at its last line, then End
  const box = (await field.boundingBox())!;
  await field.click({ position: { x: box.width - 1, y: box.height - 2 } });
  await page.keyboard.press('End');
  await page.keyboard.type(' kit');
  await expect(row).toContainText('Seal ring kit');
  // every column of the sheet can be filled: Fig Var., Model Version and ICY in the part's dialog, the indenture by clicking its column
  await row.getByTitle('Fig Var.: edit the part').click();
  const full = page.locator('.modal').filter({ hasText: 'Item sequence number' });
  await full.getByTestId('part-figureVariant').fill('b'); await full.getByTestId('part-modelVersion').fill('Mk 2'); await full.getByTestId('part-icy').fill('Y1');
  await full.getByRole('button', { name: 'Apply' }).click();
  await row.getByTitle('Indenture 3: make this part level 3').click();
  await expect(row.locator('td.x-ipd-level').nth(2)).toHaveText('X');
  await expect(row).toContainText('Mk 2');
  await page.keyboard.press('Control+s');
  const read = async () => (await api<{ xml: string }>(page, 'GET', `/api/projects/${id}/dms/${encodeURIComponent(file)}`)).xml;
  await expect.poll(read).toContain('Seal ring kit');
  expect(await read()).toMatch(/figureNumberVariant="B"[^>]*indenture="3"|indenture="3"[^>]*figureNumberVariant="B"/);
  expect(await read()).toContain('genericPartDataName="Model Version"');
  expect(await read()).toMatch(/<catalogSeqNumber figureNumber="01" item="003"/);
  await page.getByTestId('quick-preview-btn').click();
  await expect(page.getByTestId('pdf-pane').locator('canvas').first()).toBeVisible({ timeout: 90_000 });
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

test('the procedure editor edits the preliminary requirements; its structure starts a new module, whose information name follows the code', async () => {
  const proced = files.find((f) => f.code.infoCode === '520')!;
  await page.goto(`/projects/${pid}/editor?file=${encodeURIComponent(proced.file)}`);
  const host = page.getByTestId('studio-host');
  const prelim = host.locator('.x-preliminaryRqmts');
  await expect(prelim.locator('.x-proc-table').first()).toBeVisible();
  // a condition, chosen from the Add menu and typed in its cell
  await prelim.locator('.x-reqCondGroup [data-op="add"]').click();
  await page.getByRole('menuitem', { name: /Condition without a reference/ }).click();
  await page.keyboard.type('Main power isolated');
  await expect(prelim.locator('.x-reqCondGroup .x-proc-row').last()).toContainText('Main power isolated');
  // support equipment: name typed, a remark added to it
  await prelim.locator('.x-reqSupportEquips [data-op="add"]').click();
  await page.getByRole('menuitem', { name: /^Support equipment\b(?! with)/ }).click();         // the menu offers the entry, and the entry with a remark
  await page.keyboard.type('Torque wrench');
  const equip = prelim.locator('.x-reqSupportEquips .x-proc-row').last();
  await equip.getByRole('button', { name: '+ Remark' }).click();
  await page.keyboard.type('Calibrated');
  await expect(equip).toContainText('Calibrated');
  // a spare added and removed again leaves the section saying there are none
  const spares = prelim.locator('.x-reqSpares');
  const had = await spares.locator('.x-proc-row').count();
  await spares.locator('[data-op="add"]').click();
  await page.getByRole('menuitem', { name: /with a remark/ }).click();
  await expect(spares.locator('.x-proc-row')).toHaveCount(had + 1);
  await expect(spares.locator('.x-proc-row').last().locator('.x-remarks')).toHaveCount(1);
  await spares.locator('.x-proc-row').last().hover();
  await spares.locator('.x-proc-row').last().getByRole('button', { name: 'Remove' }).click();
  await expect(spares.locator('.x-proc-row')).toHaveCount(had);
  // a step at the end
  await host.locator('.x-mainProcedure [data-op="step-end"]').click();
  await page.keyboard.type('Open the access panel.');
  await expect(host.locator('.x-mainProcedure')).toContainText('Open the access panel.');
  await expect(host.locator('.x-proc-end-bar')).toContainText('End of data module');
  await host.getByRole('button', { name: 'Use this structure for new procedures' }).click();
  await expect(page.getByText(/New procedural data modules now start with this structure/).first()).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect.poll(async () => (await api<{ xml: string }>(page, 'GET', `/api/projects/${pid}/dms/${encodeURIComponent(proced.file)}`)).xml).toContain('Calibrated');
  const saved = (await api<{ xml: string }>(page, 'GET', `/api/projects/${pid}/dms/${encodeURIComponent(proced.file)}`)).xml;
  expect(saved).toContain('Main power isolated');
  await page.goto(`/projects/${pid}/settings/s1000d`);
  await expect(page.getByTestId('s1000d-config')).toBeVisible();
  await expect(page.getByTestId('s1000d-tab-procedure')).toHaveCount(0);

  await page.goto(`/projects/${pid}/editor?create=1`);
  const d = page.locator('.modal').filter({ hasText: 'New data module' });
  await d.getByLabel('Type', { exact: true }).selectOption('proced');
  const infoName = d.getByLabel('Information name');
  const info = d.getByLabel('Info code');
  await info.selectOption('720');
  await expect(infoName).toHaveValue(/install/i);
  // an information code of another type chooses that type; a shared one keeps the chosen type
  await d.getByTestId('newdm-all-info').check();
  await info.selectOption('040');
  await expect(d.getByLabel('Type', { exact: true })).toHaveValue('descript');
  await expect(infoName).toHaveValue(/description/i);
  await info.selectOption('131');
  await expect(d.getByLabel('Type', { exact: true })).toHaveValue('');
  await expect(d).toContainText('Choose the module type');
  await d.getByRole('button', { name: 'Create' }).click();
  await expect(d).toBeVisible();                                           // nothing is created until the author chooses
  await d.getByLabel('Type', { exact: true }).selectOption('crew');
  await expect(info).toHaveValue('131');
  await d.getByLabel('Type', { exact: true }).selectOption('proced');
  await info.selectOption('520');
  await expect(infoName).toHaveValue(/remove/i);
  await d.getByLabel('Assy', { exact: true }).fill('77');
  await d.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByTestId('studio-host')).toContainText('Main power isolated');
  await expect(page.getByTestId('studio-host')).toContainText('Open the access panel.');
  // saved, it waits under Unassigned DMCs until it is placed in a chapter
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('dm-list').getByText('New, not saved to the project yet')).toHaveCount(0);
  await page.goto(`/projects/${pid}/publication`);
  await expect(page.getByTestId('pool-item')).toHaveCount(1);
  await expect(page.getByTestId('pub-module')).toHaveCount(3);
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
