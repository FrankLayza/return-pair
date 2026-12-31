# Return Pair

Create one workshop link per guest and pair private payment and return requests using the Privacy Pools v2 SDK. Public BSC testnet settlement is pending. No wallet transfer or refund can be submitted from the app yet.

## Run locally

Use Node 24 and pnpm 12.28.0 (pinned in `package.json`). Run `pnpm install --frozen-lockfile`, then `pnpm run dev`. Open http://127.0.0.1:5173/app. The app runs on Next.js 16 (App Router); `/api/links` and `/api/demo` are Next route handlers backed by the local SQLite pilot stores in `.data/`. The previous Vite entry point remains as rollback only: `pnpm run dev:vite` / `pnpm run build:vite`.

1. Use **Open app** (`/app`) to choose **Sign up as customer** or **Sign up as merchant**. The **Sign in** button switches both tickets to returning accounts. A valid session resumes the matching workspace. The landing page’s **Create a booking link** action opens `/app/merchant` directly for drafting. For a new organizer, select **Sign up as merchant**. Choose an installed wallet, approve BSC Testnet (97) if prompted, then review and sign the account message. Returning merchants can select **Sign in**. **Connect wallet** alone checks the account, chain, genesis and public balance. No tBNB is needed.
2. Name the workshop and studio, choose a future date and create a link for one 0.005 tBNB seat. Share it privately. For a local test, use another browser profile on this computer and a different wallet address.
3. Customers can inspect the ticket before choosing **Sign up as customer** or **Sign in**. Save the return request separately to claim the seat. Revisit it under **My bookings** (`/app/bookings`). Merchants can refresh their links to see the pairing and close an unpaid reservation.

### WalletConnect with Reown AppKit

Create a Return Pair project in the [Reown dashboard](https://dashboard.reown.com/), restrict it to the app origins and set `NEXT_PUBLIC_REOWN_PROJECT_ID` to its public 32-character project ID before starting the dev server or building (`VITE_REOWN_PROJECT_ID` is still accepted by the Vite rollback). Restart/rebuild after changes; the public value is embedded in the browser bundle. Never supply a wallet key or a server credential. Without an ID the WalletConnect option is disabled and browser wallets work locally.

Select **WalletConnect** to load AppKit and its ethers adapter. Use the QR code from a desktop or select a wallet on the same phone. Approve BSC Testnet (97), return to the original browser and select **Sign message**. If the phone stays in the browser, reopen the wallet to approve. The local app runs on loopback, so a phone cannot open the computer's localhost URL. Use a desktop browser plus a phone for a cross-device scan. WalletConnect moves wallet requests; the browser still holds the private booking material. A connection alone never signs into Return Pair.

Reown handles wallet discovery and relay traffic. AppKit analytics, social login and purchase features are disabled. PublicNode supplies chain reads. Review [Reown terms](https://reown.com/terms-of-service) before launch. The project disables the AppKit version-check postinstall script and pins matching SDK and adapter versions.

### Accounts and privacy

The pilot supports injected EIP-6963 and legacy browser wallets with externally owned accounts and `personal_sign`. A server-generated, five-minute, single-use message identifies the origin, action, role and chain. The local API verifies the signature and issues a 24-hour HTTP-only, same-site cookie. Sign out before sharing a browser. Signing in to another role replaces that session. Each role requires registration. One address can register for both roles but cannot book its own workshop. Account access survives a reload; reconnect the matching wallet to create a private request.

Return Pair can associate wallet addresses and roles in `.data/accounts.sqlite` with bookings and public SDK requests in `.data/links.sqlite`. The other party does not receive your sign-in address on the ticket. Any signed-in customer with an unused link can claim it once. Anonymous links from older builds are not assigned to new accounts. Browser storage holds encrypted request data and the wrapping key. A wallet login restores booking history only. Clearing site data loses private request access. External backup, protection against malicious same-origin code, public hosting and live settlement are pending. Use test accounts only.

`pnpm run test:network` checks two public testnet RPCs. Append `<public-address>` to check a deployer balance. See [BNB-TESTNET.md](BNB-TESTNET.md) for the separate local settlement rehearsal.

## Separate walkthrough

The landing page has an interactive story. Go to `/demo` to try the simulated workshop with the separate demo database.

Select **Walkthrough** for an interactive example that leaves all bookings unchanged. The main controls use the local demo database. On a fresh start:

1. As Bob, choose **Pay 0.005 tBNB** for the workshop. **Request details** shows the two request IDs associated with this ticket.
2. Choose **Switch to merchant**. Check Bob's ticket and choose **Cancel & refund**, then **Approve refund**. Other bookings can be opened individually using **View**.
3. Optional recovery test: select **Simulate lost confirmation** before approval, reload, then choose **Check status** to recover the same attempt.
4. Choose **Return to Bob** and **Sync refund**. The same booking should show **Refund received**. Use **New booking** to try again.

## Verification

- `pnpm test` runs Node tests against temporary SQLite stores and offline SDK fixtures.
- `pnpm run test:browser` uses Microsoft Edge at desktop and mobile viewport sizes against a production Next.js server on port 5197 with a separate in-memory store. Set `RETURN_PAIR_VITE=1` to run the same suite against the Vite rollback server instead.
- `pnpm run build` type-checks and builds the Next.js application. `pnpm run build:vite` builds the Vite rollback bundle.

## Scope and limits

The `/demo` React UI and `/api/demo` use fake identities, random request IDs, a fixed price, a simulated fee reserve and a seven-day window. Both roles share the same unauthenticated local database (`.data/demo.sqlite`). Keep this server on loopback and use only demo data. A conditional SQLite write records one simulated refund per booking. Lost confirmation always models a successful local send; checking it reads the local result. Buyer sync simulates discovery. These operations provide no proof of settlement or confidentiality.

`server/requests.ts` separately uses the Privacy Pools v2 SDK 1.1.0 parser for offline validation of two shareable request payloads. Tests use synthetic values. The booking app generates SDK requests locally. It does not yet relay transfers or discover notes. Verify access to compatible BNB testnet infrastructure and sponsor eligibility before relying on a live demo. Do not use real funds.

## Engineering status

The [implementation status](docs/IMPLEMENTATION_STATUS.md) distinguishes the local app, simulation, and unconnected refund-reservation foundation. Review the [execution plan](docs/EXECUTION_PLAN.md), [architecture](docs/ARCHITECTURE.md), [protocol feasibility gate](docs/PROTOCOL_FEASIBILITY.md), [security boundaries](docs/SECURITY.md), [test strategy](docs/TEST_STRATEGY.md), [deployment boundary](docs/DEPLOYMENT.md), [environment variables](docs/ENVIRONMENT_VARIABLES.md), [database plan](docs/DATABASE.md), and [operations runbook](docs/OPERATIONS.md) before extending or hosting the pilot.

## Visual references

The main page at `/` uses the supplied video clips and illustration, with local posters for reduced motion. The VBASE Living Page clock, scroll progress and tilt are in `src/vbase/`. MotionSites informed the staging. The workshop ticket keeps the booking reference and amount fixed while the transfer direction changes. Motion can be paused using the video control.

`/halo` is a separate USD Halo design preview. Its copy, brands and partner names are illustrative. Wallet and sign-up buttons explain that no live service is connected. Both pages use React, Tailwind CSS and Lucide. For TT Norms Pro supply licensed `tt-norms-pro-regular.woff2` and `tt-norms-pro-semibold.woff2` files in `public/fonts/`. The bundled DM Sans is the fallback.
