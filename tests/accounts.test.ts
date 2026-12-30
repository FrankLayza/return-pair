import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Wallet } from 'ethers';
import { openAccounts } from '../server/accounts.ts';

const origin = 'http://127.0.0.1:5173';
test('a role requires a signed, single-use challenge and supports returning users and logout', async (t) => {
  let now = Date.now();
  const accounts = openAccounts(':memory:', () => now);
  t.after(accounts.close);
  const wallet = Wallet.createRandom();
  const request = { role: 'merchant', mode: 'signup', address: wallet.address };
  const challenge = () => accounts.challenge('browser', origin, request);
  const first = challenge();
  assert.match(first.message, /Chain ID: 97/);
  assert.match(first.message, /merchant/);
  const signature = await wallet.signMessage(first.message);
  const verify = () => accounts.verify('browser', origin, { nonce: first.nonce, signature });
  assert.throws(() => accounts.verify('other', origin, { nonce: first.nonce, signature }));
  const session = verify();
  assert.throws(verify);
  assert.equal(accounts.profile(session.token, 'merchant')?.id, session.profile.id);
  assert.equal(accounts.profile(session.token, 'customer'), null);
  accounts.logout(session.token);
  assert.equal(accounts.profile(session.token, 'merchant'), null);
  async function authenticate(mode: string, role: string) {
    const c = accounts.challenge('browser', origin, { ...request, mode, role });
    return accounts.verify('browser', origin, {
      nonce: c.nonce,
      signature: await wallet.signMessage(c.message),
    });
  }
  await assert.rejects(authenticate('signin', 'customer'), /Sign up/);
  await assert.rejects(authenticate('signup', 'merchant'), /Sign in/);
  const returned = await authenticate('signin', 'merchant');
  assert.equal(returned.profile.id, session.profile.id);
  assert.equal((await authenticate('signup', 'customer')).profile.id, session.profile.id);
  const bad = challenge();
  const wrong = await Wallet.createRandom().signMessage(bad.message);
  assert.throws(
    () => accounts.verify('browser', origin, { nonce: bad.nonce, signature: wrong }),
    /signature/,
  );
  const expired = challenge();
  const signed = await wallet.signMessage(expired.message);
  now += 6 * 60_000;
  assert.throws(
    () => accounts.verify('browser', origin, { nonce: expired.nonce, signature: signed }),
    /expired/,
  );
  now += 25 * 3600_000;
  assert.equal(accounts.profile(returned.token, 'merchant'), null);
});
