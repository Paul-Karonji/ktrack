import AxeBuilder from '@axe-core/playwright';
import { Browser, Page, expect, test } from '@playwright/test';

const PASSWORD = 'correct-horse-battery';
const ADMIN_PASSWORD = 'test-admin-password-1';
const STATION = 'Central Primary Station';
const SHOTS = 'test-results/screens';
const SIZES = { phone: [375, 812], tablet: [768, 1024], desktop: [1280, 800] } as const;
const violations: string[] = [];

/** Screenshot at three sizes, check for sideways scrolling and WCAG A/AA rules. */
async function review(page: Page, name: string) {
  await page.waitForLoadState('load');
  await expect(page.locator('.animate-pulse')).toHaveCount(0);
  // Photos load lazily; a screenshot should show them.
  await page.evaluate(() =>
    Promise.all(
      [...document.images].map((img) => {
        img.loading = 'eager';
        return img.decode().catch(() => {});
      }),
    ),
  );
  for (const [size, [width, height]] of Object.entries(SIZES)) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: `${SHOTS}/${name}-${size}.png`, fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) violations.push(`${name} ${size}: scrolls sideways by ${overflow}px`);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button, a.btn-primary, a.btn-secondary, nav a, select, input:not([type=file]):not([type=checkbox])')]
        .map((el) => [el, el.getBoundingClientRect()] as const)
        .filter(([, r]) => r.width > 0 && r.height > 0 && r.height < 43)
        .map(([el, r]) => `${el.textContent?.trim().slice(0, 30) || el.tagName} (${Math.round(r.height)}px)`),
    );
    if (small.length) violations.push(`${name} ${size}: small targets: ${[...new Set(small)].join(', ')}`);
    const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    for (const v of scan.violations) violations.push(`${name} ${size}: ${v.id} on ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
  }
  await page.setViewportSize({ width: 375, height: 812 });
}

async function open(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, baseURL: 'http://localhost:3600' });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('console', (m) => {
    // Failed requests are expected in several journeys; script errors are not.
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));
  return { context, page, problems };
}

async function signUp(page: Page, username: string) {
  await page.goto('/signup');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/stations/);
}

async function signIn(page: Page, username: string, password: string) {
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** A real decodable picture of a tally sheet, different every time. */
async function sheetPhoto(browser: Browser, label: string): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: 600, height: 800 } });
  await page.setContent(`<body style="font:28px serif;padding:32px"><h1>FORM 34A</h1><p>${label}</p><p>${Math.random()}</p><p>Signed: ________</p></body>`);
  const png = await page.screenshot();
  await page.close();
  return png;
}

async function fillReport(page: Page, photo: Buffer, votes: number[]) {
  await page.getByLabel('Take a photo of the tally sheet').setInputFiles({ name: 'sheet.png', mimeType: 'image/png', buffer: photo });
  await expect(page.getByRole('img', { name: 'The tally sheet you are about to send' })).toBeVisible();
  const boxes = page.locator('input[id^="v-"]');
  await expect(boxes).toHaveCount(votes.length);
  for (const [i, v] of votes.entries()) await boxes.nth(i).fill(String(v));
}

/** Send, then confirm the figures against the sheet. */
async function send(page: Page) {
  await page.getByRole('button', { name: 'Send report' }).click();
  await page.getByRole('button', { name: 'Figures match, send' }).click();
}

test('from sign-up to a settled tally', async ({ browser }) => {
  const visitor = await open(browser);
  await visitor.page.goto('/');
  await expect(visitor.page.getByText('Unofficial citizen tally')).toBeVisible();
  await expect(visitor.page.getByText('No reports yet')).toBeVisible();
  await review(visitor.page, '01-home-empty');
  await visitor.page.goto('/results');
  await expect(visitor.page.getByText('Updating live')).toBeVisible();

  const coordinator = await open(browser);
  const admin = coordinator.page;
  await admin.goto('/login');
  await review(admin, '02-login');
  await signIn(admin, 'admin', 'wrong-password-here');
  await expect(admin.getByText('Wrong username or password')).toBeVisible();
  await review(admin, '03-login-error');
  await signIn(admin, 'admin', ADMIN_PASSWORD);
  await expect(admin).toHaveURL(/\/admin$/);

  const observers = [await open(browser), await open(browser)];
  for (const [i, o] of observers.entries()) {
    await signUp(o.page, `observer_${i + 1}`);
    await o.page.getByRole('listitem').filter({ hasText: STATION }).getByRole('button', { name: 'Ask to cover' }).click();
    await expect(o.page.getByText('Already requested')).toBeVisible();
  }
  const first = observers[0].page;
  await review(first, '04-stations-pending');
  await first.goto('/submit');
  await expect(first.getByText('You cannot report yet')).toBeVisible();
  await review(first, '05-submit-blocked');

  await admin.goto('/admin/observers');
  await review(admin, '06-admin-observers');
  for (const name of ['observer_1', 'observer_2']) {
    await admin.getByRole('listitem').filter({ hasText: name }).filter({ hasText: 'Waiting for approval' }).getByRole('button', { name: 'Approve' }).click();
    await admin.getByRole('listitem').filter({ hasText: `${name} wants` }).getByRole('button', { name: 'Approve' }).click();
  }
  await expect(admin.getByText('No requests waiting')).toBeVisible();

  // First report: counted as unconfirmed, and the public page updates by itself.
  await first.goto('/submit');
  await review(first, '07-submit-empty');
  await fillReport(first, await sheetPhoto(browser, STATION), [120, 80, 40, 10]);
  await review(first, '08-submit-filled');
  await send(first);
  await expect(first.getByRole('heading', { name: 'Report received' })).toBeVisible();
  await expect(first.getByText('A saved report reached the server')).toHaveCount(0);
  await review(first, '09-submit-receipt');
  await expect(visitor.page.getByText('250', { exact: true }).first()).toBeVisible();

  // Second report disagrees: the station drops out of the count.
  const second = observers[1].page;
  await second.goto('/submit');
  await fillReport(second, await sheetPhoto(browser, STATION), [100, 80, 40, 10]);
  await send(second);
  await expect(second.getByText('Disputed', { exact: true })).toBeVisible();
  const row = visitor.page.getByRole('link', { name: new RegExp(STATION) });
  await expect(row).toContainText('Disputed, not counted');
  await review(visitor.page, '10-results-disputed');

  // The second observer corrects the figure, and it becomes confirmed.
  await second.goto('/my-submissions');
  await review(second, '11-my-reports');
  await second.getByRole('link', { name: 'Correct' }).click();
  await expect(second.getByRole('heading', { name: 'Correct your report' })).toBeVisible();
  const boxes = second.locator('input[id^="v-"]');
  await expect(boxes.first()).toHaveValue(/\d+/);
  // Candidates are listed by name; fix the one that differed.
  const values = await boxes.evaluateAll((list) => list.map((el) => (el as HTMLInputElement).value));
  await boxes.nth(values.indexOf('100')).fill('120');
  await send(second);
  await expect(second.getByRole('heading', { name: 'Report received' })).toBeVisible();
  // Without a reload: the open public page follows the change.
  await expect(row).toContainText('Confirmed');
  await expect(row).toContainText('250');
  await review(visitor.page, '12-results-confirmed');

  // The home page shows the same tally, and its search opens the station list.
  await visitor.page.goto('/');
  await expect(visitor.page.getByText('1 of 3 stations counted')).toBeVisible();
  await review(visitor.page, '12b-home-live');
  await visitor.page.getByLabel('Find a station, place or IEBC code').fill('Central');
  await visitor.page.getByRole('button', { name: 'Search' }).click();
  await expect(visitor.page).toHaveURL(/\/results\?q=Central/);
  await expect(visitor.page.getByLabel('Find a station, place or IEBC code')).toHaveValue('Central');

  await visitor.page.getByRole('link', { name: new RegExp(STATION) }).click();
  await expect(visitor.page.getByRole('heading', { name: /Evidence/ })).toBeVisible();
  await visitor.page.getByRole('button', { name: /^Check fingerprint/ }).first().click();
  await expect(visitor.page.getByText('Photo unchanged')).toBeVisible();
  await expect(visitor.page.getByText('observer_1')).toHaveCount(0);
  await review(visitor.page, '13-station-detail');

  // A governor contest dispute, settled by the coordinator.
  for (const [i, page] of [first, second].entries()) {
    await page.goto('/submit');
    await page.getByLabel('Contest').selectOption({ label: 'Gubernatorial' });
    await fillReport(page, await sheetPhoto(browser, 'Governor'), [50 + i, 30, 20]);
    await send(page);
    await expect(page.getByRole('heading', { name: 'Report received' })).toBeVisible();
  }
  await admin.goto('/admin');
  await review(admin, '14-admin-overview');
  await admin.goto('/admin/conflicts');
  await expect(admin.getByRole('button', { name: /^Accept these figures/ })).toHaveCount(2);
  await review(admin, '15-admin-conflicts');
  await admin.getByRole('button', { name: /^Accept these figures/ }).first().click();
  await review(admin, '16-admin-decision');
  await admin.getByLabel('Reason').fill('Matches the signed sheet');
  await admin.getByRole('button', { name: 'Accept report A' }).click();
  await expect(admin.getByText('No open conflicts')).toBeVisible();

  await admin.goto('/admin/reports');
  await review(admin, '17-admin-reports');
  await admin.goto('/admin/setup');
  await review(admin, '18-admin-setup');
  await admin.goto('/admin/audit');
  await admin.getByRole('button', { name: 'Check the whole chain' }).click();
  await expect(admin.getByText(/Chain intact/)).toBeVisible();
  await review(admin, '19-admin-audit');
  await first.goto('/account');
  await review(first, '20-account');
  await visitor.page.goto('/nowhere');
  await review(visitor.page, '21-not-found');

  for (const who of [visitor, coordinator, ...observers]) {
    expect(who.problems).toEqual([]);
    await who.context.close();
  }
  expect(violations).toEqual([]);
});

async function approvedObserver(browser: Browser, username: string) {
  const who = await open(browser);
  await signUp(who.page, username);
  await who.page.getByRole('listitem').filter({ hasText: 'East High School Station' }).getByRole('button', { name: 'Ask to cover' }).click();
  const coordinator = await open(browser);
  await coordinator.page.goto('/login');
  await signIn(coordinator.page, 'admin', ADMIN_PASSWORD);
  await coordinator.page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Observers' }).click();
  await coordinator.page.getByRole('listitem').filter({ hasText: username }).filter({ hasText: 'Waiting' }).getByRole('button', { name: 'Approve' }).click();
  await coordinator.page.getByRole('listitem').filter({ hasText: `${username} wants` }).getByRole('button', { name: 'Approve' }).click();
  await coordinator.context.close();
  return who;
}

test('a report survives a lost connection, a reload and an expired session', async ({ browser }) => {
  const { context, page } = await approvedObserver(browser, 'observer_offline');
  await page.goto('/submit');
  await fillReport(page, await sheetPhoto(browser, 'East High'), [7, 6, 5, 4]);

  // Upload fails: kept on the phone, then sent by itself when the network returns.
  await context.setOffline(true);
  await send(page);
  await expect(page.getByText('Saved on this phone')).toBeVisible();
  await review(page, '22-submit-offline');
  await context.setOffline(false);
  await page.reload();
  await expect.poll(async () => (await (await page.request.get('/api/me/submissions')).json()).total).toBe(1);

  // Session lost while typing: sign in again and the draft is still there.
  await page.goto('/submit');
  await page.getByLabel('Contest').selectOption({ label: 'Gubernatorial' });
  await fillReport(page, await sheetPhoto(browser, 'East High G'), [3, 2, 1]);
  await context.clearCookies();
  await send(page);
  await expect(page).toHaveURL(/\/login\?expired=1&next=%2Fsubmit/);
  await review(page, '23-session-expired');
  await signIn(page, 'observer_offline', PASSWORD);
  await expect(page).toHaveURL(/\/submit/);
  await expect.poll(async () => (await (await page.request.get('/api/me/submissions')).json()).total).toBe(2);
  await context.close();
});

test('sign-in never redirects to another site', async ({ browser }) => {
  for (const next of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
    const { context, page } = await open(browser);
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    await signIn(page, 'admin', ADMIN_PASSWORD);
    await expect(page).toHaveURL('http://localhost:3600/admin');
    await context.close();
  }
});

test('pages carry security headers', async ({ request }) => {
  const headers = (await request.get('/')).headers();
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
});

test('a forged client address does not get round the sign-in limit', async ({ request }) => {
  const statuses = [];
  for (let i = 0; i < 7; i++) {
    const res = await request.post('/api/auth/login', {
      data: { username: 'forger_target', password: 'wrong-password' },
      headers: { 'x-forwarded-for': `203.0.113.${i}` },
    });
    statuses.push(res.status());
  }
  // Were the header believed, every attempt would look new and stay 401.
  expect(statuses.slice(-2)).toEqual([429, 429]);
});
