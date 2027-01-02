# Local development & testing without public test BNB

Return Pair development does **not** need a public BSC Testnet faucet. Nothing in the
application submits a transaction today (the UI says “Payments paused”), wallet checks
are read-only, and the full customer/merchant workflow is covered by three local tiers:

| Tier | What it proves | Funds/chain | Command |
| --- | --- | --- | --- |
| 0 — Application tests | Booking/pairing, payment & refund attempt state machines, duplicate prevention, unknown outcomes, reconciliation, merchant overview/detail, restart persistence | None. In-memory/temp SQLite + explicit test doubles for chain probes | `pnpm test` |
| 1 — Browser journeys | Real UI flows in Edge with synthetic injected wallets: sign-up/sign-in, link creation, guest pairing, vault resume-check, merchant overview/search/detail/close, demo simulation | None. In-memory stores (`RETURN_PAIR_TEST=1`) | `pnpm run test:browser` |
| 2 — Local-chain protocol rehearsal | The **actual** Privacy Pools v2 SDK (1.1.0) contracts, circuits/proofs, mock ASP and a loopback relayer harness on a disposable Anvil chain: registration, deposits, private payment, merchant discovery, refund, buyer recovery/spend | Local fake tBNB. No public network, no faucet | `pnpm run test:local-chain` (after `pnpm run local:check`) |
| 3 — Public testnet | Production-like deployment proof | Real test BNB | **Blocked (NO-GO)** — see `PROTOCOL_FEASIBILITY.md` |

Tiers must not be conflated: Tier 0/1 passing says nothing about protocol settlement;
Tier 2 passing proves the pinned upstream protocol stack locally, not a public
deployment, and the Next.js app itself is not wired to the local pool (the rehearsal
drives SDK services in `experiments/pool-session.mjs` directly).

## Phase A audit findings

- **Dependencies:** `@0xbow/privacy-pools-v2-sdk@1.1.0` (pinned exact), `ethers@6.13.5`,
  `next@16.5.3`. No contract artifacts, deployment scripts, or circuit files are
  committed in this repo; the rehearsal consumes a pinned external upstream checkout
  (below) and downloads circuit artifacts to `.data/circuits/` on first run, verified
  against pinned lengths/SHA-256 (`experiments/rehearsal-circuits.mjs`, `pnpm run test:deposit`).
- **Operations requiring public test BNB today: none.** Wallet connect performs
  read-only chain-97 checks (chain ID, genesis, balance) via the wallet/PublicNode;
  sign-in is `personal_sign`. No transfer, deposit, or relay call exists in `src/` or
  `server/`. Public test BNB would only be needed for the blocked Tier 3 proof.
- **Existing local demo:** `/demo` + `server/demo.ts` is a labelled simulation (fake
  identities, conditional SQLite writes, no SDK). The paired-request flow in the real
  app (`src/request-vault.js`, `server/links.ts`) uses real SDK request
  generation/parsing locally but moves no funds. Real protocol transfers happen only
  in `experiments/` (Tier 2).
- **Tooling choice:** Anvil (Foundry) is the local EVM. The existing harness already
  hardcodes the `@foundry-rs/anvil-win32-amd64` package path and needs Forge to compile
  the upstream contracts, so Anvil/Forge come as one toolchain. **Ganache is
  deliberately not installed**: it would add a second EVM with untested viem/SDK
  interactor compatibility and no benefit. Do not install it for this repo.

## Prerequisites & reconstruction (Tier 2 only)

Tier 0/1 need only Node ≥ 24 + pnpm 12.28.0 (`pnpm install --frozen-lockfile`).
Tier 2 additionally needs, outside the repo (never commit these):

| Component | Expected location / version |
| --- | --- |
| Foundry (`forge`, `anvil`) | 1.5.1-stable used here. `forge.exe` in `%TEMP%\opencode\return-pair-v2-pinned\foundry\`; `anvil.exe` at `%TEMP%\opencode\return-pair-v2-pinned\tools\node_modules\@foundry-rs\anvil-win32-amd64\bin\anvil.exe` (the path `experiments/local-pool.mjs` spawns) |
| Upstream monorepo | `github.com/0xbow-io/privacy-pools-v2-monorepo` @ `61fac03acd1fc306164ddc234f7fac4147d04493` in `%TEMP%\opencode\return-pair-v2-pinned\upstream\` (git-lfs required for verifier sources) |
| Upstream deps | `corepack pnpm install --frozen-lockfile --ignore-scripts` (pnpm 10.27.0 per upstream `packageManager`) |
| lean-imt | `packages/contracts/lib/lean-imt/` must be a directory of `.sol` files copied from the locked npm package `@zk-kit/lean-imt.sol@2.0.1` (a shallow clone materialises it as a placeholder file — replace it) |
| Contract artifacts | `forge build` in `packages/contracts` (solc 0.8.32, via-IR — expect a long compile, 30+ min on a loaded machine) producing `out/` |
| core-sdk build | `pnpm --filter @privacy-pools-v2/core-sdk build` **before** mock-asp (its DTS step needs core-sdk types) |
| Mock ASP build | `pnpm --filter @privacy-pools-v2/mock-asp build` → `dist/evm.js` |
| Circuits | Downloaded on first rehearsal run into `.data/circuits/`, digests checked |

`pnpm run local:check` verifies all of the above read-only (versions, pinned rev,
lean-imt, artifact paths mirroring `local-pool.mjs`, mock-ASP/core-sdk builds, relayer
`ts-node`, circuit cache) and exits non-zero listing what is missing. It installs and
starts nothing.

Foundry on Windows: download `foundry_stable_win32_amd64.zip` from
`github.com/foundry-rs/foundry/releases` and extract `forge.exe`/`anvil.exe`.

## Commands

```bash
pnpm test                 # Tier 0: 51 unit/integration tests (incl. tests/local-workflow.test.ts)
pnpm run test:browser     # Tier 1: Playwright (Edge, desktop+mobile, production build on :5197)
pnpm run build            # typecheck + production build
pnpm run local:check      # Tier 2 prerequisite report (read-only)
pnpm run test:local-chain # Tier 2: Anvil rehearsal (alias of test:rehearsal; needs prerequisites)
pnpm run test:deposit     # Tier 2 partial: deposit-proof vs pinned circuit artifacts (downloads circuits once)
pnpm run test:network     # Optional read-only public RPC reachability check (no funds, no transactions)
```

## Local chain configuration & safety

- The rehearsal starts Anvil on loopback with `--chain-id 97`, 7 deterministic
  accounts, fresh unforked state, and asserts block 0 / no fork config before use
  (`experiments/local-pool.mjs`). Chain 97 is reused **locally** so the existing
  SDK/app chain configuration (`experiments/chain97.mjs`) applies unchanged; the
  guards make accidental public use impossible in this harness: RPC must match
  `http://127.0.0.1:<port>`, contract addresses are freshly deployed per run, and
  accounts are Anvil's disposable well-known accounts. Never fund these accounts on
  a public network, never reuse their keys elsewhere, and never point the Next.js
  app at a public deployment using local addresses.
- The app itself has **no** local-chain configuration: no RPC/contract env vars are
  read for settlement (there is no settlement code). `RETURN_PAIR_TEST=1` only
  switches the app's SQLite stores to memory for Playwright. There is therefore no
  path by which app traffic can reach the rehearsal chain or a production network.
- Mock ASP (`packages/mock-asp` upstream `dist/evm.js`) approves labels locally; it
  is a disclosed test double, not production screening. The loopback relayer harness
  (`experiments/local-relayer.mjs`) runs the pinned upstream quote/relay services
  with a fixture fee — see `BNB-TESTNET.md` for its limits.

## Two-wallet local proof (Tier 2, `experiments/rehearsal.test.mjs`)

Maps to the required steps: (1–2) payment + return requests generated with the real
SDK, buyer vault encrypted/reloaded across a process exit; (3–4) relayed payment
submitted and verified on the local chain (receipt, vault event, commitments);
(5) merchant discovers the matching usable note; (6–8) merchant-approved refund
(relayed in reverse, lost-response path reconciles by watching the vault — never
resubmits — exactly three operator transactions total); (9) fresh buyer process
discovers and spends the refund from the encrypted snapshot; (10) restart safety is
covered at app level by Tier 0 (`tests/local-workflow.test.ts`, refund/payment store
restart tests) — the rehearsal chain itself is disposable by design.

Result of the 2 Jan 2027 reconstruction run: Foundry 1.5.1 installed; upstream cloned
at the pinned rev with LFS verifier sources; dependencies installed (pnpm 10.27.0,
frozen, scripts disabled); lean-imt restored from the locked npm package; core-sdk
and mock-asp built. `pnpm run local:check` passes everything except compiled
contract artifacts: the via-IR `forge build` (269 files, solc 0.8.32) was still
compiling after ~50 minutes on this machine, so the rehearsal itself was **not
re-run** in this session. The same flow passed on 29 Dec 2026 during the original
setup (evidence and gas figures in `BNB-TESTNET.md`). To finish verification here:
wait for the build (`packages/contracts/forge-build.log` in the pinned checkout),
then `pnpm run local:check` (expect READY) and `pnpm run test:local-chain`.

## Known limitations

- Public BSC Testnet (97) Privacy Pools deployment/ASP/relayer remains unverified and
  unauthorised (`PROTOCOL_FEASIBILITY.md` NO-GO). Tier 2 compatibility is proven only
  against the pinned upstream artifacts/circuits on Anvil.
- Only the 1×2 and 2×3 transfer circuit shapes are configured in the rehearsal.
- The Next.js UI is not wired to the local pool; Tier 2 exercises SDK services in
  Node (`experiments/pool-session.mjs`), not browser checkout.
- Forge via-IR compilation is slow; budget 30–60 minutes for a cold contract build.
- The upstream checkout, Foundry binaries and compiled artifacts live in `%TEMP%`
  and can be wiped by OS/temp cleanup — re-run `pnpm run local:check` after restarts
  to see exactly what is missing, then follow the reconstruction table above.
