import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { getAddress, verifyMessage } from 'ethers';
import { Conflict } from './demo.ts';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const sessionLifetime = 24 * 3600_000;
function checkRole(role: string) {
  if (role !== 'merchant' && role !== 'customer')
    throw new Conflict('Choose a merchant or customer account.');
}
type Profile = { id: string; address: string; role: string };

export function openAccounts(path: string, now = Date.now) {
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, address TEXT UNIQUE NOT NULL);
    CREATE TABLE IF NOT EXISTS memberships(id TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY(id, role));
    CREATE TABLE IF NOT EXISTS challenges(nonce TEXT PRIMARY KEY, browser TEXT NOT NULL, origin TEXT NOT NULL,
      message TEXT NOT NULL, address TEXT NOT NULL, role TEXT NOT NULL, mode TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, id TEXT NOT NULL, role TEXT NOT NULL, expires INTEGER NOT NULL);`);
  return {
    close: () => db.close(),
    challenge(
      browser: string,
      origin: string,
      { role, mode, address }: { role: string; mode: string; address: string },
    ) {
      checkRole(role);
      if (mode !== 'signup' && mode !== 'signin') throw new Conflict('Choose sign up or sign in.');
      const account = getAddress(address);
      const nonce = randomBytes(16).toString('hex');
      const issued = now(),
        expires = issued + 5 * 60_000;
      const action = mode === 'signup' ? 'Create a' : 'Sign in to your';
      const message = [
        `${new URL(origin).host} wants you to sign in with your Ethereum account:`,
        account,
        '',
        `${action} Return Pair ${role} account. No transaction or payment.`,
        '',
        `URI: ${origin}`,
        'Version: 1',
        'Chain ID: 97',
        `Nonce: ${nonce}`,
        `Issued At: ${new Date(issued).toISOString()}`,
        `Expiration Time: ${new Date(expires).toISOString()}`,
      ].join('\n');
      db.prepare('DELETE FROM challenges WHERE expires<=? OR browser=?').run(issued, hash(browser));
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(issued);
      db.prepare('INSERT INTO challenges VALUES(?,?,?,?,?,?,?,?)').run(
        nonce,
        hash(browser),
        origin,
        message,
        account.toLowerCase(),
        role,
        mode,
        expires,
      );
      return { nonce, message };
    },
    verify(browser: string, origin: string, { nonce, signature }: { nonce: string; signature: string }) {
      const c = db
        .prepare(`DELETE FROM challenges WHERE nonce=? AND browser=? AND origin=? RETURNING *`)
        .get(nonce, hash(browser), origin) as
        | { message: string; address: string; role: string; mode: string; expires: number }
        | undefined;
      if (!c || c.expires <= now()) throw new Conflict('Sign-in request expired. Please try again.');
      try {
        if (verifyMessage(c.message, signature).toLowerCase() !== c.address) throw Error();
      } catch {
        throw new Conflict('Could not verify the wallet signature. Try again.');
      }
      const existing = db.prepare('SELECT id FROM accounts WHERE address=?').get(c.address) as
        | { id: string }
        | undefined;
      const id = existing?.id ?? randomUUID();
      const registered = db.prepare('SELECT 1 FROM memberships WHERE id=? AND role=?').get(id, c.role);
      if (c.mode === 'signup' && registered)
        throw new Conflict(`You have a ${c.role} account. Sign in with this wallet.`);
      if (c.mode === 'signin' && !registered)
        throw new Conflict(`No ${c.role} account for this wallet. Sign up first.`);
      const token = randomBytes(32).toString('hex');
      db.exec('BEGIN');
      try {
        if (!existing) db.prepare('INSERT INTO accounts VALUES(?,?)').run(id, c.address);
        if (!registered) db.prepare('INSERT INTO memberships VALUES(?,?)').run(id, c.role);
        db.prepare('DELETE FROM sessions WHERE token=?').run(hash(browser));
        db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(
          hash(token),
          id,
          c.role,
          now() + sessionLifetime,
        );
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return { token, profile: { id, address: c.address, role: c.role } };
    },
    profile(token: string, role: string) {
      checkRole(role);
      return (
        (db
          .prepare(
            `SELECT id,address,role FROM sessions JOIN accounts USING(id)
        WHERE token=? AND role=? AND expires>?`,
          )
          .get(hash(token), role, now()) as Profile | undefined) ?? null
      );
    },
    logout(token: string) {
      db.prepare('DELETE FROM sessions WHERE token=?').run(hash(token));
      db.prepare('DELETE FROM challenges WHERE browser=?').run(hash(token));
    },
  };
}
