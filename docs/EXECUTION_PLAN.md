# Return Pair execution plan

Baseline: remote `main` at `ad12b99` (31 December 2026). This plan is not a release certification. See [status](IMPLEMENTATION_STATUS.md), [protocol gate](PROTOCOL_FEASIBILITY.md), and the existing [BNB testnet evidence](../BNB-TESTNET.md).

## Existing architecture and status

| Boundary | Actual implementation | Gap |
| --- | --- | --- |
| Web | React 19, Vite 7, Tailwind 3; `/`, `/app`, `/app/merchant`, `/app/bookings`, `/book/:id`, `/demo`, `/halo` (`src/main.tsx`, `src/Workshops.tsx`) | No live dashboard, checkout payment, buyer discovery or refund screens. `/halo` is an illustrative design preview. |
| Wallet and identity | Injected EIP-6963 and optional Reown, chain-97 checks (`src/Wallet.tsx`, `src/testnet.ts`); challenge/signature/session and role checks (`server/accounts.ts`, `vite.config.ts`) | Local-only cookie-auth pilot, no hosted session configuration, rate limits, account recovery or production auth review. Wallet connection alone is not sign-in. |
| Booking | SQLite `links` with one seat, server-checked single-slot pair and immutable destination (`server/links.ts`, `server/requests.ts`); encrypted IndexedDB request + local wrapping key (`src/requestVault.js`) | No versioned migration, authenticated pair acknowledgement fingerprint, durable recovery export, payment evidence or payment order lifecycle. Two SQLite stores cannot enforce cross-store ownership foreign keys. |
| Demo | Separate `.data/demo.sqlite`, synthetic payments/refunds (`server/demo.ts`, `server/actions.ts`) | It is an educational simulation; do not reuse it as settlement or label it chain proof. |
| Protocol | SDK 1.1.0 parsing and local Anvil/mock-ASP rehearsal (`experiments/`, `BNB-TESTNET.md`) | Official compatible chain-97 deployment, authorised ASP/relay, recipient discovery and actual public payment + refund remain unverified. |

Dependency chain: authorised chain/pool/asset and ASP + relayer + circuits → registered/funded participants → payment evidence verified → persisted paid order → cancellation/fee checks → refund attempt reserved → relay → reconciliation → buyer discovery. Never infer later stages from earlier stages.

## Approaches

- **Chosen: preserve local prototype and add bounded, fail-closed foundations.** Keep the Vite-local API and separate simulation while proving invariants with isolated tests. This gives usable progress without presenting local rehearsal as a live transfer.
- **Rejected: wire a third-party chain-97 relay immediately.** Public examples do not prove permission, sponsor eligibility, compatible deployment, screening or continued service. No authorised transfer is available.
- **Deferred: replace the stack with a hosted backend / escrow contract.** Adds custody and deployment risk without resolving the feasibility gate or first-release requirement.

## Phases, dependencies and exit checks

| Phase | Deliverable and dependency | Acceptance evidence | Effort estimate* |
| --- | --- | --- | --- |
| 0 Audit/gate | This document set; pin protocol manifest and permissions | Actual SDK types and infrastructure checklist; explicit NO-GO until public round trip | 1–3 days |
| 1 Product foundation | Audit current UI, tokens, accessibility, demo separation | Desktop/mobile browser pass, honest error/loading states; no regressions | 2–5 days |
| 2 Durable backend | Versioned migration, single order DB, authenticated role-bound API, immutable pair + audit | Restart, access-control, expiry and pair mismatch tests | 4–8 days |
| 3 Merchant workspace | Persisted metrics, workshop/order detail, cancellation and refund queue | Filtered records and no synthetic financial claims | 3–6 days |
| 4 Buyer pairing | Per-order request identities, pair fingerprints, reload/recovery checks | Wrong-session/replaced-request fail closed | 3–5 days |
| 5 Public payment | Only after phase-0 GO: verified SDK adapter, receipt and note evidence | Actual permitted testnet receipt and recipient spendable note | 3–8 days plus infrastructure |
| 6 Refund engine | Durable attempt, fee/balance eligibility, reservation, no blind retry, reconciliation worker | Concurrency, crash-boundary and unknown-outcome tests | 4–8 days |
| 7 Public refund | Only after 5/6: reverse transfer to frozen request | Original attempt reconciled; buyer discovers note; no duplicate | 2–6 days plus infrastructure |
| 8 Release hardening | CI, security review, backup/restore, observability and runbooks | All release gates in brief checked with evidence | 3–7 days |

*Engineering estimates are planning ranges, not commitments; access to protocol infrastructure and merchant decisions can dominate elapsed time. Phases 1–4 and local state-machine work can proceed under NO-GO. Testnet spending and deployment require explicit approval even after a technical GO.

## Immediate slice on this branch

1. Audit and record current test/build/browser baseline on the latest remote main.
2. Add an **isolated** SQLite refund-attempt reservation service: at most one attempt per order, durable same-key replay, unknown outcome locked. Do not permit replacement or expose an HTTP route without a separate authenticated paid-order model and independent verified-failure workflow.
3. Write tests first (same-key replay, different-key conflict, restart, two connections, unknown outcome, invalid amounts); re-run the full suite and build.
4. Record exactly what remains blocked. Do not connect this service to demo or live operations without authenticated paid orders and protocol evidence.

## Risk register

| Risk | Impact | Gate / owner |
| --- | --- | --- |
| No authorised chain-97 pool / ASP / relayer | Critical: no live demo | Protocol owner confirms manifest and permissions; no transfer before approval |
| Timeout after relay acceptance | Critical: duplicate loss | Reconcile original attempt; external idempotency or definitive evidence required |
| Buyer loses same-origin storage or malicious JS executes | High: unrecoverable note / disclosure | Explicit warning, tested recovery export design, CSP and dependency review |
| Auth across separate SQLite files and local-only cookies | High: cannot safely expose app | Backend owner consolidates ownership checks, migrates safely, reviews sessions/CSRF |
| Misattributing same-price notes | High: wrong order paid | Match slot, asset, amount, pool and final usable note against recipient-owned request |
| Local DB or worker unavailable | High: refund record loss / stuck obligation | Persistent storage, backup restore rehearsal, reconciliation runbook |

No merge to remote main, hosted release, contract deployment or transfers are part of this plan without separate authorization.
