# Return Pair

A local workshop checkout and refund demo. See [PRODUCT.md](PRODUCT.md) for the intended Privacy Pools v2 application.

## Run locally

Use Node 24 and npm in this directory. Run `npm ci` on a fresh checkout, then `npm run dev` and open http://127.0.0.1:5173. Choose **Open app** or go directly to http://127.0.0.1:5173/app. The landing page example runs independently of the booking database. The Vite dev and preview servers include the local API. Serving `dist` alone will omit the API.

Select **Walkthrough** for an interactive example that leaves all bookings unchanged. The main controls use the local demo database. On a fresh start:

1. As Bob, choose **Pay 0.005 tBNB** for the workshop. **Request details** shows the two request IDs associated with this ticket.
2. Choose **Switch to merchant**. Check Bob's ticket and choose **Cancel & refund**, then **Approve refund**. Other bookings can be opened individually using **View**.
3. Optional recovery test: select **Simulate lost confirmation** before approval, reload, then choose **Check status** to recover the same attempt.
4. Choose **Return to Bob** and **Sync refund**. The same booking should show **Refund received**. Use **New booking** to try again.

## Verification

- `npm test` runs Node tests against temporary SQLite stores and offline SDK fixtures.
- `npm run test:browser` uses Microsoft Edge at desktop and mobile viewport sizes with a separate in-memory store on port 5197.
- `npm run build` type-checks the whole project and builds the web client. `npm run preview` serves the build with the local API.

## Scope and limits

The React UI and the Vite API use fake identities, random request IDs, a fixed price, a simulated fee reserve and a seven-day window. Both roles share the same unauthenticated local database (`.data/demo.sqlite`). Keep this server on loopback and use only demo data. A conditional SQLite write records one simulated refund per booking. Lost confirmation always models a successful local send; checking it reads the local result. Buyer sync simulates discovery. These operations provide no proof of settlement or confidentiality.

`server/requests.ts` separately uses the Privacy Pools v2 SDK 1.1.0 parser for offline validation of two shareable request payloads. Tests use synthetic values. The UI does not yet generate SDK requests, store buyer recovery material, connect wallets, relay transfers or discover notes. Verify access to compatible BNB testnet infrastructure and sponsor eligibility before relying on a live demo. Do not use real funds.

## Visual references

The main page at `/` uses the supplied video clips and illustration, with local posters for reduced motion. The VBASE Living Page clock, scroll progress and tilt are in `src/vbase/`. MotionSites informed the staging. The workshop ticket keeps the booking reference and amount fixed while the transfer direction changes. Motion can be paused using the video control.

`/halo` is a separate USD Halo design preview. Its copy, brands and partner names are illustrative. Wallet and sign-up buttons explain that no live service is connected. Both pages use React, Tailwind CSS and Lucide. For TT Norms Pro supply licensed `tt-norms-pro-regular.woff2` and `tt-norms-pro-semibold.woff2` files in `public/fonts/`. The bundled DM Sans is the fallback.
