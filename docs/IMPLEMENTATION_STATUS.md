# Implementation status

Snapshot: 31 December 2026; branch `feat/nextjs-migration`. Uncommitted working-tree docs
(`PROTOCOL_FEASIBILITY.md`, `SECURITY.md` edits; untracked `INTEGRATION_HANDOFF.md`,
`TESTNET_INTEGRATION.md`, `docs/ui-audit/`) were present before this audit and are preserved.
The former Vite toolchain (config, entry, `index.html`, dependency, scripts, `dist/`) has
been removed: Next.js 16 is the only runtime. Milestone 2 (customer payment detail +
vault resume-check) is implemented on real local APIs with honest paused-payment states.
The product remains a **local booking/request-pair pilot**, not a public testnet payments app.

Status vocabulary: **Complete & verified** = exercised end-to-end in this repo's tests;
**Partial** = works for a narrower scope than the mission requires; **UI-only / mocked** =
page exists but data or money movement is simulated; **Blocked** = needs infrastructure the
app team does not control; **Missing** = no implementation; **Broken** = implemented but
failing in baseline.

## Baseline verification (this audit, 31 Dec 2026)

| Check | Result | Evidence |
| --- | --- | --- |
| `pnpm test` (Node 24.24.0 via pnpm) | **50 passed, 0 failed** | `tests/*.test.ts` — accounts, links (incl. payment-summary, migration, overview/filter/detail/events), http-api, actions/demo, buyer-recovery, chain97, deposit-proof, network, paired-sdk, refund-attempts, payment-attempts, reconcile, requests |
| `pnpm run build` (`next build`, Next 16.5.3) | **Passed** (also run inside Playwright webServer) | 8 routes: `/`, `/_not-found`, `/api/demo`, `/api/links`, `/app`, `/app/bookings`, `/app/merchant`, `/book/[id]`, `/demo`, `/halo` |
| `pnpm exec tsc --noEmit` | **Clean** | No `vite/client` types remain in `tsconfig.json` |
| Lint | **Not defined** | No lint script in `package.json`; none was invented or marked passed |
| CI | **Missing** | No `.github/` in repo |
| Browser suite (`pnpm run test:browser`) | **26 passed, 0 failed** at Milestone 2; `e2e/links.spec.ts` **6 passed** (desktop + mobile) at Milestone 3 against a reused production server | `playwright.config.ts` builds Next and serves port 5197 (or reuses a running server locally). Covers payment-detail + vault-check and merchant overview/search/detail flows with synthetic wallets |
| Local rehearsal (`test:rehearsal`, `test:deposit`, `test:network`) | Not re-run this audit | Prior local-Anvil evidence in `BNB-TESTNET.md`; not public chain-97 proof |

Bare `node` on this machine is v22.14.0 (below the `>=24` engine); use `pnpm` commands,
which pin Node 24.24.0 (`pnpm exec node --version` → v24.24.0).

## Feature matrix

| Capability | Status | Evidence / limit (actual files) |
| --- | --- | --- |
| Next.js 16 App Router shell | Complete & verified | `app/`, `next.config.ts`; build passes. Pages are thin wrappers delegating to `src/` client components (`app/app/merchant/page.tsx`, `app/book/[id]/page.tsx`) |
| Approved homepage / branding | Complete & verified (preserved) | `src/landing.tsx`, `src/home.tsx`, `src/pair-ui.tsx` — untouched by this audit |
| Signed merchant/customer roles, sessions | Partial (local only) | `server/accounts.ts`, `server/http/links.ts` — single-use 5-min challenge, `personal_sign`, 24 h HttpOnly SameSite=Strict cookie, loopback-only host check (`server/http/links.ts:18`). No TLS, rate limiting, or hosted deployment |
| Wallet connect (injected EIP-6963 + Reown) | Partial (local only) | `src/wallet.tsx`, `src/reown.ts`, `src/testnet.ts` — chain-97 + genesis + balance read checks; Reown needs `NEXT_PUBLIC_REOWN_PROJECT_ID`, disabled without it. Connection never moves funds |
| One-seat workshop link creation | Complete & verified (local) | `server/links.ts:create/list`, `src/workshops.tsx` merchant form. Price fixed at 0.005 tBNB (`PRICE`, `server/demo.ts:4`); no per-workshop pricing |
| Workshop discovery / catalog | **Missing** | No listing beyond merchant's own links (`server/links.ts:list`) and customer's claimed bookings (`bookings`). No public catalog, search, or availability model. Customers arrive only via a shared `/book/[id]` link |
| Booking claim + return-request pairing | Complete & verified (local) | `server/links.ts:pair` — atomic `buyer IS NULL` update, unique slot constraints, host cannot self-claim, idempotent re-pair with same destination, `pairedAt` timestamp. Buyer verifies server echo equals local request (`src/workshops.tsx`). `createdAt`/`pairedAt` added via `user_version` migration (0 = unknown for legacy rows) |
| Booking creation idempotency | Partial | Link creation replays same slot+terms (`server/links.ts:43-48`); no client idempotency key on the booking API itself |
| Private return destination preparation | Partial | `src/request-vault.js:issue` — SDK `PaymentRequestService.generate`, AES-GCM-256 wrapping key (non-exportable) + ciphertext in IndexedDB, reload-verified before return. Same browser profile only; no export/backup, no cross-device recovery |
| Payment request / checkout (pay) | **Blocked / Missing in app** | UI explicitly "Payments paused" (`src/workshops.tsx:254`); buyer page shows `Unpaid` / `No payment to refund` (`src/workshops.tsx:362-367`). No `prepareFulfillPaymentRequest`/`relayTransfer` call exists in `src/` or `server/` (grep: no matches). Installed SDK 1.1.0 exposes them (`PoolSessionTransfer`, `core-sdk.d.ts:11650-11672`) but no authorised chain-97 deployment exists to call against — see protocol gate |
| Payment detail page | Partial (honest paused state) | Booking page (`/book/[id]`, `src/workshops.tsx`) renders server-derived `payment`/`refund` summaries from `server/links.ts:expose` — amount/asset/chain, status (`not_started`/`expired`/`not_applicable`), explicit "No transaction — nothing has been submitted" (txHash is always null until Milestone 5), and a timeline from real `createdAt`/`pairedAt`. No fake attempt, hash, or explorer link |
| Merchant payment confirmation | Missing (real) / Mocked (demo) | No chain observation, note discovery, or verification wired to `links`. Demo `server/demo.ts:pay` is a conditional SQLite update with constants — labelled simulation only |
| Cancellation | Partial (local) | `server/links.ts:cancel` closes an unpaid link, merchant-only (`host=?`). No paid-booking cancellation, eligibility window, or refund obligation record |
| Refund approval (merchant) | Mocked (demo) / Missing (real) | Demo: `server/demo.ts:refund` + `server/actions.ts`. Real app: no refund queue, no approval endpoint, no eligibility/amount/destination server validation |
| Durable refund-attempt reservation | Partial (foundation, extended this audit) | `server/refund-attempts.ts` (schema v2) — isolated SQLite store, unique idempotency key + partial unique index (one active attempt per order), lifecycle `reserved → submitting → outcome_unknown → confirmed / failed`. Terminal states require evidence (tx hash / verified-failure reason code); a fresh attempt is allowed only after conclusive failure; every transition writes an audit event in the same transaction (`tests/refund-attempts.test.ts`, 12 tests). **Still not wired to any HTTP API, order, or sender**; opened only by tests |
| Durable payment attempts + reconciliation seam | Partial (foundation) | `server/payment-attempts.ts` mirrors the refund lifecycle for payments (chain-97 enforced, charge fingerprint, `listStuck()` oldest-first). `server/reconcile.ts` is a probe-only worker seam: it can apply confirmed/failed/unknown from an injected probe for both stores and structurally cannot submit a transfer. Unknown/error outcomes stay locked; batch limit honoured (`tests/payment-attempts.test.ts`, `tests/reconcile.test.ts`). Not wired to HTTP, orders, or a chain probe yet |
| Refund submission / reconciliation worker | Missing (real) / Mocked (demo) | No worker process, no relayer client in app runtime. Demo `reconcile` just flips local state (`server/demo.ts:59`) — "lost confirmation always models a successful local send" (`README.md:48`) |
| Customer refund discovery (`discoverNotes`) | Missing in app / Local rehearsal only | No call in `src/`/`server/`. `experiments/pool-session.mjs` + `tests/paired-sdk.test.ts` exercise SDK scanner/discovery offline against synthetic/local events only |
| Customer recovery UX | Partial (resume-check verified) | Vault reload-verifies at issue time and `hasSaved()` (`src/request-vault.js`) re-verifies a booking's saved return on this device (fingerprint match on paymentId+slot+tag after SDK reload), surfaced as "Check this device for my saved return" on the booking page — exercised end-to-end in `e2e/links.spec.ts`. Clearing site data still loses access (warned in `Terms`); wallet sign-in restores the booking list only, not keys; no cross-device recovery claimed |
| Merchant overview metrics + charts | Partial (link states, not money) | `links.overview(host)` (`server/links.ts`) counts persisted link statuses — awaiting-buyer / return-saved / closed / expired — rendered on the merchant page with definitions ("Counts are booking-link states from your saved links, not payments"). Charts (hand-rolled accessible SVG in `src/workshops.tsx`, brand palette adapted from the supplied Dribbble references): links created per day for the last 7 days (rounded bars with `<title>` tooltips), status donut with legend, and a created→return-saved funnel from lifecycle events. No payment/refund amounts are shown because no payment state exists yet. Screenshots: `docs/ui-audit/demo-merchant/` |
| Merchant booking search/filter + detail | Partial (verified locally) | `links.list(host,{query,status})` (owner-scoped, validated status filter) powers search on `/app/merchant`; `links.detail(host,id)` is ownership-checked (other merchants get the same "unavailable" error as a missing id) and returns lifecycle events (`link_events`: created/paired/cancelled with actor kind + timestamp, migration-backfilled once) plus a destination fingerprint. Detail page at `/app/merchant/[id]` shows payment summary, lifecycle, copy/open-guest-checkout and close actions. No money movement exists to approve or reject yet |
| Booking search/filter, audit history | Missing | `list`/`bookings` return all rows for the owner, no pagination/filter. No audit-event table for real bookings |
| Persistence / migrations | Partial (local) | Three SQLite files (`.data/accounts|links|demo.sqlite`) with `CREATE TABLE IF NOT EXISTS`; no numbered migrations except `refund-attempts` (`PRAGMA user_version`). No backups, no cross-DB FKs (`docs/DATABASE.md`) |
| API surface | Partial | Single POST action-dispatch endpoint `/api/links` + `/api/demo` via Node-handler adapter (`server/http/next.ts`). No REST resources, pagination, or rate limiting. Ownership is enforced server-side (`requireRole`, host-scoped queries) |
| Privacy Pools v2 live integration | **Blocked** | `docs/PROTOCOL_FEASIBILITY.md` NO-GO for chain 97: official deployments list BNB 56 + Sepolia only; no authorised 97 pool/ASP/relayer, no compatible circuit/verifier manifest, no two-wallet public proof. `docs/INTEGRATION_HANDOFF.md` lists what the infra owner must supply |
| Deployment / ops | Missing | Loopback pilot only (`docs/DEPLOYMENT.md`). No hosted env, health checks, structured logs, or worker |
| Tests | Complete & verified (current scope) | 29 unit/integration tests pass; 12 Playwright tests (×2 projects) cover landing, links pairing, wallet dialogs, demo simulation with synthetic wallets — **not** live-chain proof |

## Known defects (confirmed by inspection, not fixed by audit alone)

1. **No paid state exists for real bookings.** `links` has no payment status column; `paired`
   is the terminal happy-path status. Every payment/refund claim in the real app would be fake
   until a payment-attempt model + verified observation lands (Milestones 2–5).
2. **Price is a compile-time constant** (`PRICE = 5e15` wei) enforced in `server/links.ts:14`
   and `server/requests.ts:25`. Per-workshop pricing/availability cannot be represented.
3. **Unknown paths**: `app/` has no catch-all; Next serves `/_not-found` (confirmed in build
   output). The old Vite dispatcher concern (`docs/ui-audit/BUGS_AND_BLOCKERS.md` RP-AUD-03)
   no longer applies to Next routes.
4. **Forms lack `name`/`autocomplete`** on workshop title/date inputs (RP-AUD-07,
   `src/workshops.tsx:411-442`) — pre-existing, needs owner-approved UI pass.
5. **`GET` on `/api/links` falls into the same handler** and returns 403 for non-POST —
   harmless but undocumented (`app/api/links/route.ts` exports all methods).

## API gaps (intended contracts, not yet implemented)

| Endpoint (proposed) | Purpose | Depends on |
| --- | --- | --- |
| `GET /api/workshops` (public catalog) | Discovery with real availability | Per-workshop pricing model (Milestone 2) |
| `POST /api/bookings` with `Idempotency-Key` | Booking creation distinct from link claim | Order model (Milestone 2) |
| `POST /api/bookings/:id/payment-attempts` | Durable attempt before any external submit | Protocol adapter (Milestone 5) |
| `GET /api/bookings/:id/payment` | Payment detail + timeline | Payment-attempt records |
| `POST /api/bookings/:id/refunds/approve` (merchant, explicit) | Reserve refund attempt server-side | Paid-order model + verified payment (Milestones 3–4) |
| `GET /api/merchant/overview` | Metrics derived from persisted rows only | Order/payment/refund records |

## Protocol dependencies (blocked, owner: infrastructure developer)

Chain-97 deployment manifest (pool/vault/entrypoint/registry/relay/verifiers + blocks +
bytecode provenance), compatible circuits with SHA-256 digests, log-capable RPC with
finality policy, approved ASP screening service, relayer details/quote/submit/status
contract with idempotency semantics and fees, two independent registered funded test
wallets. Full handoff table: `docs/INTEGRATION_HANDOFF.md`. Until supplied: keep
"Payments paused", never substitute ordinary transfers, never present the demo or local
Anvil rehearsal as testnet settlement.

## Prioritised backlog

1. **Milestone 4 (done except live wiring):** durable refund + payment attempt lifecycles
   with evidence-gated terminal states and audit events, plus a probe-only reconciliation
   seam (`server/reconcile.ts`). Still isolated — no HTTP exposure until paid orders exist.
   Remaining: wire both stores to the order service and a real chain/relayer probe +
   sender once Milestone 5 unblocks.
2. **Milestone 2 (done this audit):** server-derived payment/refund summaries + timestamps
   on the links store, honest payment-detail/timeline surface, vault `hasSaved` resume-check.
   Workshop discovery remains invite-link only (no public catalog — deliberate; links are
   single-seat invites). Payment-attempt records wait for Milestone 5.
3. **Milestone 3 (done this audit):** merchant overview counts, owner-scoped search/filter,
   ownership-checked booking detail with lifecycle events and destination fingerprint;
   close-link cancellation remains merchant-only and idempotent (no duplicate events).
   Refund queue/approval waits for paid state (Milestone 5).
4. **Milestone 5:** protocol adapter + two-wallet chain-97 proof, gated on the handoff.
5. **Milestone 6:** re-run Playwright suite on Next, add `name`/`autocomplete`, accessibility
   pass, CI workflow (typecheck + test + build), deployment runbook updates.

Next highest-priority work: Milestone 4 remainder (payment-attempt mirror of the refund
lifecycle + reconciliation-worker seam, still without a live sender) and Milestone 6
hardening (lint script, CI). Live checkout remains blocked on the infrastructure
handoff; no app-side change can unblock it.
