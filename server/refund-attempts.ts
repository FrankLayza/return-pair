import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export type RefundReservation = {
  orderId: string;
  idempotencyKey: string;
  amount: string;
  asset: string;
  destinationFingerprint: string;
  approvedBy: string;
};

export type RefundAttempt = RefundReservation & {
  id: string;
  status: 'reserved' | 'submitting' | 'outcome_unknown';
  createdAt: number;
  updatedAt: number;
};

function validate(reservation: RefundReservation): void {
  if (!/^[1-9][0-9]{0,77}$/.test(reservation.amount) || BigInt(reservation.amount) > (1n << 256n) - 1n)
    throw new Error('A positive integer base-unit amount is required.');
  for (const value of [reservation.orderId, reservation.idempotencyKey, reservation.asset,
    reservation.destinationFingerprint, reservation.approvedBy]) {
    if (typeof value !== 'string' || !value.trim() || value.length > 128)
      throw new Error('Refund reservation terms are incomplete.');
  }
}

export function openRefundAttempts(path: string, now: () => number = Date.now) {
  const db = new DatabaseSync(path, { timeout: 3000 });
  db.exec('PRAGMA foreign_keys=ON');
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (version.user_version !== 0 && version.user_version !== 1) {
    db.close();
    throw new Error('Unsupported refund attempt database version.');
  }
  if (version.user_version === 0) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`CREATE TABLE refund_attempts (
        id TEXT PRIMARY KEY, orderId TEXT NOT NULL UNIQUE, idempotencyKey TEXT NOT NULL UNIQUE,
        amount TEXT NOT NULL, asset TEXT NOT NULL, destinationFingerprint TEXT NOT NULL,
        approvedBy TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('reserved','submitting','outcome_unknown')),
        createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
      ); PRAGMA user_version=1`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      db.close();
      throw error;
    }
  }
  const byId = db.prepare('SELECT * FROM refund_attempts WHERE id=?');
  const byOrder = db.prepare('SELECT * FROM refund_attempts WHERE orderId=?');
  const byKey = db.prepare('SELECT * FROM refund_attempts WHERE idempotencyKey=?');
  const get = (id: string): RefundAttempt | null => (byId.get(id) as RefundAttempt | undefined) ?? null;
  const getForOrder = (orderId: string): RefundAttempt | null =>
    (byOrder.get(orderId) as RefundAttempt | undefined) ?? null;

  function reserve(terms: RefundReservation): RefundAttempt {
    validate(terms);
    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = getForOrder(terms.orderId);
      if (existing) {
        if (existing.idempotencyKey !== terms.idempotencyKey)
          throw new Error('This order has an existing attempt. Reconcile it; do not send again.');
        if (Object.entries(terms).some(([key, value]) => existing[key as keyof RefundReservation] !== value))
          throw new Error('Idempotency key reused with different terms.');
        db.exec('COMMIT');
        return existing;
      }
      if (byKey.get(terms.idempotencyKey)) throw new Error('Idempotency key belongs to another order.');
      const id = randomUUID();
      const timestamp = now();
      db.prepare(`INSERT INTO refund_attempts
        (id,orderId,idempotencyKey,amount,asset,destinationFingerprint,approvedBy,status,createdAt,updatedAt)
        VALUES (?,?,?,?,?,?,?,'reserved',?,?)`).run(
        id, terms.orderId, terms.idempotencyKey, terms.amount, terms.asset,
        terms.destinationFingerprint, terms.approvedBy, timestamp, timestamp,
      );
      db.exec('COMMIT');
      return get(id)!;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function transition(id: string, from: RefundAttempt['status'], to: RefundAttempt['status']): RefundAttempt {
    const result = db.prepare('UPDATE refund_attempts SET status=?,updatedAt=? WHERE id=? AND status=?')
      .run(to, now(), id, from);
    if (!result.changes) throw new Error('Refund attempt state changed or was not found. Reconcile the original attempt.');
    return get(id)!;
  }

  return {
    close: () => db.close(),
    get,
    getForOrder,
    reserve,
    markSubmitting: (id: string) => transition(id, 'reserved', 'submitting'),
    markOutcomeUnknown: (id: string) => transition(id, 'submitting', 'outcome_unknown'),
  };
}
