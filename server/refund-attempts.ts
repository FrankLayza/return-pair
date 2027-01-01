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

export type RefundAttemptStatus =
  | 'reserved'
  | 'submitting'
  | 'outcome_unknown'
  | 'confirmed'
  | 'failed';

export type RefundAttempt = RefundReservation & {
  id: string;
  status: RefundAttemptStatus;
  txHash: string | null;
  failureReason: string | null;
  createdAt: number;
  updatedAt: number;
};

export type RefundAttemptEvent = {
  id: number;
  attemptId: string;
  fromStatus: RefundAttemptStatus | null;
  toStatus: RefundAttemptStatus;
  txHash: string | null;
  reasonCode: string | null;
  createdAt: number;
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

function validateTxHash(txHash: string): string {
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash))
    throw new Error('A confirmed refund requires a transaction hash.');
  return txHash.toLowerCase();
}

function validateReasonCode(reasonCode: string): string {
  if (!/^[a-z0-9_]{1,64}$/.test(reasonCode))
    throw new Error('A verified failure requires a reason code.');
  return reasonCode;
}

const CREATE_ATTEMPTS = `CREATE TABLE refund_attempts (
  id TEXT PRIMARY KEY, orderId TEXT NOT NULL, idempotencyKey TEXT NOT NULL UNIQUE,
  amount TEXT NOT NULL, asset TEXT NOT NULL, destinationFingerprint TEXT NOT NULL,
  approvedBy TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('reserved','submitting','outcome_unknown','confirmed','failed')),
  txHash TEXT, failureReason TEXT,
  createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
)`;
const CREATE_EVENTS = `CREATE TABLE refund_attempt_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, attemptId TEXT NOT NULL REFERENCES refund_attempts(id),
  fromStatus TEXT, toStatus TEXT NOT NULL, txHash TEXT, reasonCode TEXT,
  createdAt INTEGER NOT NULL
)`;
const CREATE_ACTIVE_INDEX =
  `CREATE UNIQUE INDEX one_active_refund_per_order
   ON refund_attempts(orderId) WHERE status <> 'failed'`;

export function openRefundAttempts(path: string, now: () => number = Date.now) {
  const db = new DatabaseSync(path, { timeout: 3000 });
  db.exec('PRAGMA foreign_keys=ON');
  const version = db.prepare('PRAGMA user_version').get() as { user_version: number };
  if (version.user_version !== 0 && version.user_version !== 1 && version.user_version !== 2) {
    db.close();
    throw new Error('Unsupported refund attempt database version.');
  }
  if (version.user_version === 0) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`${CREATE_ATTEMPTS};
        ${CREATE_ACTIVE_INDEX};
        ${CREATE_EVENTS};
        PRAGMA user_version=2`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      db.close();
      throw error;
    }
  } else if (version.user_version === 1) {
    // v1 had UNIQUE(orderId) inline and only reserved/submitting/outcome_unknown.
    // Rebuild so a conclusively failed attempt no longer blocks a fresh approval,
    // while the partial index still allows at most one active attempt per order.
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`CREATE TABLE refund_attempts_v2 (
        id TEXT PRIMARY KEY, orderId TEXT NOT NULL, idempotencyKey TEXT NOT NULL UNIQUE,
        amount TEXT NOT NULL, asset TEXT NOT NULL, destinationFingerprint TEXT NOT NULL,
        approvedBy TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('reserved','submitting','outcome_unknown','confirmed','failed')),
        txHash TEXT, failureReason TEXT,
        createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
      );
      INSERT INTO refund_attempts_v2
        (id,orderId,idempotencyKey,amount,asset,destinationFingerprint,approvedBy,status,txHash,failureReason,createdAt,updatedAt)
      SELECT id,orderId,idempotencyKey,amount,asset,destinationFingerprint,approvedBy,status,NULL,NULL,createdAt,updatedAt
        FROM refund_attempts;
      DROP TABLE refund_attempts;
      ALTER TABLE refund_attempts_v2 RENAME TO refund_attempts;
      ${CREATE_ACTIVE_INDEX};
      ${CREATE_EVENTS};
      PRAGMA user_version=2`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      db.close();
      throw error;
    }
  }
  const byId = db.prepare('SELECT * FROM refund_attempts WHERE id=?');
  const byKey = db.prepare('SELECT * FROM refund_attempts WHERE idempotencyKey=?');
  const latestForOrder = db.prepare(
    `SELECT * FROM refund_attempts WHERE orderId=?
     ORDER BY createdAt DESC, rowid DESC LIMIT 1`);
  const activeForOrder = db.prepare(
    `SELECT * FROM refund_attempts WHERE orderId=? AND status <> 'failed'
     ORDER BY createdAt DESC, rowid DESC LIMIT 1`);
  const eventsForAttempt = db.prepare(
    'SELECT * FROM refund_attempt_events WHERE attemptId=? ORDER BY id ASC');
  const stuck = db.prepare(
    `SELECT * FROM refund_attempts
     WHERE status IN ('submitting','outcome_unknown') ORDER BY updatedAt ASC LIMIT ?`);
  const get = (id: string): RefundAttempt | null => (byId.get(id) as RefundAttempt | undefined) ?? null;
  const getForOrder = (orderId: string): RefundAttempt | null =>
    (latestForOrder.get(orderId) as RefundAttempt | undefined) ?? null;
  const getActiveForOrder = (orderId: string): RefundAttempt | null =>
    (activeForOrder.get(orderId) as RefundAttempt | undefined) ?? null;
  const recordEvent = (
    attemptId: string, fromStatus: RefundAttemptStatus | null,
    toStatus: RefundAttemptStatus, txHash: string | null, reasonCode: string | null,
    timestamp: number,
  ) => db.prepare(
    'INSERT INTO refund_attempt_events(attemptId,fromStatus,toStatus,txHash,reasonCode,createdAt) VALUES(?,?,?,?,?,?)',
  ).run(attemptId, fromStatus, toStatus, txHash, reasonCode, timestamp);

  function reserve(terms: RefundReservation): RefundAttempt {
    validate(terms);
    db.exec('BEGIN IMMEDIATE');
    try {
      const byExistingKey = byKey.get(terms.idempotencyKey) as RefundAttempt | undefined;
      if (byExistingKey) {
        if (Object.entries(terms).some(([key, value]) => byExistingKey[key as keyof RefundReservation] !== value))
          throw new Error('Idempotency key reused with different terms.');
        db.exec('COMMIT');
        return byExistingKey;
      }
      // A conclusively failed attempt releases the order for a fresh approval
      // (new idempotency key); any active or confirmed attempt still blocks.
      if (getActiveForOrder(terms.orderId))
        throw new Error('This order has an existing attempt. Reconcile it; do not send again.');
      const id = randomUUID();
      const timestamp = now();
      db.prepare(`INSERT INTO refund_attempts
        (id,orderId,idempotencyKey,amount,asset,destinationFingerprint,approvedBy,status,txHash,failureReason,createdAt,updatedAt)
        VALUES (?,?,?,?,?,?,?,'reserved',NULL,NULL,?,?)`).run(
        id, terms.orderId, terms.idempotencyKey, terms.amount, terms.asset,
        terms.destinationFingerprint, terms.approvedBy, timestamp, timestamp,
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
    id: string, from: RefundAttemptStatus[], to: RefundAttemptStatus,
    evidence: { txHash?: string; reasonCode?: string } = {},
  ): RefundAttempt {
    const txHash = evidence.txHash !== undefined ? validateTxHash(evidence.txHash) : null;
    const reasonCode = evidence.reasonCode !== undefined ? validateReasonCode(evidence.reasonCode) : null;
    db.exec('BEGIN IMMEDIATE');
    try {
      const timestamp = now();
      const result = db.prepare(
        `UPDATE refund_attempts SET status=?, txHash=COALESCE(?,txHash),
           failureReason=COALESCE(?,failureReason), updatedAt=?
         WHERE id=? AND status IN (${from.map(() => '?').join(',')})`,
      ).run(to, txHash, reasonCode, timestamp, id, ...from);
      if (!result.changes) {
        db.exec('ROLLBACK');
        throw new Error('Refund attempt state changed or was not found. Reconcile the original attempt.');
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
    listEvents: (attemptId: string): RefundAttemptEvent[] =>
      eventsForAttempt.all(attemptId) as RefundAttemptEvent[],
    // Stuck candidates for the reconciliation worker, oldest first. Reserved
    // attempts are excluded: nothing was ever submitted for them.
    listStuck: (limit = 50): RefundAttempt[] => stuck.all(limit) as RefundAttempt[],
    reserve,
    markSubmitting: (id: string) => transition(id, ['reserved'], 'submitting'),
    markOutcomeUnknown: (id: string) => transition(id, ['submitting'], 'outcome_unknown'),
    // Terminal transitions require reconciled evidence: a transaction hash for
    // confirmation, or a reason code only after the provider/chain conclusively
    // shows the attempt cannot settle. Timeout alone never reaches these.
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
