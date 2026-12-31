# Notes: Return Pair audit

## Sources
- Local repository and pinned dependencies; observations and command results to follow.

## Findings
- Working tree was clean at start on main. Remote main advanced from d35a4ba to ad12b99 during audit; working branch fast-forwarded to ad12b99. New commits add signed role accounts (`server/accounts.ts`), wallet selection and Reown (`src/Wallet.tsx`), onboarding, and tests. Initial baseline against d35a4ba: 15/15 Node tests passed; build passed with SDK browser-externalization and large-chunk warnings; browser 14/16 passed, two desktop timeouts under the former 30-second limit. These are NOT results for the updated branch.
- Protocol gate: official deployments list chain 56 and Sepolia, not chain 97. `BNB-TESTNET.md` describes a local Anvil + mock-ASP rehearsal and historical third-party chain-97 examples, not a Return Pair public testnet payment. Official docs: https://docs.privacypools.com/deployments and https://docs.privacypools.com/sdk/pool-session.
- Runtime supplied Node 22 and pnpm 12.11.2, so an isolated Node 24.24.0 and pnpm 12.28.0 toolchain was installed under the approved temporary directory. No global toolchain changed.
- Updated main: frozen install completed. Full Node suite passed 23/23 after isolated refund reservation tests. Targeted 7/7 passed after fixing Windows SQLite test teardown ordering. First foreground build timed out; background rerun completed in 2m 27s (7104 modules) with SDK browser-externalization and 3.21 MB minified requestVault chunk warnings. Desktop/mobile browser suite passed 26/26 on updated branch (5m 12s).
