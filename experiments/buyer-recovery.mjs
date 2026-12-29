// Local rehearsal only. The test runner holds a random 32-byte unlock code
// separately from this one-checkout snapshot. Never use a password here.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

function binding({ owner, chainId, vault, order }) {
  return Buffer.from(JSON.stringify(['return-pair:buyer:v1', chainId, vault, owner, order]));
}

export async function saveRecovery(file, code, scope, state) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', code, nonce);
  cipher.setAAD(binding(scope));
  const body = Buffer.concat([cipher.update(JSON.stringify(state), 'utf8'), cipher.final()]);
  // A failed or partial write must block payment. Never overwrite an earlier checkout.
  await writeFile(file, Buffer.concat([nonce, cipher.getAuthTag(), body]),
    { flag: 'wx', mode: 0o600, flush: true });
}

export async function loadRecovery(file, code, scope) {
  try {
    const bytes = await readFile(file);
    const decipher = createDecipheriv('aes-256-gcm', code, bytes.subarray(0, 12), { authTagLength: 16 });
    decipher.setAAD(binding(scope));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const body = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw Error('Buyer recovery unavailable. Keep the original checkout and do not pay again.');
  }
}
