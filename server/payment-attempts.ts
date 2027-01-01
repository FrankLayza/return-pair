import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export type PaymentReservation = {
  orderId: string;
  idempotencyKey: string;
  amount: string;
  asset: string;
  chainId: string;
  chargeFingerprint: string;
  initiatedBy: string;
};

export type PaymentAttemptStatus =
  | 'reserved'
  | 'submitting'
  | 'outcome_unknown'
  | 'confirmed'
  | 'failed';

export type PaymentAttempt = PaymentReservation & {
  id: string;
  status: PaymentAttemptStatus;
  txHash: string | null;
  failureReason: string | null;
  createdAt: number;
  updatedAt: number;
};

export type PaymentAttemptEvent = {
  id: number;
  attemptId: string;
  fromStatus: PaymentAttemptStatus | null;
  toStatus: PaymentAttemptStatus;
  txHash: string | null;
  reasonCode: string | null;
  createdAt: number;
};

function validate(reservation: PaymentReservation): void {
  if (!/^[1-9][0-9]{0,77}$/.test(reservation.amount) || BigInt(reservation.amount) > (1n << 256n) - 1n)
    throw new Error('A positive integer base-unit amount is required.');
  if (reservation.chainId !== '97')
    throw new Error('Payments are restricted to BSC Testnet (chain 97).');
  for (const value of [reservation.orderId, reservation.idempotencyKey, reservation.asset,
    reservation.chargeFingerprint, reservation.initiatedBy]) {
    if (typeof value !== 'string' || !value.trim() || value.length > 128)
      throw new Error('Payment reservation terms are incomplete.');
  }
}

function validateTxHash(txHash: string): string {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash))
    throw new Error('A confirmed payment requires a transaction hash.');
  return txHash.toLowerCase();
}

function validateReasonCode(reasonCode: string): string {
  if (!/^[a-z0-9_]{1,64}$/.test(reasonCode))
    throw new Error('A verified failure requires a reason code.');
  return reasonCode;
}

export function openPaymentAttempts(path: string, now: () => number = Date.now) {
  const db = new DatabaseSync(path, { timeout: 3000 });
  db.exec('PRAGMA foreign_keys=ON');
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (version.user_version !== 0 && version.user_version !== 1) {
    db.close();
    throw new Error('Unsupported payment attempt database version.');
  }
  if (version.user_version === 0) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`CREATE TABLE payment_attempts (
        id TEXT PRIMARY KEY, orderId TEXT NOT NULL, idempotencyKey TEXT NOT NULL UNIQUE,
        amount TEXT NOT NULL, asset TEXT NOT NULL, chainId TEXT NOT NULL,
        chargeFingerprint TEXT NOT NULL, initiatedBy TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('reserved','submitting','outcome_unknown','confirmed','failed')),
        txHash TEXT, failureReason TEXT,
        createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX one_active_payment_per_order
        ON payment_attempts(orderId) WHERE status <> 'failed';
      CREATE TABLE payment_attempt_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT, attemptId TEXT NOT NULL REFERENCES payment_attempts(id),
        fromStatus TEXT, toStatus TEXT NOT NULL, txHash TEXT, reasonCode TEXT,
        createdAt INTEGER NOT NULL
      );
      PRAGMA user_version=1`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      db.close();
      throw error;
    }
  }
  const byId = db.prepare('SELECT * FROM payment_attempts WHERE id=?');
  const byKey = db.prepare('SELECT * FROM payment_attempts WHERE idempotencyKey=?');
  const latestForOrder = db.prepare(
    `SELECT * FROM payment_attempts WHERE orderId=?
     ORDER BY createdAt DESC, rowid DESC LIMIT 1`);
  const activeForOrder = db.prepare(
    `SELECT * FROM payment_attempts WHERE orderId=? AND status <> 'failed'
     ORDER BY createdAt DESC, rowid DESC LIMIT 1`);
  const eventsForAttempt = db.prepare(
    'SELECT * FROM payment_attempt_events WHERE attemptId=? ORDER BY id ASC');
  const stuck = db.prepare(
    `SELECT * FROM payment_attempts
     WHERE status IN ('submitting','outcome_unknown') ORDER BY updatedAt ASC LIMIT ?`);
  const get = (id: string): PaymentAttempt | null => (byId.get(id) as PaymentAttempt | undefined) ?? null;
  const getForOrder = (orderId: string): PaymentAttempt | null =>
    (latestForOrder.get(orderId) as PaymentAttempt | undefined) ?? null;
  const getActiveForOrder = (orderId: string): PaymentAttempt | null =>
    (activeForOrder.get(orderId) as PaymentAttempt | undefined) ?? null;
  const recordEvent = (
    attemptId: string, fromStatus: PaymentAttemptStatus | null,
    toStatus: PaymentAttemptStatus, txHash: string | null, reasonCode: string | null,
    timestamp: number,
  ) => db.prepare(
    'INSERT INTO payment_attempt_events(attemptId,fromStatus,toStatus,txHash,reasonCode,createdAt) VALUES(?,?,?,?,?,?)',
  ).run(attemptId, fromStatus, toStatus, txHash, reasonCode, timestamp);

  function reserve(terms: PaymentReservation): PaymentAttempt {
    validate(terms);
    db.exec('BEGIN IMMEDIATE');
    try {
      const byExistingKey = byKey.get(terms.idempotencyKey) as PaymentAttempt | undefined;
      if (byExistingKey) {
        if (Object.entries(terms).some(([key, value]) => byExistingKey[key as keyof PaymentReservation] !== value))
          throw new Error('Idempotency key reused with different terms.');
        db.exec('COMMIT');
        return byExistingKey;
      }
      if (getActiveForOrder(terms.orderId))
        throw new Error('This order has an existing attempt. Reconcile it; do not send again.');
      const id = randomUUID();
      const timestamp = now();
      db.prepare(`INSERT INTO payment_attempts
        (id,orderId,idempotencyKey,amount,asset,chainId,chargeFingerprint,initiatedBy,status,txHash,failureReason,createdAt,updatedAt)
        VALUES (?,?,?,?,?,?,?,?,'reserved',NULL,NULL,?,?)`).run(
        id, terms.orderId, terms.idempotencyKey, terms.amount, terms.asset, terms.chainId,
        terms.chargeFingerprint, terms.initiatedBy, timestamp, timestamp,
      );
      recordEvent(id, null, 'reserved', null, null, timestamp);
      db.exec('COMMIT');
      return get(id)!;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function transition(
    id: string, from: PaymentAttemptStatus[], to: PaymentAttemptStatus,
    evidence: { txHash?: string; reasonCode?: string } = {},
  ): PaymentAttempt {
    const txHash = evidence.txHash !== undefined ? validateTxHash(evidence.txHash) : null;
    const reasonCode = evidence.reasonCode !== undefined ? validateReasonCode(evidence.reasonCode) : null;
    db.exec('BEGIN IMMEDIATE');
    try {
      const timestamp = now();
      const result = db.prepare(
        `UPDATE payment_attempts SET status=?, txHash=COALESCE(?,txHash),
           failureReason=COALESCE(?,failureReason), updatedAt=?
         WHERE id=? AND status IN (${from.map(() => '?').join(',')})`,
      ).run(to, txHash, reasonCode, timestamp, id, ...from);
      if (!result.changes) {
        db.exec('ROLLBACK');
        throw new Error('Payment attempt state changed or was not found. Reconcile the original attempt.');
      }
      recordEvent(id, from.length === 1 ? from[0] : null, to, txHash, reasonCode, timestamp);
      db.exec('COMMIT');
    } catch (error) {
      if ((error as { message?: string }).message?.includes('state changed')) throw error;
      try { db.exec('ROLLBACK'); } catch { /* already rolled back */ }
      throw error;
    }
    return get(id)!;
  }

  return {
    close: () => db.close(),
    get,
    getForOrder,
    getActiveForOrder,
    listEvents: (attemptId: string): PaymentAttemptEvent[] =>
      eventsForAttempt.all(attemptId) as PaymentAttemptEvent[],
    // Stuck candidates for the reconciliation worker, oldest first. Reserved
    // attempts are excluded: nothing was ever submitted for them.
    listStuck: (limit = 50): PaymentAttempt[] => stuck.all(limit) as PaymentAttempt[],
    reserve,
    markSubmitting: (id: string) => transition(id, ['reserved'], 'submitting'),
    markOutcomeUnknown: (id: string) => transition(id, ['submitting'], 'outcome_unknown'),
    markConfirmed: (id: string, txHash: string) =>
      transition(id, ['submitting'], 'confirmed', { txHash }),
    markFailedVerified: (id: string, reasonCode: string) =>
      transition(id, ['submitting'], 'failed', { reasonCode }),
    reconcileConfirmed: (id: string, txHash: string) =>
      transition(id, ['outcome_unknown'], 'confirmed', { txHash }),
    reconcileFailedVerified: (id: string, reasonCode: string) =>
      transition(id, ['outcome_unknown'], 'failed', { reasonCode }),
  };
}
export type PaymentAttemptsStore = ReturnType<typeof openPaymentAttempts>;
