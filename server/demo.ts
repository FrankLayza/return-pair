import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

export const PRICE = "5000000000000000";
export const WINDOW_MS = 7 * 86400000;
const DEMO_FEE = 10000000000000n;
export type Booking = {
  id: string;
  buyer: string;
  charge: string;
  destination: string;
  created: number;
  state: "open" | "paid" | "checking" | "sent" | "received";
  attempt: string | null;
};
export class Conflict extends Error {}

export function openDemo(path: string) {
  const db = new DatabaseSync(path, { timeout: 3000 });
  db.exec(`CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY, buyer TEXT NOT NULL, charge TEXT UNIQUE NOT NULL,
    destination TEXT UNIQUE NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL DEFAULT 'open', attempt TEXT UNIQUE
  )`);
  function get(id: string) {
    const row = db.prepare("SELECT * FROM bookings WHERE id=?").get(id);
    if (!row) throw new Conflict("Unknown booking. Refresh and try again.");
    return row as Booking;
  }
  return {
    get,
    list: () =>
      db
        .prepare("SELECT * FROM bookings ORDER BY rowid DESC")
        .all() as Booking[],
    refund(
      id: string,
      destination: string,
      loseResponse: boolean,
      { now = Date.now(), reserve = DEMO_FEE } = {},
    ) {
      const order = get(id);
      if (destination !== order.destination)
        throw new Conflict("The return request changed. Refund blocked.");
      if (order.state === "open")
        throw new Conflict("Payment has not been received.");
      if (order.attempt) return order;
      if (now >= order.created + WINDOW_MS)
        throw new Conflict("Return request expired. Manual review required.");
      if (reserve < DEMO_FEE)
        throw new Conflict("Insufficient relay fee reserve.");
      // One conditional SQLite write models a completed local transfer. The attempt
      // doubles as the local receipt. No network operation takes place here.
      db.prepare(
        `UPDATE bookings SET attempt=?, state=?
        WHERE id=? AND state='paid' AND attempt IS NULL AND destination=?`,
      ).run(randomUUID(), loseResponse ? "checking" : "sent", id, destination);
      return get(id);
    },
    reconcile(id: string) {
      db.prepare(
        "UPDATE bookings SET state='sent' WHERE id=? AND state='checking' AND attempt IS NOT NULL",
      ).run(id);
      return get(id);
    },
    sync(id: string) {
      db.prepare(
        "UPDATE bookings SET state='received' WHERE id=? AND state='sent'",
      ).run(id);
      return get(id);
    },
    close: () => db.close(),
    book(buyer: string) {
      if (!["Alice", "Bob"].includes(buyer))
        throw new Conflict("Choose a demo buyer.");
      const id = randomUUID();
      db.prepare(
        "INSERT INTO bookings(id,buyer,charge,destination,created) VALUES(?,?,?,?,?)",
      ).run(id, buyer, randomUUID(), randomUUID(), Date.now());
      return get(id);
    },
    pay(
      id: string,
      payment: { request: string; value: string; asset: string },
    ) {
      const order = get(id);
      if (
        order.state === "open" &&
        Date.now() + 2 * 86400000 >= order.created + WINDOW_MS
      )
        throw new Conflict(
          "Too little time left for a refund. Start a new booking.",
        );
      if (
        payment.request !== order.charge ||
        payment.value !== PRICE ||
        payment.asset !== "tBNB"
      )
        throw new Conflict("Payment does not match the booking.");
      db.prepare(
        "UPDATE bookings SET state='paid' WHERE id=? AND state='open'",
      ).run(id);
      return get(id);
    },
  };
}
