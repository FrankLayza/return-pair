import { expect, test } from '@playwright/test';
import { genesis } from '../src/testnet';
declare global {
  interface Window {
    calls: string[];
    events: EventTarget;
  }
}

test('choose a wallet, approve testnet switching and disconnect without losing the draft', async ({
  page,
}, info) => {
  await page.addInitScript((hash) => {
    let chain = '0x1',
      declined = false;
    const calls: string[] = [];
    const events = new EventTarget();
    const provider = {
      on: events.addEventListener.bind(events),
      removeListener: events.removeEventListener.bind(events),
      async request({ method, params }: { method: string; params: { chainId: string }[] }) {
        calls.push(method);
        if (method === 'eth_chainId') return chain;
        if (method === 'wallet_switchEthereumChain' && params[0].chainId === '0x61') {
          if (!declined) {
            declined = true;
            throw { code: 4001 };
          }
          chain = '0x61';
          events.dispatchEvent(new Event('chainChanged'));
          return null;
        }
        if (method === 'eth_getBlockByNumber') return { hash };
        if (method === 'eth_getBalance') return '0x16345785d8a0000';
        if (method === 'eth_accounts' || method === 'eth_requestAccounts') return ['0x' + 'a'.repeat(40)];
        throw Error('Unexpected RPC');
      },
    };
    Object.assign(window, { calls, events });
    const other = {
      request: async () => {
        calls.push('wrong wallet');
      },
    };
    window.addEventListener('eip6963:requestProvider', () => {
      for (const [name, wallet] of [
        ['First wallet', other],
        ['Studio wallet', provider],
        ['Studio wallet', provider],
      ] as const) {
        window.dispatchEvent(
          new CustomEvent('eip6963:announceProvider', {
            detail: { info: { name, uuid: name }, provider: wallet },
          }),
        );
      }
    });
  }, genesis);
  await page.goto('/app/merchant');
  await page.getByLabel('Workshop name').fill('Landscape printmaking');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const calls = () => page.evaluate(() => window.calls);
  await button('Connect wallet').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(button('First wallet')).toBeVisible();
  await expect(button('Studio wallet')).toHaveCount(1);
  expect(await calls()).toEqual([]);
  await page.screenshot({ path: info.outputPath('picker.png') });
  await button('Studio wallet').focus();
  await page.keyboard.press('Enter');
  const switchNetwork = button('Switch to BSC Testnet');
  await expect(switchNetwork).toBeVisible();
  expect(await calls()).toEqual(['eth_chainId']);
  await switchNetwork.click();
  await expect(dialog.getByRole('alert')).toContainText('declined');
  await page.screenshot({ path: info.outputPath('declined.png') });
  await switchNetwork.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('0.1 tBNB available in connected wallet')).toBeVisible();
  expect(await calls()).not.toContain('wrong wallet');
  expect((await calls()).filter((c) => c === 'eth_requestAccounts')).toHaveLength(1);
  await page.getByRole('button', { name: /0xaaaa/ }).click();
  await page.screenshot({ path: info.outputPath('connected.png') });
  await button('Disconnect wallet').click();
  await expect(button('Connect wallet')).toBeVisible();
  await expect(page.getByLabel('Workshop name')).toHaveValue('Landscape printmaking');
  await button('Connect wallet').click();
  await button('Studio wallet').click();
  await expect(dialog).toBeHidden();
  await page.evaluate(() => window.events.dispatchEvent(new Event('accountsChanged')));
  await expect(button('Connect wallet')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Wallet changed' })).toContainText('Wallet changed');
});

test('customer signup can be cancelled while a wallet is pending without signing or losing focus', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/app/bookings');
  await page.evaluate(() => {
    window.calls = [];
    Object.assign(window, {
      ethereum: {
        async request({ method }: { method: string }) {
          window.calls.push(method);
          if (method === 'eth_chainId') return '0x61';
          if (method === 'eth_requestAccounts')
            return new Promise((resolve) =>
              window.addEventListener('resume', () => resolve(['0x' + 'a'.repeat(40)]), { once: true }),
            );
          return null;
        },
      },
    });
  });
  const trigger = page.getByRole('button', { name: 'Sign up as customer' });
  await trigger.click();
  const picker = page.getByRole('button', { name: 'Browser wallet' });
  await picker.click();
  await expect(picker).toBeDisabled();
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('Approve');
  await page.screenshot({ path: info.outputPath('pending.png') });
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await page.evaluate(() => window.dispatchEvent(new Event('resume')));
  expect(await page.evaluate(() => window.calls)).not.toContain('personal_sign');
  await expect(page.getByRole('button', { name: 'Connect wallet' })).toBeVisible();
});

 test('remote wallet option keeps local sign-up available when Reown is unconfigured', async ({page}) => {
  await page.goto('/app');
  await page.getByRole('button', {name:'Sign up as merchant'}).click();
  const option = page.getByRole('button', {name:/WalletConnect/});
  await expect(option).toBeVisible();
  if (await option.isDisabled()) await expect(page.getByText(/QR pairing is unavailable/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'Sign up as merchant'})).toBeFocused();
});
