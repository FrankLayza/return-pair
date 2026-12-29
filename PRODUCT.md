# Return Pair

**A private refund for a cancelled booking, even when the buyer is offline.**

| | |
|---|---|
| Event | [BNB Privacy Hackathon](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon), Privacy Pools v2 track |
| Status | Product proposal, 28 December 2026. No live integration or customer validation yet. |
| Decision | Pursue only if a working BNB testnet setup and the team's eligibility are confirmed. Keep the primary Zama entry on schedule. |
| Prize and deadline | $2,500 track pool. Submit by 15 January 2027, 23:59 UTC (16 January, 00:59 UTC+1). |

## The user problem

Bob pays privately for tomorrow's workshop. The organizer cancels after Bob closes his browser. His payment did not give the organizer a public wallet address to send money back to. Asking him to come back, identify the order and supply an address adds a support conversation and a new disclosure.

**Product promise:** At checkout, Bob's app prepares a private return destination alongside the merchant's payment request. If the booking is cancelled, the organizer can approve a full refund while Bob is away. When Bob returns, his app can find the funds using the saved request. He never has to send support a public wallet address.

**Who decides:** The organizer still has to authorize and fund the refund. The product cannot force a dishonest or insolvent merchant to pay. It routes funds to the destination agreed at checkout. It does not establish who originally funded the order.

### Evidence and assumptions

- **Sourced:** [BTCPay Server](https://docs.btcpayserver.org/Refund/) documents a refund link and customer-supplied destination. [BitPay](https://support.bitpay.com/hc/en-us/articles/205071499-How-do-I-refund-a-fully-paid-invoice) describes email and address collection. [ROZO](https://forum.zcashcommunity.com/t/pay-openrouter-and-venice-ai-with-zec/58192) already associates a refund address with an order in another ecosystem. Our contribution is the two-way Privacy Pools workflow and its recovery behavior.
- **Hypothesis:** Organizers accepting private payments will prefer setting up the return at checkout. Ask two organizers about their last cancellation, what information they collected, and whether their policy allows refunds to a pre-agreed destination. If neither has this problem or both require verified payer identity, reconsider this audience. A friend testing the interface can validate comprehension only.
- **Team fit:** The [builder profile](../hackathons/_playbook/builder-profile.md#L11-L29) records repeated wallet approval friction, backend strength, limited design capacity and up to 15 hours a week. Keep two views, count every wallet prompt including setup, and use familiar checkout controls. [Line 7](../hackathons/_playbook/builder-profile.md#L7) cautions against assuming firsthand demand.

## Scope and feasibility

**Sourced:** [HackQuest](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) requires at least one core v2 TypeScript SDK operation and a working BNB mainnet or testnet flow. Hinkal offers the same prize pool and requires mainnet. Privacy Pools permits a testnet entry. The [official deployment list](https://docs.privacypools.com/deployments) documents BNB mainnet (56) and Sepolia for development. We have not verified an official BNB testnet (97) deployment. [Hushstub](https://github.com/chenyiheng162-byte/hushstub) reports using an unofficial deployment and mock screening.

**Proposed two-hour feasibility check:** Confirm access to a compatible chain 97 pool, matching SDK and circuit artifacts, a log-capable RPC, an Association Set Provider (ASP) that approves test deposits, and a working relayer. Require one real relayed test transfer that the recipient discovers. Ask [0xbow](https://t.me/privacypoolspublic) whether any unofficial test setup is acceptable, and ask HackQuest whether the team may submit a separate project. A multi-select track field alone does not establish eligibility. No deployment, spending or mainnet use is authorized by this document.

| Finding | Decision |
|---|---|
| Eligible, transfer succeeds, and 14-20 hours available | Attempt the full refund demo. This estimate assumes existing test infrastructure, ready test accounts and time for submission materials. |
| First transfer works but the reverse leg exceeds the available time | Consider **Did It Land?**: recover an interrupted private checkout through merchant discovery without asking for a second payment. Estimate: 8-12 hours. Same [builder constraints](../hackathons/_playbook/builder-profile.md#L16-L29). |
| No supported test route, a new stack would be necessary, or eligibility remains unresolved | Pause the side entry. Do not present Sepolia, a local simulation, or a BNB status marker as a qualifying BNB private transfer. |

**Pilot boundary:** One merchant, next-day bookings, one supported test asset, a single recipient note per payment, one full refund in the same asset, and two already funded and registered test accounts. No partial refunds, forwarded invoices, gifts, withdrawals, escrow, fiat conversion or integration with Zama balances.

## What the two users do

| Step | Buyer view | Merchant view | Required evidence |
|---|---|---|---|
| 1. Prepare | Review price, deadline and private return destination. Save local recovery state. | Create a unique charge request and acknowledge the paired return request. | Buyer verifies the acknowledged pair against the local copy before Pay is enabled. |
| 2. Pay | Approve the purchase and see confirmation pending. | Discover the incoming note and confirm the booking. | Actual asset, amount, request slot, deployment and confirmed usable note match the order. |
| 3. Cancel | Browser can be closed. | Open the paid booking, check fees and approve a full refund to the saved destination. | A unique durable refund attempt exists before submission. |
| 4. Confirm | No action required during submission. | See pending, confirmed sent, or review required. | Relay submission alone is insufficient. Record confirmed transaction evidence. |
| 5. Receive | Reopen the original profile, synchronize and see the refund credited once. | Retain the original attempt and disable further refunds. | The buyer's client discovers the matching spendable note. Only this view can say the buyer received it. |

### What the application must remember

- **Buyer's device:** Keep the private request recovery material in protected persistent storage. Verify the saved request can be reloaded before accepting payment. The merchant receives only the shareable request. Never log recovery material, private notes or wallet secrets.
- **Merchant order record:** Use a random order reference. Bind the chain, pool, asset, amount in smallest units, two distinct request fingerprints, their deadlines and the shareable return request to that order. Acknowledge the pair over the authenticated checkout session. Freeze it before payment. Restrict access to the merchant and retain only what is needed for fulfillment and dispute handling.
- **Refund record:** Persist the order reference, attempt identifier, status, timestamps and available relay or transaction references. Allow one active or successful refund per order. After the first attempt, show its status wherever the operator opens that order.

### How Privacy Pools v2 is used

Both parties use `generatePaymentRequest()` for their own receiving leg. The paying side uses `prepareFulfillPaymentRequest()` and `relayTransfer()`; the receiving side uses `discoverNotes()`. On refund, those roles reverse. The app handles the order relationship and approval policy. The pool handles the private value movement.

**Sourced limits:** The [SDK 1.1.0 package](https://registry.npmjs.org/@0xbow/privacy-pools-v2-sdk/1.1.0) defaults requests to seven days and describes the requested amount as informational on-chain. Read actual expiry values. A [request tag](https://docs.privacypools.com/operations/payment-requests) does not authenticate the sender. Use [request-specific note slots](https://docs.privacypools.com/recipes/payment-request), [note status](https://docs.privacypools.com/sdk/note-manager) and the actual value received. [Relay fees](https://docs.privacypools.com/operations/transfer) are charged on top.

## Failure modes, fixes and acceptance tests

These are proposed safeguards. The app has yet to demonstrate them.

| Failure | Prevention and recovery | Test that must pass |
|---|---|---|
| Two orders have the same price | Match the expected request slot and unique note commitment. Never select by amount alone. Put ambiguous matches in review. | Pay A and B in reverse order, scan twice, cancel B. A stays paid and B receives one refund. |
| Short, excess, split or unrelated payment | Check chain, pool, request ownership, exact asset, amount and usable note state. Send mismatches to review without fulfillment or automatic refund. | A matching tag with the wrong amount, wrong asset, wrong slot or a pending note cannot confirm a booking. |
| Someone forwards the invoice | Keep checkout in the original session, show the saved return destination before payment and omit sharing controls. Explain that a third party can still fund it. Decline workflows requiring original-payer proof. | A second session cannot change the pair. A funded request is never labeled as identity verification. |
| Support is asked to redirect a refund | Freeze the agreed pair. Remove destination editing and reject changes at the server. If the stored pair no longer matches, stop for review. | Attempt a replacement after payment and again after a restart. No send occurs to the new destination. |
| Two operators click Refund | Atomically reserve the order in durable storage before contacting the relay. Return the existing attempt to later clicks. | Submit concurrently from two tabs and restart the service. At most one outbound submission is initiated. |
| Connection drops before or after submission | Keep the attempt locked. Reconcile the exact attempt against available relay and chain evidence. Escalate unresolved attempts to the merchant with a reference. Never release a lock just because time elapsed. | Interrupt both sides of submission. No second send; a confirmed success closes the attempt, and only proven failure permits another approval. |
| Merchant has no spare balance or quote expires | Verify available approved funds for principal plus fee. Refresh expired quotes before sending. Show the shortfall and retain the full amount owed. | With only the principal available, submission is blocked. Adding the required fee reserve permits a fresh approval. |
| Return request expires | At checkout require the return window to cover cancellation plus processing time. Recheck before refund. If expired, stop and escalate under the merchant's policy. | Test a short window and an expired request. Neither silently routes funds to a public address. |
| Buyer closes the tab or loses local state | Persist and reload request state before payment. Warn that clearing storage can prevent access. If recovery material is gone, explain the limit and investigate the existing attempt before any further action. | A normal restart recovers the refund. A wiped profile shows a recovery warning and never prompts a second payment. |
| Merchant refuses or cannot pay | Explain merchant responsibility before checkout. Keep a private order reference and escalate disputes to the organizer. No guarantee of recovery. | Cancellation without a confirmed refund stays marked as money owed. |
| ASP, RPC or relayer is unavailable | Keep pending funds separate from spendable funds. Resume discovery on recovery. No automatic switch to a public transfer. | Disconnect each service in turn. No false success, second payment or public fallback. |
| Private details leak through the interface or logs | Keep request data out of analytics, support URLs and public receipts. Limit merchant access and disclose metadata. | Inspect logs, browser history and the public transaction view for order details and recovery data. Document what remains observable. |

### The hardest case: did the refund actually leave?

After the operator approves a refund, the app must reserve the order before sending. A missing response is an **unknown outcome**. Show: **"We're checking this refund. Don't send it again. Reference: B."** Keep the original attempt visible across restarts. A verified success ends the workflow. A verified rejection that cannot later settle allows a fresh approval after the original request, funds and fees are checked again. If the provider cannot establish either outcome, keep it in manual review. This can delay an unpaid refund. A local lock alone cannot guarantee exactly-once delivery by an external relay.

**Existing offline evidence:** The [decision model](../hackathons/bnb-privacy-hackathon-side/03-judge-sim/check.py) reconciled 24/24 order permutations. Across 64 three-click scenarios, naive retries caused 16 duplicate outcomes. Keeping the lock caused zero duplicates but left 21 cases locked and unpaid. These counts describe modeled scenarios, not real-world probabilities. The model assumes serialized decisions and durable storage. Live SDK, restart, concurrency and network tests remain outstanding.

## Privacy boundary

| Observer | What they may learn |
|---|---|
| Public chain observer | Deposits and exits reveal public addresses and amounts. Relayed in-pool transfers conceal the direct buyer, merchant and transferred value, while timing, public hints, fees and note counts remain observable. |
| Merchant | Booking details, price and the association between the charge and refund. Existing registration records may already identify the customer. |
| Relayer, RPC and other services | Network metadata and service-specific requests. Timing and a small test pool can make activity easier to correlate. |
| Buyer | Local order and payment details. Anyone with access to an unlocked browser profile may see sensitive information. |

The demo should claim reduced public disclosure. It cannot establish anonymity, conceal the booking from the merchant or guarantee that two transfers are impossible to correlate. See the [protocol threat model](https://docs.privacypools.com/introduction/threat-model) and [request recovery requirements](https://docs.privacypools.com/operations/create-payment-request).

## What would make this competitive?

**Historical evidence:** The [CTRL/SHIFT award transcript](https://streameth.org/watch/yt-2ITe3ENZhi4) identifies [Cloak](https://github.com/spacecatburrito/cloak) and [0xbow.io redesign](https://taikai.network/en/napulETH/hackathons/ctrl-shift-2026/projects/cmqe45niw00mjy48d3qxe0x7u/idea) as the sponsor's first and second choices in a different UI challenge. The original research used indexed transcript text because direct access was blocked. No prior winner for this exact BNB track was verified. Borrow the clear human stakes and the operator-versus-public comparison. Demonstrate both transfers for this event.

**Current competition:** [Hushstub](https://www.hackquest.io/projects/Hushstub) covers private workshop tickets, [Quiet Bill](https://www.hackquest.io/projects/Quiet-Bill) covers payment discovery, and [Mintshade](https://www.hackquest.io/projects/Mintshade) covers checkout and delivery. Lead with the cancellation, offline return and blocked second attempt. These comparisons use public project descriptions.

| Published criterion | Weight | Evidence the team should present |
|---|---:|---|
| Real-world usefulness | 30% | A merchant's actual cancellation experience and the refund steps removed. Label interviews as pending until conducted. |
| Use of v2 features | 25% | Two separate requests, real private transfers in both directions, recipient discovery and order matching. |
| User experience | 20% | Buyer closes the app and returns without supplying a public wallet address. Show wallet prompts and uncertainty clearly. |
| Privacy design | 15% | Side-by-side public and private views with the remaining exposure explained. |
| Technical execution | 10% | Restart, duplicate-click and timeout tests, testnet evidence, reproducible setup and honest limitations. |

The [synthetic panel](../hackathons/bnb-privacy-hackathon-side/03-judge-sim/panel-report.md) projected 90.3/100 for a functioning Return Pair, 85.2 for interrupted checkout recovery and 81.0 for group bookings. Those estimates assume working demos and have weak historical calibration. No actual judge has scored this product.

## Demo and submission checklist

**First minute:** Open on a cancelled workshop. Alice and Bob each paid an illustrative 0.005 test BNB, subject to supported test amounts. Bob is offline. Show the two independent orders, approve only Bob's refund, reload and attempt it again. Show the original attempt. Reopen Bob's profile and discover the confirmed refund. Alice's order remains paid. End by comparing the merchant's order view with the explorer. Label replayed footage and time cuts.

**Remaining video:** Show how the requests were paired, both BNB transaction references, the privacy limits and one failed attempt that stays in review. Disclose pre-funded accounts, mock services and any unofficial infrastructure.

- [ ] Confirm entry eligibility and demonstrate the actual private flow on the accepted BNB network.
- [ ] Publish a repository with setup steps, tests, SDK version, network details and addresses for any deployed contracts.
- [ ] Provide a working app URL and a video pitch of at most three minutes.
- [ ] Include a short write-up covering the user problem, SDK operations, what stays private and known limitations.
- [ ] Supply all four HackQuest links: codebase, app website, X introduction and video pitch.

[Original research brief](../hackathons/bnb-privacy-hackathon-side/01-recon/00-brief.md) | [Alternative ideas](../hackathons/bnb-privacy-hackathon-side/02-ideas/project-ideas.md) | [Full stress-test report](../hackathons/bnb-privacy-hackathon-side/03-judge-sim/panel-report.md)
