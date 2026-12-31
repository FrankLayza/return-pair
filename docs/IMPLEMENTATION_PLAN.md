# Implementation plan — Phase 0 evidence, migration outcome

This document points to the existing [execution plan](EXECUTION_PLAN.md) rather than replacing its staged architecture. Phase 0 inspection evidence is in the [UI audit](ui-audit/README.md). The owner then approved proceeding ("do what is best" / "continue"), and the Next.js 16 migration was executed incrementally on branch `feat/nextjs-migration` per the [migration plan](superpowers/plans/2026-12-31-nextjs-migration.md) and [design](superpowers/specs/2026-12-31-nextjs-migration-design.md).

## Migration outcome (2026-12-31)

- Local `/api/links` and `/api/demo` handlers were extracted from Vite middleware into framework-independent handlers in `server/http/`, then exposed through Next route handlers with identical contracts (profile, role checks, cookie scope, error bodies). Covered by `tests/http-api.test.ts` and `scripts/next-api-check.mjs`.
- Existing pages moved to explicit App Router routes (`/`, `/app`, `/app/merchant`, `/app/bookings`, `/book/[id]`, `/demo`, `/halo`) rendering the same client components, renamed to lowercase kebab-case files (`src/workshops.tsx`, `src/wallet.tsx`, `src/demo-app.tsx`, etc.), made SSR-safe (route/booking props from pages; browser APIs only in effects/handlers; no `ssr:false`). Default `dev`/`build`/browser-test server now use Next.js production builds; Vite remains as documented rollback (`dev:vite`, `build:vite`, `RETURN_PAIR_VITE=1`).
- Verification at cutover: 29/29 unit tests, 26/26 Playwright browser tests on production Next (desktop + mobile), Next and Vite production builds pass, route/API checks pass, screenshots compared with the Phase 0 baseline at 1440/390.

## Facts established in the Phase 0 audit

- Seven implemented route shapes; see [route inventory](ui-audit/ROUTE_INVENTORY.md). Neither merchant payments/refund queue nor customer live checkout/recovery pages exist.
- The inspecting shell's global Node (22.x) is below the project's Node >=24 requirement; the pnpm lockfile now pins a project-local Node 24.24.0 runtime for pnpm scripts, so `pnpm test` passes 29/29 (23 original + 6 HTTP-handler tests).
- The port-5173 `profile` 409 was a stale Vite process predating the checked-in API handler; restarting the server resolved it (documented in [bugs and blockers](ui-audit/BUGS_AND_BLOCKERS.md)).
- [Protocol feasibility](PROTOCOL_FEASIBILITY.md) remains **NO-GO** for public BSC testnet private settlement. No actual payment, refund or discovery was demonstrated. The migration changed no payment/refund behavior and makes no settlement claim.

## Remaining sequencing

1. Hosted/product hardening (auth, rate limits, migrations, backups, worker) needs its own design; the local SQLite pilot is unchanged.
2. Build persisted merchant/customer product workflows only on a documented API contract; keep the demo separate.
3. Public settlement remains blocked until the infrastructure handoff (authorised chain-97 pool, ASP, relayer, funded independent accounts, transaction evidence) is verified by the infrastructure owner.
