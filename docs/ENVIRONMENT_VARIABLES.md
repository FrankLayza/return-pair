# Environment variables

| Name | Current effect | Secret? / restrictions |
| --- | --- | --- |
| `VITE_REOWN_PROJECT_ID` | Optional 32-hex-character public Reown project identifier; enables WalletConnect choice in `src/Wallet.tsx` | Public, baked into Vite output. Restrict allowed origins in Reown dashboard; not a private key or protocol configuration. |
| `RETURN_PAIR_TEST` | Selects in-memory local API stores in `vite.config.ts`; set automatically by Playwright configuration | No; never use as a production settlement mode. |
| `RETURN_PAIR_PREVIEW` | Chooses preview web server for Playwright (`playwright.config.ts`) | No. |

No RPC, ASP, relayer, chain-97 deployment, signer, database URL, session-secret or production settlement environment variables are implemented. Do **not** fabricate them to make a transfer appear available. A future `.env.example` must contain only placeholders after names and deployment policy are implemented. Avoid storing private keys or recovery material in any frontend `VITE_*` variable.
