# Privacy Pools v2 feasibility gate

Decision: **NO-GO for live Return Pair settlement on public BSC testnet (chain 97)** as of 31 December 2026. This is a lack of verified, authorised end-to-end infrastructure, not proof that no private deployment can exist. No public payment or refund by Return Pair was executed in this work.

## Verified facts and evidence level

| Requirement | Evidence | Result |
| --- | --- | --- |
| SDK | `package.json` pins `@0xbow/privacy-pools-v2-sdk` **1.1.0**; `server/requests.ts` parses public requests, `src/requestVault.js` calls `PaymentRequestService.generate`. Installed `dist/core-sdk.d.ts` exposes `PoolSessionTransfer.generatePaymentRequest`, `prepareFulfillPaymentRequest`, `relayTransfer` and discovery's `discoverNotes`; see official [PoolSession method reference](https://docs.privacypools.com/sdk/pool-session). | Public request schema and local generation are exercised; real application `PoolSession` payment and discovery wiring are absent. Review exact input/output types against deployed interfaces before integration. |
| Chain / pool / asset | Official [deployments](https://docs.privacypools.com/deployments) list BNB mainnet **56** and Sepolia testnet **11155111**; SDK default table is Sepolia only. [Prior read-only checks](../BNB-TESTNET.md) found no confirmed official chain-97 pool configuration. | No verified authorised chain-97 deployment/pool/test asset to configure the live app. Do not reuse mainnet addresses on 97. |
| Circuits | `experiments/deposit-proof.mjs` validates pinned deposit files; `experiments/rehearsal-circuits.mjs` validates transfer fixtures for local Anvil. Official [artifact guidance](https://docs.privacypools.com/sdk/circuit-artifacts). | Local artifacts do not establish deployed verifier compatibility on public chain 97. |
| ASP / relayer | Local rehearsal uses mock ASP and loopback relay (`BNB-TESTNET.md`). Historical third-party Twofold chain-97 quote passed SDK schema, but its service describes recordings-only demo screening and is not authorised infrastructure for this product. Official chain-97 relay details previously reported missing configuration. | No eligible production-like ASP and relayer available to this project with permission. Never substitute an unapproved third-party service. |
| Note discovery and reverse transfer | `experiments/rehearsal.mjs` exercises local payment/refund on a disposable Anvil chain with independent buyer restart; `tests/paired-sdk.test.ts` uses synthetic local events. | Not evidence of a public transfer, finalized note, or buyer discovery on public chain 97. |

The SDK [request docs](https://docs.privacypools.com/operations/payment-requests) explicitly say a tag does not authenticate sender identity. [Relay docs](https://docs.privacypools.com/operations/relaying) describe a short-lived signed fee quote, processor binding and on-chain submission; a quote or relay response alone cannot prove a received usable note. Requested amount is not a contract-enforced invoice; check actual note value and slot.

## Configuration and permissions still required

No live environment variables are currently sufficient. Prior to testnet transfer supply an **approved** contract manifest (chain 97, deployment block, vault/entrypoint/registry/relay/verifiers), RPC capable of log scans, pool and native test asset configuration, matching circuit URLs + verified digests, ASP screening endpoint and eligible registrations, relay details/quote/submit endpoint, two independent registered funded test accounts and private recovery procedures. Keep signer keys outside this repo. `VITE_REOWN_PROJECT_ID` is only an optional public WalletConnect project identifier, **not** a protocol deployment or settlement secret.

## Reproducible steps to change this decision

1. Get operator/sponsor permission for the exact chain-97 setup and confirm entry eligibility; record asset, minimum, fees, deployer provenance and bytecode identities. Explicit authorization is required before any transfer, funding or deployment.
2. Validate chain ID, deployed bytecode, ASP root/screening, relay details and processor address; verify circuit SHA-256 digests and installed SDK 1.1.0 method/types against deployed verifiers.
3. With funded registered test accounts, generate two distinct requests, save/reload buyer state, obtain signed quote, prepare/relay a **real** payment, then independently verify finalized transaction and merchant recipient's correct slot, asset, exact usable note and order binding.
4. Reserve one durable attempt, check principal + fee and return expiry, relay an authorised full reverse transfer, reconcile the original attempt through receipt/chain evidence and have the returning buyer discover a usable matching note. Repeat status checks after client/API restarts; confirm no second transfer.
5. Record real transaction hashes, receipt status and blocks, deployment/asset identifiers, sanitized note commitments, evidence timestamps and commands in this document. **None are available yet for Return Pair public testnet.**

This gate does not permit mainnet or even public testnet spending on its own. Conditional GO requires steps 1–2 and explicit operator approval; GO requires both real public transfers and discovery in steps 3–4.
