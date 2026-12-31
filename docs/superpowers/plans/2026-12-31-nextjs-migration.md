# Next.js 16 Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run the existing Return Pair pilot on Next.js 16 App Router with route, API, brand, and browser-flow parity, without claiming live settlement.

**Architecture:** Preserve the current Vite entry point while extracting its local API into framework-independent handlers. Add explicit App Router pages that reuse existing client UI, then switch the default scripts only after parity checks; keep a documented rollback to Vite until the production build passes.

**Tech Stack:** Next.js 16, React 19, TypeScript, existing Tailwind 3/CSS, pnpm 12.28.0 + project-local Node 24.24.0, existing Privacy Pools SDK 1.1.0, SQLite local pilot, Playwright and Node tests. Add shadcn/Radix, React Hook Form/Zod and Vitest/RTL only in later feature slices that actually need them.

**Spec:** [Next.js migration design](../specs/2026-12-31-nextjs-migration-design.md)

## Global Constraints

- Preserve existing seven route shapes and `/api/links` + `/api/demo` JSON contracts; no payment or refund execution added.
- Preserve existing homepage, Return Pair identity, role entry points, motion, customer/merchant booking behavior and distinct demo state.
- No chain-97 settlement claims without a public testnet proof; no new wallet secrets on the server.
- Preserve existing `.data/` stores and avoid writing test fixtures to persistent data; never change the infrastructure developer's deployment configuration.
- Do not commit or discard pre-existing uncommitted Phase 0 work; publish/merge only on explicit authorization.

## Review Focus

- A direct `/book/:id` reload must retain the booking ID and its existing unavailable/paired behavior; test in the moved-booking task.
- A sign-in cookie must remain HttpOnly and role-bound across API calls; test profile, unauthenticated list and logout after transport extraction.
- An unknown submission or unsupported network must not look paid or be submitted; test wallet-disabled and paused-payment UI on moved routes.
- Demo reset/lost-confirmation must never alter booking records; test both API namespaces on isolated databases.
- Browser-only request material must not execute during SSR or appear in server JSON; test page render and client hydration with two browser contexts.

---

### Task 1: Extract local API contract without changing Vite behavior

**Files:** Modify `vite.config.ts`; create `server/http/links.ts`, `server/http/demo.ts`, `tests/http-api.test.ts`.

**Interfaces:** Export `createLinksHandler(accounts, links): (req: IncomingMessage, res: ServerResponse) => Promise<void>` and `createDemoHandler(store): (req: IncomingMessage, res: ServerResponse) => Promise<void>`. Preserve validation, cookie path, status and error body exactly; Next adapter in Task 2 consumes these or a shared request/response core if Node stream bridging proves unsafe.

- [ ] Write `tests/http-api.test.ts` covering `profile` 200/null, wrong origin 403, unknown action 409, unauthorized merchant list 401, demo namespace isolation.
- [ ] Run `pnpm test`; confirm new assertions fail against the missing handler exports for the expected reason.
- [ ] Move existing Vite middleware logic into the handlers; wire `vite.config.ts` to them without changing `openAccounts`, `openLinks`, `openDemo` lifecycle.
- [ ] Run `pnpm test` and `pnpm test:browser`; require all existing suites to stay green.
- [ ] Review the diff for changed security checks or response shapes; do not proceed if it differs.

### Task 2: Add Next shell and route handlers alongside Vite

**Files:** Create `next.config.ts`, `app/layout.tsx`, `app/api/links/route.ts`, `app/api/demo/route.ts`; modify `package.json`, `pnpm-lock.yaml`, `tsconfig.json`; test `tests/http-api.test.ts` and `e2e/links.spec.ts`.

**Interfaces:** Next POST handlers expose the same same-origin API semantics as Task 1, including session cookie scope, with server-only SQLite lifecycle. Add `dev:next`, `build:next` scripts; do not switch default `dev`/`build` yet.

- [ ] Write a failing API integration check against a Next server for profile/role denial/cookie behavior and demo isolation.
- [ ] Run check and confirm failure is missing Next routes, not an unrelated boot error.
- [ ] Install exact Next 16 compatible with pinned Node/React; add minimal Next layout and API adapters without duplicating account/booking rules.
- [ ] Run the API check, `pnpm run build:next`, `pnpm test`, and `pnpm run build`.
- [ ] Verify default Vite 5173 still serves the original pages and APIs.

### Task 3: Move existing page surfaces without redesign

**Files:** Create explicit `app/page.tsx`, `app/app/page.tsx`, `app/app/merchant/page.tsx`, `app/app/bookings/page.tsx`, `app/book/[id]/page.tsx`, `app/demo/page.tsx`, `app/halo/page.tsx`, plus a focused client shell under `src/`; modify `src/main.tsx` only to expose reusable components and relocate entry-only mounting to a Vite-specific entry. Test `e2e/*.spec.ts`.

**Interfaces:** Each explicit route renders the existing corresponding client component; the root layout loads the existing CSS/font assets once. The browser-only wallet/request vault is never imported into server execution; dynamic booking ID is passed from the Next route rather than read from a stale pathname at SSR.

- [ ] Add a failing Playwright direct-visit/reload check for all seven routes on the Next server, including invalid and paired booking IDs.
- [ ] Confirm failure is missing pages; then implement page adapters with as little UI change as possible.
- [ ] Run desktop/mobile account entry, merchant link, customer pairing, demo and wallet tests against Next on isolated stores.
- [ ] Compare key viewport captures at 1440, 390 and 320px; inspect browser console and failed requests. Keep Vite running as rollback until parity holds.

### Task 4: Cut over and document the verified boundary

**Files:** Modify `package.json`, `playwright.config.ts`, `README.md`, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`, `docs/IMPLEMENTATION_PLAN.md`, `docs/UX_AND_DESIGN_SYSTEM.md`; preserve earlier docs rather than overwriting them.

**Interfaces:** Default `dev`, `build`, and browser-test server use Next; rollback is a separate documented Vite command until release. No demo fixtures or public testnet values are promoted to live configuration.

- [ ] Write/run a failing production-preview browser smoke test for `/`, `/app`, `/book/:id`, `/demo` and both API endpoints before switching scripts.
- [ ] Switch the scripts/config only after Task 3 parity; update README and boundary docs with accurate commands, environment settings and known hosting limits.
- [ ] Run `pnpm test`, `pnpm test:browser`, `pnpm run build`, and project lint if configured; inspect the actual production server in Playwright at desktop and mobile widths.
- [ ] Record browser evidence and remaining risks; do not claim host readiness, mobile wallet support, or settlement without independent verification.

## Self-review

Scope is only the framework migration and parity gate. Later product dashboards, new forms, production database, hardened auth, durable worker and public testnet verification need separate designs and implementation plans after this one. The most consequential uncertainty is whether Vite's Connect middleware can be adapted safely to Next Request/Response without copying rules; Task 1 tests the contract before Task 2 chooses the adapter implementation.
