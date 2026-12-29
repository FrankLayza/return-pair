import { test, expect, type Page } from '@playwright/test';

async function connect(page: Page, digit: string) {
  await page.evaluate(digit => {
    Object.assign(window, { ethereum: { async request({ method }: { method: string }) {
      if (method === 'eth_chainId') return '0x61';
      if (method === 'eth_getBlockByNumber') return { hash: '0x6d3c66c5357ec91d5c43af47e234a939b22557cbb552dc45bebbceeed90fbe34' };
      if (method === 'eth_getBalance') return '0x1234';
      if (method === 'eth_accounts' || method === 'eth_requestAccounts') return ['0x' + digit.repeat(40)];
      throw Error('Unexpected RPC');
    } } });
  }, digit);
  await page.getByRole('button', { name: 'Connect wallet' }).click();
  await expect(page.getByText(/tBNB available/)).toBeVisible();
}

test('organizer creates a link, separate browser prepares a private return, organizer closes the unpaid seat', async ({ page, browser }, info) => {
  test.setTimeout(90000);
  await page.goto('/app');
  await expect(page.getByRole('heading', { name: 'Workshop links' })).toBeVisible({ timeout: 5000 });
  await page.getByRole('button', { name: 'Connect wallet' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText(/wallet extension/)).toBeVisible();
  await connect(page, 'a');
  await page.getByLabel('Workshop name').fill('Making a handbound journal');
  await page.getByLabel('Organizer name').fill('Folio Studio');
  const date = new Date(Date.now() + 86400000);
  await page.getByLabel('Starts').fill(new Date(+date - date.getTimezoneOffset()*60000).toISOString().slice(0,16));
  await page.screenshot({ path: info.outputPath('organizer.png'), fullPage: true });
  await page.getByRole('button', { name: 'Create booking link' }).click();
  await expect(page.getByRole('link', { name: 'View checkout' })).toBeVisible({ timeout: 25000 });
  const href = await page.getByRole('link', { name: 'View checkout' }).getAttribute('href');
  const guest = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: 'reduce' });
  await guest.goto(new URL(href!,page.url()).href);
  await connect(guest, 'b');
  await guest.getByRole('button', { name: 'Save return request' }).click();
  await expect(guest.getByText('Return request saved')).toBeVisible({ timeout: 25000 });
  await guest.reload();
  await expect(guest.getByText('Return request saved')).toBeVisible();
  await expect(guest.getByText('Unpaid', { exact: true })).toBeVisible();
  await guest.screenshot({ path: info.outputPath('checkout.png'), fullPage: true });
  for (const p of [page,guest]) expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.reload();
  await expect(page.getByText('Return request saved')).toBeVisible();
  await page.getByRole('button', { name: 'Close link' }).click();
  await page.getByRole('button', { name: 'Confirm closure' }).click();
  await guest.reload();
  await expect(guest.getByText('Booking closed')).toBeVisible();
  await guest.close();
});
