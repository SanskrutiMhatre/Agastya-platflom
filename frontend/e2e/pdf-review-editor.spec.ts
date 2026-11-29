// Owner's bug (2026-11-29): the PDF review comments in the S1000D editor, against the real server and a real built publication.
//
//   - the editor's Comments tab lists the PDF review threads (it said "0 open" while the PDF pane said "Review (1 open)")
//   - "Show" there opens the data module the comment is about and brings the PDF pane to the comment's page
//   - "Open in editor" on the PDF review page does the same (it always opened the first data module: the link was traced by the words
//     alone, and a link to the editor while it was open was ignored)

import { test, expect, type Page } from '@playwright/test';
import { adminApi, newPerson, type Person } from './support/session';

test.describe.configure({ mode: 'serial' });

let owner: Person; let projectId = '';
let first = { file: '', dmc: '' }; let target = { file: '', dmc: '', page: 0, id: '' };

test.beforeAll(async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const admin = await adminApi(baseURL);
  owner = await newPerson(admin, browser, baseURL, 'prve', 'Review Editor');
  projectId = (await (await owner.api.post('/api/projects/sample', { data: {} })).json()).project.id;
  const built = await owner.api.post(`/api/projects/${projectId}/publish`, { data: { allowRuleBreaks: true }, timeout: 240_000 });
  expect(built.ok(), await built.text()).toBeTruthy();
  const dms = (await (await owner.api.get(`/api/projects/${projectId}/dms`)).json()).dms as Array<{ file: string; dmc: string }>;
  first = { file: dms[0].file, dmc: dms[0].dmc };
  // a page of a later data module: an area comment (no words) is linked to the module whose code the page prints
  const P = `/api/projects/${projectId}/pdf-review/annotations`;
  for (let page = 1; page <= 30 && !target.id; page++) {
    const r = await owner.api.post(P, { data: { fileKey: 'jss-output.pdf', kind: 'comment', body: `E2E comment on page ${page}`, anchor: { page, area: true, rects: [[100, 400, 300, 500]], quote: null } } });
    expect(r.status(), await r.text()).toBe(201);
    const a = (await r.json()).annotation as { id: string; source: { file?: string } | null };
    const dm = a.source?.file ? dms.find((d) => d.file === a.source!.file) : undefined;
    if (dm && dm.file !== first.file) target = { file: dm.file, dmc: dm.dmc, page, id: a.id };
    else { await owner.api.delete(`${P}/${a.id}`); }
  }
  expect(target.id, 'a page of a data module other than the first').not.toBe('');
  await admin.dispose();
});

const activeTab = (page: Page) => page.locator('.doc-tab.active');
const pdfPage = (page: Page) => page.getByTestId('pdf-pane').getByLabel('Page number');

test('the Comments tab lists the PDF review comment; Show opens its data module and the PDF at its page', async () => {
  const page = owner.page;
  await page.goto(`/projects/${projectId}/editor?file=${encodeURIComponent(first.file)}`);
  await expect(page.getByTestId('studio-host')).toBeVisible({ timeout: 60_000 });
  await expect(activeTab(page)).toHaveAttribute('title', new RegExp(first.dmc), { timeout: 30_000 });
  await expect(page.getByTestId('editor-comments-open')).toHaveText('1');          // the header counts the PDF review comment
  await page.getByTestId('editor-comments').click();
  const row = page.getByTestId('editor-pdf-comment').filter({ hasText: `E2E comment on page ${target.page}` });
  await expect(row).toBeVisible();
  await expect(page.getByTestId('editor-pdf-review-open')).toHaveText('1 open');
  await row.getByTestId('editor-pdf-comment-show').click();
  await expect(activeTab(page)).toHaveAttribute('title', new RegExp(target.dmc), { timeout: 30_000 });
  await expect(pdfPage(page)).toHaveValue(String(target.page), { timeout: 30_000 });
});

test('"Open in editor" on the PDF review page opens that data module (not the first) and the PDF at the comment\'s page', async () => {
  const page = owner.page;
  await page.goto(`/projects/${projectId}/editor?file=${encodeURIComponent(first.file)}`);
  await expect(activeTab(page)).toHaveAttribute('title', new RegExp(first.dmc), { timeout: 60_000 });
  await page.goto(`/projects/${projectId}/review-pdf?key=jss-output.pdf&a=${target.id}`);
  await expect(page.getByTestId('pdf-thread')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('pdf-open-editor').click();
  await expect(activeTab(page)).toHaveAttribute('title', new RegExp(target.dmc), { timeout: 60_000 });
  await expect(pdfPage(page)).toHaveValue(String(target.page), { timeout: 30_000 });
});
