# Task Plan: Return Pair testnet-readiness execution

## Goal
Audit the existing product, document the protocol feasibility gate and architecture, then deliver the highest-priority locally verifiable reliability improvements without initiating transfers or deployments.

## Phases
- [x] Audit repository, baseline commands, and protocol evidence
- [x] Write actual-state execution, architecture, security, testing and feasibility documents
- [x] Implement a bounded, test-first reliability improvement supported by the audit
- [x] Run full relevant verification, record status and remaining blockers

## Key Questions
1. Is the installed SDK usable against an authorised supported test deployment?
2. What production-facing functionality is simulated or unauthenticated today?
3. Which reliability gap is safest to close before live settlement?

## Decisions Made
- No external transfers, contract deployment, or hosted infrastructure changes without authorization.
- Preserve the existing stack and working tree.
- Work on branch `return-pair-testnet-readiness`, fast-forwarded to remote `ad12b99` before changes; do not mix the stale baseline with new-branch results.
- Prioritize a standalone durable refund-attempt reservation boundary; do not attach any settlement provider or expose a new refund HTTP action while protocol feasibility and payment verification are blocked.

## Errors Encountered
- Pinned runtime absent initially; isolated Node 24/pnpm 12 resolved this.
- First install timed out after downloading packages; offline frozen retry completed.
- Baseline browser run on old commit had two desktop timeouts; later remote commit raised test timeout and changed the UI. Rerun against updated branch.
- New remote commit adds substantial Reown dependencies; frozen installation timed out once and was restarted in background.
- Full suite on updated main + new tests passed 23/23 (slow wall clock). First foreground build exceeded 10 minutes; separate background rerun succeeded in 2m 27s with SDK browser-compatibility and bundle-size warnings. Targeted refund tests initially failed due to teardown hook order, then passed 7/7. Browser suite passed 26/26 at desktop and mobile widths.

## Status
Local audit, isolated reservation foundation and verification complete. Public chain-97 settlement is still NO-GO; no live transfer or deployment performed.
