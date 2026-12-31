import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { NATIVE_ASSET_ADDRESS, parsePaymentRequest } from '@0xbow/privacy-pools-v2-sdk';
import { Conflict, PRICE } from './demo.ts';
import { readPair } from './requests.ts';

type Details = { title: string; studio: string; start: number; charge: string };
type Row = Details & { id: string; host: string; buyer: string | null; destination: string | null; closed: number; deadline: number; createdAt: number; pairedAt: number };
// Server-authoritative payment summary. No payment attempt can exist until the
// protocol adapter lands (Milestone 5), so status is derived from the link
// lifecycle only and never claims settlement. Amount is integer wei as a string.
export type PaymentSummary = {
  status: 'not_started' | 'expired' | 'not_applicable';
  reason: 'payments_paused' | 'request_expired' | 'booking_closed';
  amount: string;
  asset: 'tBNB';
  chainId: 97;
  attemptId: null;
  txHash: null;
};
export type RefundSummary = {
  status: 'none';
  reason: 'no_payment_made';
};
const fields = ['paymentId','noteAddressHashes','amount','tokenId','tag','paymentPubKey','expiresAt'];
function validate(text: string) {
  const original = JSON.parse(text);
  const request = parsePaymentRequest(text);
  if (Object.keys(original).length !== fields.length || !fields.every(k => Object.hasOwn(original, k)) ||
      !request.expiresAt || BigInt(request.amount) !== BigInt(PRICE) || request.noteAddressHashes.length !== 1 ||
      request.tokenId.toLowerCase() !== NATIVE_ASSET_ADDRESS.toLowerCase()) throw new Conflict('Invalid public request.');
  return request;
}
export function openLinks(path: string) {
  const db = new DatabaseSync(path);
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (version.user_version !== 0 && version.user_version !== 1) {
    db.close();
    throw new Conflict('Unsupported booking store version.');
  }
  db.exec(`CREATE TABLE IF NOT EXISTS links(id TEXT PRIMARY KEY, host TEXT NOT NULL, title TEXT NOT NULL,
    studio TEXT NOT NULL, start INTEGER NOT NULL, charge TEXT NOT NULL, chargeSlot TEXT UNIQUE NOT NULL,
    deadline INTEGER NOT NULL, buyer TEXT, destination TEXT, returnSlot TEXT UNIQUE, closed INTEGER DEFAULT 0,
    createdAt INTEGER NOT NULL DEFAULT 0, pairedAt INTEGER NOT NULL DEFAULT 0)`);
  // Existing pilot rows (user_version 0) gain the timestamp columns above;
  // 0 means "unknown" and must never be rendered as a real time.
  const columns = db.prepare(`SELECT name FROM pragma_table_info('links')`).all() as { name: string }[];
  for (const column of ['createdAt', 'pairedAt']) {
    if (!columns.some((c) => c.name === column))
      db.exec(`ALTER TABLE links ADD COLUMN ${column} INTEGER NOT NULL DEFAULT 0`);
  }
  if (version.user_version === 0) db.exec('PRAGMA user_version=1');
  function lookup(id: string) {
    const row = db.prepare('SELECT * FROM links WHERE id=?').get(id) as Row | undefined;
    if (!row) throw new Conflict('Booking link unavailable. Ask the organizer for a fresh link.');
    return row;
  }
  function expose(row: Row, session: string) {
    const { id, title, studio, start, charge, deadline } = row;
    const status = row.closed ? 'cancelled' : Date.now() >= deadline ? 'expired' : row.buyer ? 'paired' : 'open';
    const payment: PaymentSummary = {
      status: status === 'cancelled' ? 'not_applicable' : status === 'expired' ? 'expired' : 'not_started',
      reason: status === 'cancelled' ? 'booking_closed' : status === 'expired' ? 'request_expired' : 'payments_paused',
      amount: PRICE,
      asset: 'tBNB',
      chainId: 97,
      attemptId: null,
      txHash: null,
    };
    const refund: RefundSummary = { status: 'none', reason: 'no_payment_made' };
    return { id, title, studio, start, charge, status, deadline,
      createdAt: row.createdAt, pairedAt: row.pairedAt, payment, refund,
      destination: row.buyer === session || row.host === session ? row.destination : null };
  }
  return {
    close: () => db.close(),
    create(host: string, { title, studio, start, charge }: Details) {
      if (![title, studio].every(v => typeof v === 'string' && v.trim().length >= 2 && v.length <= 70) ||
          !Number.isSafeInteger(start) || start <= Date.now()) throw new Conflict('Enter a workshop, organizer and future date.');
      const request = validate(charge);
      const slot = BigInt(request.noteAddressHashes[0]).toString();
      const deadline = Number(request.expiresAt);
      if (start >= deadline) throw new Conflict('Choose a workshop date before the payment request expires.');
      const prior = db.prepare('SELECT * FROM links WHERE chargeSlot=? OR returnSlot=?').get(slot, slot) as Row | undefined;
      if (prior) {
        if (prior.host === host && prior.charge === charge && prior.title === title && prior.studio === studio && prior.start === start)
          return expose(prior, host);
        throw new Conflict('This request has already been used.');
      }
      const id = randomUUID();
      db.prepare('INSERT INTO links(id,host,title,studio,start,charge,chargeSlot,deadline,createdAt) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(id, host, title, studio, start, charge, slot, start, Date.now());
      return expose(lookup(id), host);
    },
    list(host: string) {
      return (db.prepare('SELECT * FROM links WHERE host=? ORDER BY rowid DESC').all(host) as Row[]).map(row => expose(row, host));
    },
    bookings(customer: string) {
      return (db.prepare('SELECT * FROM links WHERE buyer=? ORDER BY rowid DESC').all(customer) as Row[]).map(row => expose(row, customer));
    },
    view(session: string, id: string) { return expose(lookup(id), session); },
    pair(session: string, id: string, destination: string) {
      const row = lookup(id);
      if (row.closed || row.deadline <= Date.now()) throw new Conflict('Booking closed.');
      if (row.buyer === session && row.destination === destination) return expose(row, session);
      if (row.host === session || row.buyer) throw new Conflict('This link requires a separate buyer and an available seat.');
      const request = validate(destination);
      readPair(row.charge, destination, NATIVE_ASSET_ADDRESS);
      if (Number(request.expiresAt) <= row.start) throw new Conflict('Return request expires before the workshop.');
      const slot = BigInt(request.noteAddressHashes[0]).toString();
      const now = Date.now();
      const result = db.prepare(`UPDATE links SET buyer=?, destination=?, returnSlot=?, pairedAt=? WHERE id=? AND closed=0 AND buyer IS NULL
        AND deadline>? AND NOT EXISTS(SELECT 1 FROM links WHERE chargeSlot=? OR returnSlot=?)`)
        .run(session, destination, slot, now, id, now, slot, slot);
      if (result.changes !== 1) throw new Conflict('This booking or request is already in use.');
      return expose(lookup(id), session);
    },
    cancel(host: string, id: string) {
      if (!db.prepare('UPDATE links SET closed=1 WHERE host=? AND id=?').run(host, id).changes)
        throw new Conflict('Only the organizer can close this link.');
      return expose(lookup(id), host);
    },
  };
}
