# Architecture: current state and target boundaries

Phase 0 route, runtime and screenshot evidence from 31 December 2026: [UI audit](ui-audit/README.md). The framework migrated to Next.js 16 App Router after that audit (see [migration plan](superpowers/plans/2026-12-31-nextjs-migration.md)); the former Vite toolchain has been removed — Next.js is the only runtime.

## Current runtime

Next.js App Router pages live in `app/` (`/`, `/app`, `/app/merchant`, `/app/bookings`, `/book/[id]`, `/demo`, `/halo`) and render the existing client components in `src/` (kebab-case files: `workshops.tsx`, `wallet.tsx`, `landing.tsx`, `home.tsx`, `pair-ui.tsx`, `welcome.tsx`, `story.tsx`, `demo-app.tsx`) with optional `src/reown.ts`, `src/testnet.ts` and dynamically imported `src/request-vault.js`. Components are SSR-safe client components: they receive route/booking props from the pages and read browser APIs only in effects/handlers. The local APIs `/api/links` (role accounts + bookings) and `/api/demo` (simulation) are Next route handlers (`app/api/*/route.ts`) adapting the framework-independent handlers in `server/http/` to the same stores. `server/accounts.ts` persists addresses, memberships, challenges and session hashes in `.data/accounts.sqlite`; `server/links.ts` persists booking links and two shareable SDK requests in `.data/links.sqlite`. `server/demo.ts` uses a separate `.data/demo.sqlite`. These local databases have independent implicit `CREATE TABLE IF NOT EXISTS` schemas (links and refund-attempts add versioned in-place upgrades via `PRAGMA user_version`), no migration framework, backups or cross-database foreign keys.

```text
browser wallet ── chain-97 read / personal_sign ──> browser UI
browser UI ── same-origin JSON ──> Next route handlers ──> accounts.sqlite + links.sqlite
buyer IndexedDB ── AES-GCM (key in same browser profile) ──> saved request state
demo UI ── /api/demo ──> demo.sqlite (synthetic only)
experiments/ ── disposable Anvil + mock ASP + local relayer (not app runtime)
```

## Request-pair lifecycle now

1. Merchant signs a single-use chain-97 challenge (`server/accounts.ts`), opens a local link, and `src/request-vault.js` generates a single-slot public receiving request plus locally encrypted recipient recovery state.
2. `/api/links create` validates price, asset, slot, expiry and organizer identity (`server/links.ts`). Workshop start doubles as booking deadline.
3. Buyer signs into a separate customer role, generates its own return request in IndexedDB, verifies local reload, then sends only the shareable JSON to `/api/links pair`.
4. Server checks distinct slots/keys and atomically claims the one-seat link. Buyer checks the returned shareable request equals the submitted copy (`src/workshops.tsx`). Merchant can read shareable destination and close an unpaid link. No paid state exists for these links.

Neither role's wallet connection proves payment; request tags are public hints, not payer authentication. IndexedDB local reload is not an export or a device-independent backup.

## Target boundaries (not yet implemented)

`authenticated HTTP API → booking/order service → single transactional repository (FKs, migrations, audit) → verified protocol adapter → authorised ASP/relay/RPC`. The frontend keeps buyer-only note recovery material. Settlement receives frozen shareable requests and must not receive buyer keys. The provider adapter exposes typed prepare/submit/discover/reconcile operations only after [feasibility](PROTOCOL_FEASIBILITY.md); no mock can be selected in production.

Target records: merchant, workshop, order, request pair, payment attempt/evidence, cancellation, refund obligation, refund attempt, audit event. Money is integer base units as decimal strings across JSON. Database constraints bind one active or confirmed refund to an order; application rules bind chain, pool, slot, asset, exact amount, request fingerprints and evidence. An independently authenticated buyer-side discovery is necessary to claim **received**; a merchant receipt alone only supports **confirmed sent**.

## Target sequences (not implemented)

```text
Request: merchant recipient -> SDK generates receiving request -> server freezes order terms
         buyer recipient -> SDK generates return request -> local reload -> server acknowledges pair
         buyer compares acknowledgement to local saved fingerprints -> payment enabled
Payment: buyer signs/approves -> durable attempt -> SDK prepares/relays -> chain receipt
         merchant discovers expected usable note -> server verifies order evidence -> paid
Cancel: merchant authenticates -> checks policy, frozen pair, expiry, funds and fees
        -> records owed obligation -> separate explicit refund approval
Refund: transaction reserves unique attempt -> external submission exactly once
        -> receipt and chain reconciliation -> confirmed sent (or unknown/manual review)
Unknown: lost reply -> same attempt remains locked -> status checks only -> no new send
Discovery: returning buyer reloads private request -> scans matching note -> verifies usability
           -> buyer view can show received, subject to verified evidence
```

## Trust and deployment

Browser JS, wallet provider, Reown, RPC, ASP and relayer are separate trust boundaries; treat their responses as untrusted until independently checked. Merchant auth is server-side on local `/api/links` writes, but not a hosted security boundary: loopback HTTP, no TLS/Secure cookie, no rate limiting, no deployment secrets/health/backup pipeline. The target deployment needs HTTPS reverse proxy, separate persistent API and DB, CSRF/session protection, migrations under operator control, backups, and a single durable reconciliation worker. PostgreSQL is a candidate for multi-instance hosting; SQLite is currently appropriate only for the local pilot with single-writer constraints.
