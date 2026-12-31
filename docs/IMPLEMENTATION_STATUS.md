# Implementation status

Snapshot: 31 December 2026; branch `return-pair-testnet-readiness` based on remote main `ad12b99`. This work has not been deployed. The actual product remains a **local booking/request-pair pilot**, not a public testnet payments app.

| Capability | Status | Evidence / limit |
| --- | --- | --- |
| Signed merchant/customer roles and sessions | Implemented for local Vite API | `server/accounts.ts`, `vite.config.ts`, `tests/accounts.test.ts`; not production auth. |
| Wallet selection and chain-97 read checks | Implemented for local UI | `src/Wallet.tsx`, `src/testnet.ts`; connection or sign-in does not transfer funds. |
| One-seat link and separate charge/return requests | Implemented locally | `src/Workshops.tsx`, `server/links.ts`, `server/requests.ts`, `src/requestVault.js`; no paid order model. |
| Local simulated payment and refund | Demo only | `/demo`, `server/demo.ts`; not on-chain. |
| Local protocol rehearsal | Local Anvil + mock ASP | `BNB-TESTNET.md`, `experiments/`; not public chain 97. |
| Durable refund-attempt reservation | Isolated foundation on this branch | `server/refund-attempts.ts`, `tests/refund-attempts.test.ts`; separate SQLite file opened only by tests, no HTTP API or funds. Only reserve → submitting → unknown; no settled or verified-failure transitions. A submitted or unknown outcome stays locked for manual reconciliation. Does not imply exactly-once relay submission or a safe retry. |
| Public chain-97 payment, paid order, refund, buyer discovery | **Blocked / not implemented** | No authorised compatible chain-97 pool/ASP/relay and no real public round trip; see [protocol gate](PROTOCOL_FEASIBILITY.md). |
| Hosted API, migrations, backups, monitoring, CI | Not implemented | Local Vite middleware and implicit local DB schema only. |

Verification on updated branch: frozen dependency install completed with pinned Node/pnpm. Node unit suite: **23 passed, 0 failed** (including seven new refund-attempt tests). Desktop/mobile browser suite: **26 passed, 0 failed** (`pnpm run test:browser`, 5m 12s). `pnpm run build` completed after TypeScript and 7104 Vite modules (2m 27s). Vite warns about browser-externalized Node modules from SDK dependencies and the 3.21 MB minified requestVault chunk. These local tests are not a release sign-off or public testnet evidence.

Next highest-priority work: establish approved protocol infrastructure and a real end-to-end testnet proof before wiring settlement. Independently, consolidate order/role records in a transactional store, introduce migrations, tie refund attempts to authenticated paid orders and independently verified funds, then implement submission/reconciliation with a documented provider idempotency contract. Never expose the isolated reservation service as a refund endpoint on its own.
