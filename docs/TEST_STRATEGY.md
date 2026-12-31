# Verification strategy and release gates

## Environments

Use Node >=24, pnpm 12.28.0 and `pnpm install --frozen-lockfile`. `pnpm test` uses Node's test runner, disposable SQLite stores and offline SDK fixtures. `pnpm run test:browser` runs Edge desktop/mobile using `RETURN_PAIR_TEST=1`, port 5197 and in-memory API stores. `pnpm run build` runs TypeScript and Vite. `pnpm run test:rehearsal` is a separate optional local Anvil experiment requiring an external prepared sandbox; it is **not** a public testnet check. `pnpm run test:network` is read-only RPC; its success alone cannot pass the protocol gate. Public testnet tests must be separate, opt-in, authorised and documented with real receipts.

## Test layers

- **Unit:** pair parsing (`tests/requests.test.ts`), wallet network (`tests/network.test.ts`), demo invariants (`tests/demo.test.ts`), auth challenge/replay (`tests/accounts.test.ts`), durable refund reservation tests on this branch; add integer fee math, verified-failure handling, redaction and order evidence checks before settlement.
- **API/database:** `tests/links.test.ts` covers one-seat pair, visibility and ownership at repository level; add HTTP role/CSRF tests, isolated migration/restart/rollback tests, cross-order collision and independent payment verifier tests when order model exists.
- **Browser:** `e2e/links.spec.ts` exercises signed role onboarding, two browser profiles, local request preparation and closure; `e2e/booking.spec.ts` exercises **simulation** only. `e2e/wallet.spec.ts` covers wallet controls. Check reduced motion, 320–390px overflow and error/loading states; use a real browser for any changed UI.
- **Protocol:** existing SDK local fixtures (`tests/paired-sdk.test.ts`) and Anvil experiments prove only local semantics. Future explicit testnet suite must pin deploy manifest, artifacts, ASP and relay; compare recipient-side spendable note and independent receipt/block evidence. Never run in normal CI or infer success from a quote.
- **Security:** negative auth/ownership, role switching, replay, origin/CSRF, sensitive-data scanning of logs/URLs and request-pair replacement. Review app dependencies and CSP before hosting.

## Adversarial scenarios and ownership

| Scenario group from brief | Existing coverage | Mandatory next proof |
| --- | --- | --- |
| Same-price reversed orders; wrong asset/amount/slot; pending note | Local synthetic checks in `tests/demo.test.ts`, `tests/paired-sdk.test.ts` | Independent confirmed note evidence bound to distinct real orders, not amount-only fixtures. |
| Replace return request; unauthorized records | Repository and browser link tests; merchant/customer role checks | HTTP role/ownership tests and tampered pair acknowledgement, before payment enabled. |
| Two operators / duplicate / DB rollback / restart | Simulated update and isolated reservation tests on this branch | Real authenticated order reservation across two processes and rollback/failure injection. |
| Crash before send, crash after acceptance, lost response, provider outage | Local rehearsal covers a lost response in one process; demo simulates one | Persistent submission ID + provider status-only reconciliation after process restart; assert external send count = 1. |
| Insufficient funds/fees, expired request, cancellation without refund | Demo checks stale window and synthetic reserve | Real fee quote/asset balance and independent obligation record. |
| Customer clears storage | `tests/buyer-recovery.test.ts` rejects corrupted local rehearsal snapshots | Browser same-profile reload and wiped-profile warning; no wallet-only recovery promise. |
| Duplicate webhook/event, log/URL leak | No webhook today | Idempotent event receipt and redaction assertions if notifications introduced. |

Every adversarial test must assert durable state **and** the number of outbound submissions; pure state-only simulation cannot validate provider calls. Keep mock adapter impossible to select in production. Testnet evidence requires sanitized receipt hash, chain ID, pool/asset, verified transaction block/status, request-specific note commitment/slot, exact amount, usable state, reverse transfer, buyer discovery and unchanged unrelated booking. Private material must not be included.

## Gates

Local slice: frozen install, unit suite, typecheck/build and affected browser tests must pass; report every failure. Production/testnet release: full brief checklist, authenticated durable order model, real authorised transfers in both directions with discovery, concurrency/unknown-outcome and restore tests, security review and backups; otherwise label **local pilot only**. No CI configuration today; add locked install, tests, build, browser, dependency and secret scans before a release decision.
