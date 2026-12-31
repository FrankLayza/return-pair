# Next.js migration design

## Intent

Move the existing Return Pair local booking pilot from Vite to Next.js 16 App Router without changing the customer's request-pair protocol, merchant identity rules, brand, or the simulated demo. The immediate goal is a framework migration with measurable route and API parity, not a new financial product or a claim of public testnet settlement. Phase 0 evidence is in `docs/ui-audit/`.

## Goals and guardrails

- Retain `/`, `/app`, `/app/merchant`, `/app/bookings`, `/book/:id`, `/demo`, and the unlinked `/halo` preview. Keep direct visits, refreshes, role selection, wallet sign-in, booking creation/pairing, and the demo working.
- Preserve current copy, DM Sans/optional licensed TT Norms, imagery, palette, motion settings, and mobile behavior. No new dashboard metrics, transactions, refund approvals, or claimed recovery guarantees.
- Keep local demo state separate from booking state. Keep secret request material browser-only; server stores only existing shareable requests and account/session material. Do not move SDK generation into a Server Component.
- Keep the current SQLite pilot and business modules while migrating transport. No production-hosting claim from a local Next server; PostgreSQL, migrations, worker, rate limits, and hardened sessions are separate later work.
- No chain-97 transfer or new signing path until the public-testnet feasibility gate is satisfied by the infrastructure owner.

## Approaches considered

1. **Chosen: contract-first, incremental App Router migration.** Extract the two Vite middleware handlers into framework-independent HTTP handlers, prove their request/response contracts, mount them in Next Route Handlers, and move one existing page at a time behind Next routes. Keep the Vite app runnable until the complete route and browser parity gate passes. Advantage: rollback by reverting the entry-point switch; smaller financial/auth regression surface. Cost: short-lived duplicate framework entry points.
2. **Rejected: replace Vite in one commit.** Faster to type, but breaks API/session, browser storage, wallet initialization, and deep-link routing at once; parity is harder to diagnose.
3. **Deferred: redesign or rebuild backend simultaneously.** A unified production database and new merchant UX are needed eventually but cannot be validated by a framework migration and must not imply settlement.

## Boundaries

`app/` owns route composition and server/client boundaries. `server/` retains account, link, demo and request validation logic; API adapters must retain same-origin JSON, role checks and cookie semantics during parity, with security hardening separately tracked. Client components own wallet provider initialization, IndexedDB and request vaults. `public/` media stays in place; CSS and token values are imported without rebranding. App Router route files explicitly map existing URLs; unknown routes should be examined separately so this migration does not silently reinterpret deep links.

## Acceptance and rollback

Before changing the default dev/build entry point, compare existing browser flows on desktop and 390px mobile with the baseline captures; run unit tests, TypeScript check, production build and all 26 browser tests against Next with isolated databases. Verify `/api/links` unauthenticated profile, challenge, role-restricted reads/writes, booking pairing, and `/api/demo` deterministic lifecycle. Capture rejected wallet and unavailable network states. No mock is proof of blockchain settlement. If a slice fails parity, keep Vite as the default and isolate/fix that slice; do not weaken the tests or move money logic into pages.

## Open dependencies

The infrastructure developer must supply authorised chain-97 deployment manifests, compatible verifiers/circuits, relayer and ASP contracts, funded independent accounts and authoritative transaction evidence before any live checkout or refund claim. Hostable authentication, data migration, durable reconciliation and encrypted export/recovery also require separate design and approval. This design deliberately leaves those unresolved.
