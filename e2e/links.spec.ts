import { test, expect, type Page } from '@playwright/test';

import { Wallet, getBytes } from 'ethers';
declare global {
  interface Window {
    signLogin(hex: string): Promise<string>;
  }
}

async function installWallet(page: Page) {
  const wallet = Wallet.createRandom();
  await page.exposeFunction('signLogin', (hex: string) => wallet.signMessage(getBytes(hex)));
  await page.addInitScript((address) => {
    Object.assign(window, {
      ethereum: {
        async request({ method, params }: { method: string; params: string[] }) {
          if (method === 'personal_sign' && params[1] === address.toLowerCase()) {
            return window.signLogin(params[0]);
          }
          if (method === 'eth_chainId') return '0x61';
          if (method === 'eth_getBlockByNumber')
            return { hash: '0x6d3c66c5357ec91d5c43af47e234a939b22557cbb552dc45bebbceeed90fbe34' };
          if (method === 'eth_getBalance') return '0x1234';
          if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [address];
          throw Error('Unexpected RPC');
        },
      },
    });
  }, wallet.address);
}

async function connect(page: Page, role: 'merchant' | 'customer') {
  await installWallet(page);
  await page.reload();
  await page.getByRole('button', { name: 'Connect wallet' }).click();
  await page.getByRole('button', { name: 'Browser wallet' }).click();
  await expect(page.getByText(/tBNB available/)).toBeVisible();
  await page.getByRole('button', { name: `Sign up as ${role}` }).click();
  await page.screenshot({ path: test.info().outputPath(`signup-${role}.png`), animations: 'disabled' });
  await page.getByRole('button', { name: 'Sign message' }).click();
  await expect(page.getByText(`Signed in as ${role}`, { exact: true })).toBeVisible();
}

test('organizer creates a link, separate browser prepares a private return, organizer closes the unpaid seat', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(240000);
  await page.goto('/app/merchant');
  await expect(page.getByRole('heading', { name: 'Workshop links' })).toBeVisible({ timeout: 5000 });
  await expect(page.getByRole('button', { name: 'Connect wallet' })).toBeEnabled({ timeout: 30000 });
  await page.getByRole('button', { name: 'Connect wallet' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/wallet extension/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Connect wallet' })).toBeFocused();
  await connect(page, 'merchant');
  await expect(page.getByText('Signed in as merchant')).toBeVisible();
  await page.getByRole('link', { name: 'My bookings' }).click();
  await expect(page.getByText(/active merchant session/)).toBeVisible();
  await page.getByRole('link', { name: 'Merchant workspace' }).click();
  await expect(page.getByText('Signed in as merchant')).toBeVisible();
  await page.getByRole('button', { name: 'Connect wallet' }).click();
  await page.getByRole('button', { name: 'Browser wallet' }).click();
  await page.getByLabel('Workshop name').fill('Making a handbound journal');
  await page.getByLabel('Organizer name').fill('Folio Studio');
  const date = new Date(Date.now() + 86400000);
  await page
    .getByLabel('Starts')
    .fill(new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  await page.screenshot({ path: info.outputPath('organizer.png'), fullPage: true });
  await page.getByRole('button', { name: 'Create booking link' }).click();
  await expect(page.getByRole('link', { name: 'View booking' })).toBeVisible({ timeout: 25000 });
  await expect(page.getByText('Waiting for guest — no one has claimed these links yet')).toBeVisible();
  await expect(page.getByText(/Total: 1\./)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Booking links created' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Link status' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'From link to saved return' })).toBeVisible();
  await page.getByLabel('Search your links').fill('handbound');
  await page.getByLabel('Search your links').press('Enter');
  await expect(page.getByRole('link', { name: 'View booking' })).toBeVisible();
  await page.getByLabel('Search your links').fill('no-such-workshop');
  await page.getByLabel('Search your links').press('Enter');
  await expect(page.getByText('No booking links match this search.')).toBeVisible();
  await page.getByLabel('Search your links').fill('');
  await page.getByLabel('Search your links').press('Enter');
  await expect(page.getByRole('link', { name: 'View booking' })).toBeVisible();
  const href = await page.getByRole('link', { name: 'View booking' }).getAttribute('href');
  const guest = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: 'reduce' });
  await guest.goto(new URL(href!.replace('/app/merchant/', '/book/'), page.url()).href);
  await guest.screenshot({ path: info.outputPath('invitation.png'), fullPage: true });
  await connect(guest, 'customer');
  const unauthorized = await guest.evaluate(() =>
    fetch('/api/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'list' }),
    }).then((res) => res.status),
  );
  expect(unauthorized).toBe(401);
  await guest.getByRole('button', { name: 'Save return request' }).click();
  await expect(guest.getByRole('heading', { name: 'Return request saved' })).toBeVisible({ timeout: 90000 });
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'Return request saved' })).toBeVisible();
  await expect(guest.getByText('Not started', { exact: true })).toBeVisible();
  await expect(guest.getByText(/Payments are paused/)).toBeVisible();
  await guest.screenshot({ path: info.outputPath('after-reload.png'), fullPage: true });
  await expect(guest.getByRole('button', { name: 'Check this device for my saved return' })).toBeVisible({ timeout: 60000 });
  await guest.getByRole('button', { name: 'Check this device for my saved return' }).click();
  await guest.getByRole('button', { name: 'Browser wallet' }).click();
  await expect(guest.getByText(/tBNB available/)).toBeVisible();
  await guest.getByRole('button', { name: 'Check this device for my saved return' }).click();
  await expect(guest.getByText(/Verified on this device/)).toBeVisible({ timeout: 25000 });
  await guest.screenshot({ path: info.outputPath('checkout.png'), fullPage: true });
  for (const p of [page, guest])
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await guest.getByRole('link', { name: 'My bookings' }).click();
  await expect(guest.getByRole('heading', { name: 'Making a handbound journal' })).toBeVisible();
  await guest.screenshot({ path: info.outputPath('history.png'), fullPage: true });
  await guest.getByRole('link', { name: 'View checkout' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('link', { name: 'View booking' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Browser wallet' }).click();
  await page.getByRole('button', { name: 'Sign message' }).click();
  await expect(page.getByRole('link', { name: 'View booking' })).toBeVisible();
  await expect(page.getByText(/Return saved — guest saved a return/)).toBeVisible();
  await page.reload();
  await expect(page.getByText('Return request saved')).toBeVisible();
  await page.getByRole('link', { name: 'View booking' }).click();
  await expect(page.getByRole('heading', { name: 'Booking detail' })).toBeVisible();
  await expect(page.getByText('Return destination fingerprint')).toBeVisible();
  await expect(page.getByText(/Return destination saved/)).toBeVisible();
  await page.getByRole('button', { name: 'Close link' }).click();
  await page.getByRole('button', { name: 'Confirm closure' }).click();
  await expect(page.getByText('Booking closed', { exact: true })).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole('heading', { name: 'Booking closed' })).toBeVisible();
  await guest.close();
});

for (const role of ['customer', 'merchant'] as const) {
  test(`Open app signs up a ${role}, resumes their workspace and supports returning sign-in`, async ({ page }) => {
    await installWallet(page);
    await page.goto('/app');
    const heading = page.getByRole('heading', { level: 1, name: role === 'merchant' ? 'Workshop links' : 'My bookings' });
    await expect(heading).toHaveCount(0);
    for (const action of ['Sign up', 'Sign in']) {
      if (action === 'Sign in') await page.getByRole('button', { name: action, exact: true }).click();
      await page.getByRole('button', { name: `${action} as ${role}` }).click();
      await page.getByRole('button', { name: 'Browser wallet' }).click();
      await expect(heading).toHaveCount(0);
      await page.getByRole('button', { name: 'Sign message' }).click();
      await expect(heading).toBeVisible();
      await expect(page.getByRole('button', { name: /0x/ })).toBeVisible();
      await page.reload();
      await expect(heading).toBeVisible();
      await page.getByRole('button', { name: 'Sign out', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
    }
  });
}
