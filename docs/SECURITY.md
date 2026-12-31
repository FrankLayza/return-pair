# Security boundaries and threat model

Scope: local app at `ad12b99` plus the isolated reservation foundation on this branch; this is not an external penetration test or compliance certification. The live settlement gate remains closed.

## Assets and trust boundaries

| Sensitive material | Current location | Main threat / treatment |
| --- | --- | --- |
| Buyer/merchant viewing keys, serialized request recovery | `src/requestVault.js` encrypted in IndexedDB; non-exportable AES-GCM key in the same profile | Site-data loss makes it unavailable; malicious same-origin JS can decrypt it. No export/backup flow; do not call it recoverable from wallet alone. |
| Public charge/return requests and organizer/customer association | `.data/links.sqlite` (`server/links.ts`) | Shareable does not mean harmless: do not log, index or put in analytics. Return request is frozen on one-seat claim, not authenticated payer identity. |
| Wallet addresses, roles, challenge messages, session token hashes | `.data/accounts.sqlite` (`server/accounts.ts`); HttpOnly cookie under `/api/links` | Cookie theft, local DB loss, replay; challenges single-use and five-minute expiry, server role checks. Signed addresses are personal data. |
| Demo records | `.data/demo.sqlite` (`server/demo.ts`) | Simulated result must never be labelled a real transfer or copied into paid orders. |
| Future relay references / fee quotes | Not stored in app yet | Lost response is an unknown outcome, not a verified failure; external idempotency requires provider evidence. |

## Threats and current posture

- **XSS / compromised dependency / browser extension:** can access same-origin JS and call WebCrypto with the local key. React escapes ordinary content, but that is not an XSS guarantee. Audit CSP, dependency provenance, remote wallet UI, bundle and any future HTML injection before hosting. No private note material on merchant server.
- **CSRF/session theft:** `/api/links` requires matching Origin and JSON Content-Type, sets HttpOnly SameSite=Strict session cookies, and checks signed role/address server-side. This is a local HTTP pilot; no `Secure` attribute, CSRF token, session rotation after every privilege change, brute-force limits or hosted proxy-aware origin validation. Do not publicly expose Vite middleware. `personal_sign` proves EOA control of the displayed message, not the identity of a payer or safety of a wallet.
- **Booking link enumeration/forwarding:** `randomUUID()` provides unguessable references; a holder of an unused link can claim it. Booking `view` intentionally exposes limited title/charge data to link holders; avoid putting private order details behind it. Customer association prevents a different signed-in account replacing a claimed return request; server must continue enforcing this after any new API routes.
- **Refund replay/concurrency:** demo's conditional update does not protect real money. Production needs durable attempt uniqueness plus external submission reconciliation. Never retry a timed-out send; a lock is not exactly-once delivery across a relayer.
- **Untrusted RPC/relayer/ASP:** SDK success, signed quote, tag, transaction hash and reported amount are not sufficient individually. Check configured chain/pool, transaction finality, commitment/slot, asset, exact amount, usable note and ownership; mismatch → review, not paid.
- **Privacy leakage:** on-chain public deposits/exits disclose addresses and amounts; timing, fee, traffic metadata and merchant's booking details remain observable. Never promise anonymity or a guaranteed refund. No request JSON/notes/keys in URLs, logs, diagnostics, support tickets or public receipts.
- **Database failure:** separate stores have no cross-store atomic transaction. No application backup, tested restore, migration ledger or durable reconciliation worker. Keep local-only until redesigned.

## Required controls before hosting or live settlement

1. Consolidate role/ownership and order settlement into a durable transactional store with FK and schema migration; validate every API input server-side, scope all reads/writes, rate-limit challenge and refund operations, expire/revoke sessions, set HTTPS-only `Secure` cookies with explicit proxy/origin/CSRF policy.
2. Bind the pair to an authenticated order; sign/compare protocol-appropriate fingerprints with the buyer's persisted local copy; freeze after acknowledgement; never accept a client-provided `paid` or `refunded` value.
3. Require merchant approval, principal + fee availability, unexpired destination and a single active attempt reserved before calling any provider; immutable attempt and status-only retries; independent proof before `confirmed_sent`, buyer-side note discovery before `received`.
4. Apply CSP and browser security headers, dependency/secret scanning and redacted structured logging. Keep `.env` out of VCS; rotate any exposed API or signing credentials and revoke sessions after compromise. Inspect wallet-origin and Reown network metadata disclosures.
5. Back up DB with tested restore, trace every attempt using non-secret IDs, pause submissions on incident, retain existing locks, investigate chain/relay evidence, and do not send another transfer on an unresolved attempt. For lost buyer material, disclose recovery limit and route to merchant support without public-address fallback.

Incident owner must disable new live submissions at the adapter boundary, preserve database and transaction evidence, rotate affected credentials, reconcile pending attempts individually and notify affected operators. No automatic unlock on timeout.
