# Return Pair: BNB Smart Chain testnet readiness

28 December 2026 | Read-only checks | Target chain ID 97 (0x61)

**Decision: keep live payments disabled.** BNB testnet is reachable. We did not verify a supported Privacy Pools v2 deployment with a usable ASP (deposit screening) and relayer for this chain. This is a finding about publicly discoverable infrastructure. Private or unpublished setups remain possible.

## 29 December 2026: public network and browser checks

`pnpm run test:network` verified public chain 97 against PublicNode and BNB Chain's testnet endpoint at blocks 151320703 and 151320702. Both reported genesis `0x6d3c66c5357ec91d5c43af47e234a939b22557cbb552dc45bebbceeed90fbe34` and 100,000,000 wei/gas. Multiplying the earlier local deployment gas by that price gives 0.0023700072 tBNB. This is a rough deployment-only estimate, excluding buyer deposits, reserves, ASP and relayer operations. No connected deployer or funded operator was available. No public transaction was submitted.

`/app` and `/book/:id` handle wallet network checks and single-slot SDK request pairing. The organizer and buyer have separate browser storage. Checkout cannot move funds. A funded testnet signer, verified contract manifest, registered identities, screening, relay services and a proven public round trip are still required. The earlier sections below describe separate experiments.

## 29 December 2026: HTTP relayer rehearsal (current)

`pnpm run test:rehearsal` now uses [a loopback HTTP adapter](experiments/local-relayer.mjs) in place of the fixed-fee submission below. It requires the same sandbox plus installed `upstream/packages/relayer/relayer` dependencies including ts-node. The SDK calls the pinned upstream quote and relay controllers, validation pipes, EVM services and contract simulation over the two transfer endpoints. Only the local native asset is enabled. Anvil handles EIP-712 signing, transaction signing and nonce assignment. The harness supplies local configuration, HTTP routing and signature verification. The full Nest application, discovery, production signer and stuck-nonce handling remain untested.

The upstream transfer processor is the operator account calling `PoolVault.transact` directly. The signed quote uses the relay contract in its EIP-712 domain. Each proof binds the operator and signed data. Verify the mined vault event, matching output commitments, nullifiers, fee and balance deltas including gas. The buyer deposits 0.0065 and the merchant reserves 0.002 in local units. The payment and refund each deliver 0.005. The buyer spends 0.0038 from the recovered note.

The pinned version budgets 850,000 gas for either shape. With its default flat fee the two-input refund cost 1,034,848,914,400,430 wei against a quote of 875,675,662,721,000 wei in one run. The local harness sets `flat_fee_amount` to 200,000,000,000,000 wei for every transfer, including smaller ones, and checks measured cost coverage. This overcharges smaller transfers relative to gas cost and is specific to the fixture. Re-evaluate shape-aware pricing before public use.

Recovery test: discard the SDK submission result, watch the local vault from the pre-submission block for up to 15 seconds, and require matching inputs, outputs, operator, asset, value and a successful receipt in the matching block. Missing evidence stays unresolved and never causes a second submission. The merchant reconciles in the running process. Public-chain finality and merchant restart recovery remain open.

### Buyer restart and encrypted recovery

The [buyer process](experiments/buyer.mjs) creates a single-checkout snapshot of the generated local SDK identity, request storage and original pair. [Recovery storage](experiments/buyer-recovery.mjs) seals the snapshot with AES-256-GCM and a random 32-byte unlock code, binding the chain, vault, owner and order. The buyer flushes and reloads it, checks the restored request and checks the merchant acknowledgement before paying. The merchant receives the shareable request. The runner waits for the checkout process to exit before issuing the 0.005 refund. A fresh buyer process reads the snapshot, fetches the receipt, discovers the refund and spends 0.0038 through the relayer. The merchant verifies that payment independently.

`pnpm test` covers an absent, truncated, altered or misdirected snapshot, an incorrect unlock code and accidental overwrite. `pnpm run test:rehearsal` checks process exit order, the real proof and the resulting balances. Both use disposable data. The runner hosts the merchant and controls the test unlock code and checkout reference. It passes them via IPC, removes the temporary file on normal teardown and does not simulate a separate trust boundary. The snapshot is for discovery only; it is not an up-to-date balance or record of spent notes. The buyer still receives the transaction hash and tree data from the runner. Browser storage, user-controlled backup, loss of the runner or device, independent chain indexing and public settlement remain unverified. Keep live checkout disabled.

## 29 December 2026: connected local payment and refund (earlier fixed-fee run)

**Local result:** A buyer spent a recovered refund in a third verified transfer. The [rehearsal](experiments/rehearsal.mjs) runs on an unforked, disposable Anvil node with chain ID 97. Public BSC testnet settlement, sponsor eligibility and the live application remain unverified.

Run `pnpm run test:rehearsal` from this directory with Node 24 on the prepared Windows machine. The [local deployment](experiments/local-pool.mjs) expects `%TEMP%/opencode/return-pair-v2-pinned/` containing the pinned upstream checkout below, compiled Foundry artifacts under `upstream/packages/contracts/out`, installed upstream dependencies, built core SDK and mock ASP, and the Anvil Windows package under `tools/node_modules`. An ordinary app install alone is insufficient. The first run downloads public circuit files into `.data/circuits/` and checks their sizes and digests. The extra 1x2 and 2x3 circuit digests come from the installed SDK 1.1.0 manifest. RPC and ASP bind to loopback. The chain and mock ASP stop after each run.

1. Deploy Poseidon from the upstream dependency's packaged creation bytecode. The via-IR test artifacts produced runtimes of 40,026 and 51,527 bytes, above the standard EVM limit of 24,576. Keep the limit enabled. Deploy LeanIMT, router, proxies, verifiers, announcer and relay. Only the two required transfer dimensions are configured.
2. Register separate buyer and merchant accounts. Deposit 0.006 local native units for the buyer and 0.00003 for the merchant's fees. Encrypt notes and ASP payloads via the SDK. Manually approve each label through the official mock ASP and compare its roots with ASPRegistry. Screening is simulated.
3. Validate the paired requests before sending. The buyer pays 0.005 privately. The merchant discovers the payment and spends it together with its fee reserve to return 0.005. The refund requires only the public return request from the buyer. The sender uses a fixed 0.00001 fee per transfer. A local operator calls PrivacyPoolRelay directly. No HTTP relayer, dynamic quote or real gas reimbursement is exercised.
4. Retrieve the refund receipt again by hash, reload the saved request from SDK memory, match the decrypted commitment against the vault event and spend 0.004. The buyer retains 0.00099 in change. An exact refund replay fails in contract simulation. New independently funded duplicate refunds still need application-level prevention.

Observed gas in one run: 23,700,072 total across deployment and configuration, 814,029 for payment, 1,048,636 for refund and 798,856 for the follow-up spend. These figures exclude participant setup, deposits and root publication. They are local measurements, not a public deployment budget.

**Remaining checks:** wire the official relayer service and quote flow, test independent clients and durable encrypted recovery, reconcile missing receipts and finality, and verify the public deployment configuration before requesting authorization. Both identities currently run in one process. The buyer takes no action during refund issuance; device loss and a full process restart are outside this test. Keep `/app` simulated.

## 29 December 2026: upstream checkout and local deposit verification

**Local deposit proof verified. Live payments remain disabled.** Inspected [0xbow revision 61fac03](https://github.com/0xbow-io/privacy-pools-v2-monorepo/tree/61fac03acd1fc306164ddc234f7fac4147d04493). Patcito confirmed in the supplied Telegram exchange that chain 97 needs custom configuration and directed eligibility questions to the organizers. No organizer approval has been received.

### What ran

- `pnpm run test:deposit` uses [the pinned public artifacts](experiments/deposit-proof.mjs), checks their byte lengths and SHA-256 digests, then uses the installed EVM SDK 1.1.0 to prepare, prove and verify a deposit. It independently checks the output commitment, native token, 0.005 test amount and synthetic context. The first run downloads public artifacts into ignored `.data/circuits/`; subsequent runs validate the cache. The synthetic context is a test value, not a transaction binding.
- `pnpm run test:deposit --solidity` also passes the same proof through the pinned Solidity verifier in a disposable Foundry test VM. Use Forge 1.7.1 and locally installed solc 0.8.32 (or set `RETURN_PAIR_FORGE` and `RETURN_PAIR_SOLC` to executable paths). No RPC, wallet or broadcast. This proves interoperability for the deposit circuit only. The upstream EVM package declares 1.0.2, so verify transfer compatibility separately.
- `pnpm test`: 11 passed. `pnpm run build`: passed. [Local chain 97 configuration](experiments/chain97.mjs) restricts the RPC to loopback and checks role addresses. A temporary Jest test validated its output against upstream `zEvmSafeChainConfig` using distinct fixture addresses. This is a public config fragment, with no signers or funded relay.
- Isolated upstream tools and sources: `%USERPROFILE%/AppData/Local/Temp/opencode/return-pair-v2-pinned/`, outside the application. Node 24.21.0, pnpm 10.27.0, frozen upstream lockfile with install scripts disabled. Used the archive with selected source files, restored `contracts/lib/lean-imt` from its locked npm dependency, and verified 27 Solidity verifier files against the Git LFS pointers. Docker was unavailable and unnecessary for these checks.
- Upstream tests: `packages/mock-asp` Vitest 77/77; `packages/relayer/relayer` Jest EVM schema and chain config 23/23; `packages/contracts` Forge offline unit suites ASPRegistry 21/21 (4 fuzz runs), AccessRouter, Keystore, Entrypoint, PoolVault and PrivacyPoolRelay 171/171 (8 fuzz runs). These are selected component tests. No persistent infrastructure or end-to-end service cluster was started.

### Deployment constraints

- [License map](https://github.com/0xbow-io/privacy-pools-v2-monorepo/blob/61fac03acd1fc306164ddc234f7fac4147d04493/LICENSE) and [contract terms](https://github.com/0xbow-io/privacy-pools-v2-monorepo/blob/61fac03acd1fc306164ddc234f7fac4147d04493/packages/contracts/LICENSE): BUSL-1.1 grants non-production use and limits the production grant to authorized deployments. Preserve license notices and keep any demo strictly non-production. The relayer and circuits are GPL-3.0-or-later, SDK and mock ASP MIT, subject to file-specific exceptions. Review obligations before distribution or public operation.
- [Deployment script](https://github.com/0xbow-io/privacy-pools-v2-monorepo/blob/61fac03acd1fc306164ddc234f7fac4147d04493/packages/contracts/script/README.md): no chain 97 preset in the checked config and asset registries. Configure governance, roles, assets and deployment records separately. The upstream EVM sandbox defaults to Sepolia's chain ID. Avoid the standard script's mainnet fork. A BSC testnet read at block 151277068 via PublicNode found 23478 and 14189 bytes at the documented T3 and T4 addresses respectively; verify bytecode identity before linking. dRPC timed out. Gas price sample: 100000000 wei per gas, insufficient to estimate total deployment costs without a representative gas measurement.
- Next local gate: wire a disposable, isolated EVM stack to the actual mock ASP and relayer, verify screening and both private transfers with separate participants and prove restored funds are spendable. Hold public deployment, real spending and mainnet use for express approval. No claim of prize eligibility or production readiness.

## Evidence

- [HackQuest](https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon) allows BNB testnet and requires a core SDK operation with a working private flow. Acceptance of an unofficial deployment with mock screening needs sponsor confirmation.
- [Official deployments](https://docs.privacypools.com/deployments) list [BNB 56](https://docs.privacypools.com/deployments/bnb) and [Sepolia 11155111](https://docs.privacypools.com/deployments/sepolia) for development. The local and npm latest SDK versions were both 1.1.0. `Object.keys(DEPLOYMENTS)` in the installed SDK returned only `11155111`. A custom deployment can be supplied separately.
- PublicNode returned block 151115140 (2026-12-28 13:06:29 UTC). At that block on **97**, `eth_getCode` returned zero bytes at the published production addresses for PoolVault, Entrypoint, Keystore, ASPRegistry and PrivacyPoolRelay. This checks only those addresses. No mainnet RPC was used.
- [Hushstub](https://github.com/chenyiheng162-byte/hushstub#public-bsc-testnet) publishes [unofficial chain 97 addresses](https://github.com/chenyiheng162-byte/hushstub/blob/main/deployment.chain97.json). Its authors say their mock ASP approves all deposits and neither the ASP nor relayer is hosted. Bytecode at an address does not establish compatibility or service availability. Their transaction examples belong to their demo.

## Service discovery

Only public metadata requested. A missing response is inconclusive. A relayer must advertise support for the right chain and pool. An ASP root alone would not establish deposit approval. See [relayer discovery](https://docs.privacypools.com/operations/relaying) and [ASP API](https://docs.privacypools.com/protocol/asp/snapshot-api).

- [Dev ASP](https://api-dev.0xbow.io/global/public/entrypoints): <urlopen error [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: certificate has expired (_ssl.c:1006)>
- [Dev relayer](https://relayer-v2-staging-149184580131.us-east1.run.app/v1/details): <urlopen error [Errno 11001] getaddrinfo failed>
- [Public ASP directory](https://api-v2.0xbow.io/global/public/entrypoints): <urlopen error [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: certificate has expired (_ssl.c:1006)>
- [Public relayer directory](https://relayer-v2-prod-149184580131.us-east1.run.app/v1/details): <urlopen error [Errno 11001] getaddrinfo failed>
- [Dev ASP chain 97](https://api-dev.0xbow.io/association-set/root?chainId=97): <urlopen error [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: certificate has expired (_ssl.c:1006)>

## Independent testnet checks

Code sizes refer to Hushstub?s PoolVault, Entrypoint, Keystore and ASPRegistry, respectively. Empty log results show query acceptance only. A null receipt from a single RPC cannot disprove a historical transfer.

- `https://data-seed-prebsc-1-s1.bnbchain.org:8545`: Chain 97. 0x493831fa78: status 0x1 block 150332792 vault logs 4; 0xab5b1a6803: status 0x1 block 150314646 vault logs 4; logs: {'code': -32005, 'message': 'limit exceeded'}; 0x8BD8fa5D code bytes: 141; 0xe7470fE9 code bytes: 141; 0x7D686Af4 code bytes: 141; 0x2F4c544b code bytes: 141
- `https://bsc-testnet-rpc.publicnode.com`: Chain 97. 0x493831fa78: no receipt returned; 0xab5b1a6803: no receipt returned; PoolVault log range 151115402 to 151115501: 0 events; 0x8BD8fa5D code bytes: 141; 0xe7470fE9 code bytes: 141; 0x7D686Af4 code bytes: 141; 0x2F4c544b code bytes: 141
- `https://bsc-testnet.public.blastapi.io`: HTTP 403 Forbidden
- [Explorer 0x493831fa78](https://testnet.bscscan.com/tx/0x493831fa786258a4abae83273dff785c71f0d08813074a63187a86cfd7dc6fa5): <urlopen error [Errno 11001] getaddrinfo failed>
- [Explorer 0xab5b1a6803](https://testnet.bscscan.com/tx/0xab5b1a6803b6a2aab606539737e7b689b46cface139c59e2fd66fa5c9645a78d): <urlopen error [Errno 11001] getaddrinfo failed>

## Follow-up: can we refund a private checkout?

28 December 2026. **Hold the app build.** A third-party demo returned an SDK-compatible fee quote. We still need sponsor confirmation, permission to use the infrastructure or our own approved setup, and an end-to-end payment and refund test. No wallet was connected or transfer submitted.

### Chain 97 observations

- Both the [production relayer](https://relayer-v2-prod-149184580131.us-east1.run.app/v1/details/evm/97) and [staging relayer](https://relayer-v2-staging-149184580131.us-east1.run.app/v1/details/evm/97) returned HTTP 400, `Config for chainId 97 not found on chain evm`. This narrows the earlier DNS uncertainty to those specific services. An unpublished hackathon setup is still possible.
- [Twofold](https://github.com/sidecoo/twofold) publishes an [independent deployment](https://github.com/sidecoo/twofold/blob/main/infra/chain97/deployments/bsc-testnet.json) and a [prior transfer](https://testnet.bscscan.com/tx/0x9291591f73bb22a54b1e4088aa21fc64876e997299a8861399d563b8378f8263). A chain 97 RPC returned a successful receipt. Only the project identifies the parties and amount. Its [screening service](https://twofold-asp.sidecoo.com/health) reported `demo: true`; its [rules](https://twofold-asp.sidecoo.com/rules) say `DEMO MODE: batches every 2 minutes, for recordings only`. Local Python TLS validation failed for these services; Node with normal validation succeeded.
- The [chain details](https://twofold-relay.sidecoo.com/v1/details/evm/97) and [transfer quote](https://docs.privacypools.com/operations/get-fee-quote) response passed SDK 1.1.0 schema checks. `POST https://twofold-relay.sidecoo.com/v1/quote/evm/97/transfer` with native BNB, one input and `commit: true` returned HTTP 201, fee `99000000021000` wei and a signed commitment field. This is an expired sample. Schema validation does not establish signature validity, proof acceptance, processor funding, or recipient discovery.

### Product constraints and alternatives

- [Payment modes](https://docs.privacypools.com/using/paying-a-request): direct deposits reveal the depositor and amount. Private transfers require registration, a funded shielded balance and a relayer. [Threat model](https://docs.privacypools.com/introduction/threat-model): deposits and withdrawals are public; sparse activity reduces privacy. Order records, messaging and link access can still identify a customer.
- [Payment requests](https://docs.privacypools.com/operations/payment-requests) use public tags that do not authenticate the sender. Bind the buyer-approved return request to one checkout before accepting payment, prevent substitution and verify the received asset and amount. Test forwarding a link between two clients. Never infer the refund recipient from a tag alone.
- [Request creation](https://docs.privacypools.com/operations/create-payment-request) and [discovery](https://docs.privacypools.com/operations/discover-by-paymentid): preserve and back up the recipient's local recovery data securely. A public request or wallet reconnect alone cannot restore lost note secrets. Test a buyer going offline, merchant funding a full refund plus fees within the window, then buyer restoring on a clean client, syncing and proving the returned note is spendable. Test an expired request and interrupted confirmation without paying twice. The refund credits the private balance; withdrawal is separate.
- [Stripe](https://docs.stripe.com/payments/stablecoin-payments) already has stablecoin Payment Links and original-wallet refunds. [CryptoProcessing](https://docs.cryptoprocessing.us/payment-requests/refunds) emails a form to collect the refund address. [ZecHub](https://zechub.wiki/ig/guides/shielded-payment-processing-developer-guide) describes collecting a refund address at checkout for shielded payments. Pairing a second private request with a merchant invoice is the product hypothesis. These examples cannot establish uniqueness or customer demand.

## Local experiment: paired request discovery (28 December 2026)

**Local SDK checks passed. Live round trip blocked.** Run `node --test tests/paired-sdk.test.ts` from this directory. The [experiment](experiments/local-pair.mjs) is isolated from checkout and uses SDK 1.1.0, two ephemeral viewing identities and separate in-memory request stores. It uses the workshop amount of 0.005 tBNB and one request slot per direction. Multi-input transfers still need separate testing.

- The [tests](tests/paired-sdk.test.ts) exchange only the seven public request fields through the existing pair validator. Both directions use SDK-generated encrypted payloads and the SDK payment-request scanner. Labels, event metadata and commitment evidence are synthetic. Neither participant is a funded wallet.
- The merchant discovers the payment and creates a return event without calling the buyer. A fresh request service using the buyer's retained identity and store discovers the refund once. A sequential replay after reconnecting does not credit it again. This tests local receipt recording; it does not establish exactly-once network submission or protection against simultaneous sessions.
- An unrelated identity and the original identity without its request store both fail to recover the return. Reloading the original store works. No durable backup or recovery across a device loss has been proven.
- The initial test caught a comparison against supplied terms that accepted an underpayment when those terms were also changed. The experiment now verifies against the recipient's original stored terms. The regression covers the changed terms, a changed commitment and an expired send. A production service must additionally authenticate the order-to-return-request binding and independently check finalized chain evidence.
- Read-only checks: both official chain 97 relayer details endpoints returned HTTP 400 (configuration missing). Twofold still advertised recordings-only screening. PublicNode and dRPC reported chain 97 and 141 bytes at the Twofold PoolVault address. For the historical Twofold transaction linked above, PublicNode returned no receipt on recheck and dRPC returned status `0x1` at block `0x8e75f2c`. Missing receipts must remain unresolved until reconciled. This transaction belongs to Twofold.

No wallet, proof, transfer, deployment, spending or external messaging was involved. Resume with a sponsor-confirmed deployment and authorized relayer and ASP, then verify both funded transfers, receipt finality and the buyer's ability to spend the returned note. Keep live checkout disabled until those checks pass.

## What would change the decision

Ask [0xbow support](https://t.me/privacypoolspublic): "For the HackQuest BNB Privacy Hackathon, is there a supported chain 97 v2 deployment? Please share the contract manifest, deployment block, asset and minimum amount, SDK and circuit versions, ASP and relayer URLs, and test funding instructions. If none exists, does an independently deployed v2 pool using a disclosed mock ASP and a real relayed SDK transfer on public BSC testnet qualify? Would a third-party deployment used with the operator's permission also qualify?"

Require matching verifier and [circuit artifacts](https://docs.privacypools.com/sdk/circuit-artifacts), an approved deposit, a usable fee quote and a confirmed relayed payment discovered by a separate recipient before enabling live checkout. Repeat in reverse for the refund. No proof generation, wallets, transactions, spending, deployments or sponsor contact were part of this check.
