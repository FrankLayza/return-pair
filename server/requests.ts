import { parsePaymentRequest } from "@0xbow/privacy-pools-v2-sdk";
import { PRICE, Conflict } from "./demo.ts";

// Offline preflight for shareable SDK payloads. This cannot verify ownership,
// deployment, cryptographic validity, or receipt of funds.
export function readPair(
  chargeJSON: string,
  returnJSON: string,
  token: string,
  now = Date.now(),
) {
  try {
    const charge = parsePaymentRequest(chargeJSON);
    const destination = parsePaymentRequest(returnJSON);
    if (
      !charge.expiresAt ||
      !destination.expiresAt ||
      BigInt(charge.expiresAt) <= BigInt(now) ||
      BigInt(destination.expiresAt) <= BigInt(now + 2 * 86400000)
    )
      throw new Error();
    for (const request of [charge, destination]) {
      if (
        request.tokenId.toLowerCase() !== token.toLowerCase() ||
        BigInt(request.amount) !== BigInt(PRICE) ||
        request.noteAddressHashes.length !== 1
      )
        throw new Error();
    }
    if (
      BigInt(charge.noteAddressHashes[0]) ===
        BigInt(destination.noteAddressHashes[0]) ||
      BigInt(charge.tag) === BigInt(destination.tag) ||
      BigInt(charge.paymentId) === BigInt(destination.paymentId) ||
      charge.paymentPubKey.toLowerCase() ===
        destination.paymentPubKey.toLowerCase()
    )
      throw new Error();
    return { charge, destination };
  } catch {
    // Avoid forwarding schema diagnostics containing request data.
    throw new Conflict(
      "Invalid request pair. Check the asset, price, deadlines and request slots.",
    );
  }
}
