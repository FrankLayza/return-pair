import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { NATIVE_ASSET_ADDRESS, parsePaymentRequest } from '@0xbow/privacy-pools-v2-sdk';
import { Conflict, PRICE } from './demo.ts';
import { readPair } from './requests.ts';

type Details = { title: string; studio: string; start: number; charge: string };
type Row = Details & { id: string; host: string; buyer: string | null; destination: string | null; closed: number; deadline: number; createdAt: number; pairedAt: number; closedAt: number };
export type LinkStatus = 'open' | 'paired' | 'cancelled' | 'expired';
export type LinkEvent = { type: 'created' | 'paired' | 'cancelled'; actor: 'merchant' | 'customer'; at: number };
// Link-lifecycle counts for the owning merchant only. These are booking-link
// states, not money: no payment has ever been submitted for these links.
export type MerchantOverview = {
  total: number;
  awaitingBuyer: number;
  returnSaved: number;
  closed: number;
  expired: number;
  // Funnel from lifecycle events: every link ever paired, even if later closed.
  funnel: { created: number; paired: number };
  // Links created per local day for the last 7 days (today last). Legacy rows
  // with createdAt=0 are excluded because their creation day is unknown.
  createdLast7Days: { label: string; count: number }[];
};
const LINK_STATUSES: LinkStatus[] = ['open', 'paired', 'cancelled', 'expired'];
function statusOf(row: Pick<Row, 'closed' | 'deadline' | 'buyer'>): LinkStatus {
  return row.closed ? 'cancelled' : Date.now() >= row.deadline ? 'expired' : row.buyer ? 'paired' : 'open';
}
function fingerprint(destination: string | null): string | null {
  return destination ? createHash('sha256').update(destination).digest('hex').slice(0, 16) : null;
}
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
  if (version.user_version !== 0 && version.user_version !== 1 && version.user_version !== 2) {
    db.close();
    throw new Conflict('Unsupported booking store version.');
  }
  db.exec(`CREATE TABLE IF NOT EXISTS links(id TEXT PRIMARY KEY, host TEXT NOT NULL, title TEXT NOT NULL,
    studio TEXT NOT NULL, start INTEGER NOT NULL, charge TEXT NOT NULL, chargeSlot TEXT UNIQUE NOT NULL,
    deadline INTEGER NOT NULL, buyer TEXT, destination TEXT, returnSlot TEXT UNIQUE, closed INTEGER DEFAULT 0,
    createdAt INTEGER NOT NULL DEFAULT 0, pairedAt INTEGER NOT NULL DEFAULT 0, closedAt INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS link_events(id INTEGER PRIMARY KEY AUTOINCREMENT,
    linkId TEXT NOT NULL REFERENCES links(id), type TEXT NOT NULL, actor TEXT NOT NULL,
    createdAt INTEGER NOT NULL)`);
  // Existing pilot rows gain any missing timestamp columns; 0 means "unknown"
  // and must never be rendered as a real time. Legacy rows with known
  // timestamps get matching lifecycle events backfilled exactly once.
  const columns = db.prepare(`SELECT name FROM pragma_table_info('links')`).all() as { name: string }[];
  for (const column of ['createdAt', 'pairedAt', 'closedAt']) {
    if (!columns.some((c) => c.name === column))
      db.exec(`ALTER TABLE links ADD COLUMN ${column} INTEGER NOT NULL DEFAULT 0`);
  }
  if (version.user_version < 2) {
    db.exec(`INSERT INTO link_events(linkId,type,actor,createdAt)
      SELECT id,'created','merchant',createdAt FROM links
      WHERE createdAt>0 AND NOT EXISTS(SELECT 1 FROM link_events WHERE linkId=links.id AND type='created');
      INSERT INTO link_events(linkId,type,actor,createdAt)
      SELECT id,'paired','customer',pairedAt FROM links
      WHERE buyer IS NOT NULL AND pairedAt>0 AND NOT EXISTS(SELECT 1 FROM link_events WHERE linkId=links.id AND type='paired');
      INSERT INTO link_events(linkId,type,actor,createdAt)
      SELECT id,'cancelled','merchant',closedAt FROM links
      WHERE closed=1 AND closedAt>0 AND NOT EXISTS(SELECT 1 FROM link_events WHERE linkId=links.id AND type='cancelled');
      PRAGMA user_version=2`);
  }
  function lookup(id: string) {
    const row = db.prepare('SELECT * FROM links WHERE id=?').get(id) as Row | undefined;
    if (!row) throw new Conflict('Booking link unavailable. Ask the organizer for a fresh link.');
    return row;
  }
  const recordEvent = (linkId: string, type: LinkEvent['type'], actor: LinkEvent['actor'], at: number) =>
    db.prepare('INSERT INTO link_events(linkId,type,actor,createdAt) VALUES(?,?,?,?)').run(linkId, type, actor, at);
  function expose(row: Row, session: string) {
    const { id, title, studio, start, charge, deadline } = row;
    const status = statusOf(row);
    const canSeeDestination = row.buyer === session || row.host === session;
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
      createdAt: row.createdAt, pairedAt: row.pairedAt, closedAt: row.closedAt, payment, refund,
      destinationFingerprint: canSeeDestination ? fingerprint(row.destination) : null,
      destination: canSeeDestination ? row.destination : null };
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
      const now = Date.now();
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('INSERT INTO links(id,host,title,studio,start,charge,chargeSlot,deadline,createdAt) VALUES(?,?,?,?,?,?,?,?,?)')
          .run(id, host, title, studio, start, charge, slot, start, now);
        recordEvent(id, 'created', 'merchant', now);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return expose(lookup(id), host);
    },
    list(host: string, filters: { query?: unknown; status?: unknown } = {}) {
      const query = typeof filters.query === 'string' ? filters.query.trim().toLowerCase().slice(0, 70) : '';
      const status = typeof filters.status === 'string' && filters.status ? filters.status : null;
      if (status !== null && !LINK_STATUSES.includes(status as LinkStatus))
        throw new Conflict('Unknown booking filter.');
      return (db.prepare('SELECT * FROM links WHERE host=? ORDER BY rowid DESC').all(host) as Row[])
        .filter(row => (!status || statusOf(row) === status) &&
          (!query || row.title.toLowerCase().includes(query) || row.studio.toLowerCase().includes(query)))
        .map(row => expose(row, host));
    },
    overview(host: string): MerchantOverview {
      const rows = db.prepare('SELECT * FROM links WHERE host=?').all(host) as Row[];
      const counts = { total: 0, awaitingBuyer: 0, returnSaved: 0, closed: 0, expired: 0 };
      const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const days: { label: string; count: number }[] = [];
      for (let offset = 6; offset >= 0; offset--) {
        const day = new Date(Date.now() - offset * 86400000);
        days.push({ label: day.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), count: 0 });
      }
      const labelByKey = new Map(days.map((day, i) => {
        const d = new Date(Date.now() - (6 - i) * 86400000);
        return [dayKey(d), day];
      }));
      for (const row of rows) {
        counts.total++;
        const status = statusOf(row);
        if (status === 'open') counts.awaitingBuyer++;
        else if (status === 'paired') counts.returnSaved++;
        else if (status === 'cancelled') counts.closed++;
        else counts.expired++;
        if (row.createdAt > 0) {
          const bucket = labelByKey.get(dayKey(new Date(row.createdAt)));
          if (bucket) bucket.count++;
        }
      }
      const paired = db.prepare(
        `SELECT COUNT(*) AS n FROM link_events e JOIN links l ON l.id=e.linkId
         WHERE l.host=? AND e.type='paired'`,
      ).get(host) as { n: number };
      return {
        ...counts,
        funnel: { created: counts.total, paired: paired.n },
        createdLast7Days: days,
      };
    },
    detail(host: string, id: string) {
      const row = lookup(id);
      // Another merchant must not learn whether this id exists.
      if (row.host !== host) throw new Conflict('Booking link unavailable. Ask the organizer for a fresh link.');
      const events = db.prepare('SELECT type,actor,createdAt FROM link_events WHERE linkId=? ORDER BY id ASC')
        .all(id) as { type: LinkEvent['type']; actor: LinkEvent['actor']; createdAt: number }[];
      return { ...expose(row, host), events: events.map((e) => ({ type: e.type, actor: e.actor, at: e.createdAt })) };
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
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = db.prepare(`UPDATE links SET buyer=?, destination=?, returnSlot=?, pairedAt=? WHERE id=? AND closed=0 AND buyer IS NULL
          AND deadline>? AND NOT EXISTS(SELECT 1 FROM links WHERE chargeSlot=? OR returnSlot=?)`)
          .run(session, destination, slot, now, id, now, slot, slot);
        if (result.changes !== 1) throw new Conflict('This booking or request is already in use.');
        recordEvent(id, 'paired', 'customer', now);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return expose(lookup(id), session);
    },
    cancel(host: string, id: string) {
      const row = lookup(id);
      if (row.host !== host) throw new Conflict('Only the organizer can close this link.');
      // Re-closing is idempotent: no second event, no timestamp change.
      if (row.closed) return expose(row, host);
      const now = Date.now();
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = db.prepare('UPDATE links SET closed=1, closedAt=? WHERE host=? AND id=? AND closed=0')
          .run(now, host, id);
        if (result.changes !== 1) throw new Conflict('Only the organizer can close this link.');
        recordEvent(id, 'cancelled', 'merchant', now);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return expose(lookup(id), host);
    },
  };
}
