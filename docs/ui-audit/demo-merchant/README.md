# Merchant pages demo (Playwright, synthetic wallets)

Captured 1 January 2027 with Microsoft Edge (Playwright, 1440px, reduced motion)
against a production Next.js build on loopback with `RETURN_PAIR_TEST=1`
(in-memory stores). Wallets are randomly generated test accounts injected by
the capture script — the same technique as `e2e/links.spec.ts`. No real
funds, payments, or chain transactions are involved; workshop dates and
addresses are synthetic.

Sequence:

| File | Screen |
| --- | --- |
| `00-merchant-signed-out.png` | `/app/merchant` before sign-in |
| `01-merchant-create-form.png` | New-booking form filled, ticket preview reset after creation |
| `02-merchant-overview-and-list.png` | Merchant overview counts (Waiting for guest: 1, Total: 1), charts (last-7-days bars, status donut, created→return-saved funnel), search/status filters, link row |
| `03-merchant-booking-detail-open.png` | `/app/merchant/[id]` before the guest claims the seat |
| `04-guest-booking-paired.png` | Guest `/book/[id]` after saving the private return request |
| `05-merchant-booking-detail-paired.png` | Merchant detail after pairing: payment “Not started”, destination fingerprint, lifecycle events |
| `06-merchant-booking-detail-closed.png` | Merchant detail after closing the link |

Payments remain paused throughout: every payment field honestly reports that
nothing has been submitted.
