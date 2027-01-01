import type { PaymentAttempt, PaymentAttemptsStore } from './payment-attempts.ts';
import type { RefundAttempt } from './refund-attempts.ts';
import type { openRefundAttempts } from './refund-attempts.ts';

type RefundAttemptsStore = ReturnType<typeof openRefundAttempts>;

// Reconciliation only ever *probes* the outcome of an existing attempt using
// its persisted identifier, transaction hash and authoritative chain/relayer
// state. There is deliberately no submit operation in this seam: a lost
// response can never cause a second transfer from here. A new submission is
// possible only through the stores' fresh-reserve path after a conclusive
// failure has been recorded.
export type ProbeResult =
  | { outcome: 'confirmed'; txHash: string }
  | { outcome: 'failed'; reasonCode: string }
  | { outcome: 'unknown' };

export type Probe<A> = (attempt: A) => Promise<ProbeResult>;

export type ReconcileReport = {
  examined: number;
  confirmed: number;
  failed: number;
  unknown: number;
  errors: number;
};

type TransitionStore = {
  markConfirmed: (id: string, txHash: string) => unknown;
  markFailedVerified: (id: string, reasonCode: string) => unknown;
  reconcileConfirmed: (id: string, txHash: string) => unknown;
  reconcileFailedVerified: (id: string, reasonCode: string) => unknown;
  markOutcomeUnknown: (id: string) => unknown;
};

type StuckAttempt = { id: string; status: string };

async function reconcileList<A extends StuckAttempt>(
  attempts: A[],
  probe: Probe<A>,
  store: TransitionStore,
): Promise<ReconcileReport> {
  const report: ReconcileReport = { examined: attempts.length, confirmed: 0, failed: 0, unknown: 0, errors: 0 };
  for (const attempt of attempts) {
    try {
      const result = await probe(attempt);
      if (result.outcome === 'confirmed') {
        if (attempt.status === 'submitting') store.markConfirmed(attempt.id, result.txHash);
        else store.reconcileConfirmed(attempt.id, result.txHash);
        report.confirmed++;
      } else if (result.outcome === 'failed') {
        if (attempt.status === 'submitting') store.markFailedVerified(attempt.id, result.reasonCode);
        else store.reconcileFailedVerified(attempt.id, result.reasonCode);
        report.failed++;
      } else {
        // Still unknown: a submitting attempt becomes explicitly unknown so
        // the lock is visible; an unknown attempt stays exactly as it was.
        if (attempt.status === 'submitting') store.markOutcomeUnknown(attempt.id);
        report.unknown++;
      }
    } catch {
      // A failing probe (or invalid evidence) resolves nothing. The attempt
      // remains locked for the next pass; never guess an outcome.
      report.errors++;
      report.unknown++;
    }
  }
  return report;
}

export function reconcilePayments(
  store: PaymentAttemptsStore,
  probe: Probe<PaymentAttempt>,
  limit = 50,
): Promise<ReconcileReport> {
  return reconcileList(store.listStuck(limit), probe, store);
}

export function reconcileRefunds(
  store: RefundAttemptsStore,
  probe: Probe<RefundAttempt>,
  limit = 50,
): Promise<ReconcileReport> {
  return reconcileList(store.listStuck(limit), probe, store);
}
