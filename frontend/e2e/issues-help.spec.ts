import { expect, test, type Page } from '@playwright/test';

// Issue reporting and the Help pages (SOP, About): an Author raises an issue, only the administrator can respond, and the Author reads the answer.
const PW = 'Correct-Horse-9!';

async function api<T>(page: Page, method: string, url: string, data?: unknown): Promise<T> {
  const r = await page.request.fetch(url, { method, data, headers: { origin: new URL(page.url()).origin } });
  expect(r.ok(), `${method} ${url} -> ${r.status()} ${await r.text()}`).toBeTruthy();
  return r.json() as Promise<T>;
}

async function signIn(page: Page, username: string, password: string) {
  await page.goto('/');
  await page.locator('input[name=username]').fill(username);
  await page.locator('input[name=password]').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('an issue goes from an Author to the administrator and back; the SOP and the team page open', async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage();
  await admin.goto('/');
  const setup = await (await admin.request.get('/api/auth/setup')).json() as { setupRequired: boolean };
  if (setup.setupRequired) await api(admin, 'POST', '/api/auth/setup', { username: 'admin', password: PW, fullName: 'Admin' });
  else await api(admin, 'POST', '/api/auth/login', { username: 'admin', password: PW });
  const name = `iss${Date.now() % 1000000}`;
  const made = await api<{ tempPassword: string }>(admin, 'POST', '/api/team/users', { username: name, fullName: 'Issue Author', role: 'author' });
  const author = await (await browser.newContext()).newPage();
  await author.goto('/');
  await api(author, 'POST', '/api/auth/login', { username: name, password: made.tempPassword });
  await api(author, 'POST', '/api/auth/onboarding', { username: name, password: PW });

  await author.goto('/overview');
  const nav = author.getByRole('navigation', { name: 'Main navigation' });
  await nav.getByRole('link', { name: 'Issues', exact: true }).click();
  await author.getByTestId('issue-new').click();
  const title = `Build stops ${name}`;
  await author.getByTestId('issue-title').fill(title);
  await author.getByTestId('issue-description').fill('The build stopped with a message.');
  await author.getByTestId('issue-submit').click();
  await expect(author.getByTestId('issues-col-open').getByText(title)).toBeVisible();

  await admin.goto('/issues');
  await expect(admin.getByTestId('issue-new')).toHaveCount(0);
  await admin.getByTestId('issue-card').filter({ hasText: title }).click();
  await admin.getByTestId('issue-reply-text').fill('Please run Validation first.');
  await admin.getByTestId('issue-reply-send').click();
  await expect(admin.getByTestId('issue-reply')).toHaveCount(1);
  await admin.getByTestId('issue-set-status').selectOption('resolved');
  await expect(admin.getByTestId('issue-reply')).toHaveCount(2);

  await author.reload();
  await author.getByTestId('issues-col-resolved').getByText(title).click();
  await expect(author.getByTestId('issue-detail')).toContainText('Please run Validation first.');
  await expect(author.getByTestId('issue-reply-text')).toHaveCount(0);
  await expect(author.getByTestId('issue-set-status')).toHaveCount(0);

  // everyone sees every issue: a second Author finds it, and cannot answer it
  const second = await api<{ tempPassword: string }>(admin, 'POST', '/api/team/users', { username: `${name}b`, fullName: 'Second Author', role: 'author' });
  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await api(other, 'POST', '/api/auth/login', { username: `${name}b`, password: second.tempPassword });
  await api(other, 'POST', '/api/auth/onboarding', { username: `${name}b`, password: PW });
  await other.goto('/issues');
  await expect(other.getByTestId('issues-col-resolved').getByText(title)).toBeVisible();
  await other.getByTestId('issues-mine').click();
  await expect(other.getByText(title)).toHaveCount(0);

  await author.goto('/sop');
  await expect(author.getByTestId('sop-page')).toContainText('Standard Operating Procedure');
  await expect(author.locator('[data-testid=sop-page] canvas').first()).toBeVisible({ timeout: 30_000 });
  const pdf = await author.request.get('/sop/Agastya-Platform-SOP.pdf');
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
  // the four SOPs: one tab each, the download follows the tab, and every PDF ships with the client
  await expect(author.getByRole('tab')).toHaveText(['1 General', '2 S1000D', '3 JSS', '4 JSG']);
  for (const [tab, file] of [['s1000d', 'Agastya-SOP-2-S1000D.pdf'], ['jss', 'Agastya-SOP-3-JSS.pdf'], ['jsg', 'Agastya-SOP-4-JSG.pdf']]) {
    await author.getByTestId(`sop-tab-${tab}`).click();
    await expect(author.getByTestId(`sop-tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
    await expect(author.getByTestId('sop-download')).toHaveAttribute('href', `/sop/${file}`);
    await expect(author.locator('[data-testid=sop-page] canvas').first()).toBeVisible({ timeout: 30_000 });
    const each = await author.request.get(`/sop/${file}`);
    expect((await each.body()).subarray(0, 5).toString()).toBe('%PDF-');
  }

  await nav.getByRole('link', { name: 'About', exact: true }).click();
  await expect(author.getByTestId('about-page')).toContainText('Team Prathamesh');
  await expect(author.getByTestId('team-member')).toHaveCount(4);
});
