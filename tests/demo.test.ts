import test from "node:test";
import assert from "node:assert/strict";
import { openDemo, PRICE } from "../server/demo.ts";

test("checkout pairs two distinct requests, and same-price bookings reconcile independently", () => {
  const db = openDemo(":memory:");
  try {
    const a = db.book("Alice");
    const b = db.book("Bob");
    assert.equal(
      new Set([a.charge, a.destination, b.charge, b.destination]).size,
      4,
    );
    assert.equal(PRICE, "5000000000000000");
    const payment = { request: b.charge, value: PRICE, asset: "tBNB" };
    assert.throws(() => db.pay(a.id, payment));
    assert.throws(() => db.pay(b.id, { ...payment, value: "1" }));
    assert.throws(() => db.pay(b.id, { ...payment, asset: "BNB" }));
    db.pay(b.id, payment);
    db.pay(b.id, payment);
    assert.equal(db.get(b.id).state, "paid");
    assert.equal(db.get(a.id).state, "open");
  } finally {
    db.close();
  }
});
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("a refund survives restart, repeated approval and lost confirmation without a second attempt", () => {
  const dir = mkdtempSync(join(tmpdir(), "return-pair-"));
  const file = join(dir, "test.sqlite");
  let db = openDemo(file);
  try {
    const b = db.book("Bob");
    assert.throws(() => db.refund(b.id, b.destination, true));
    db.pay(b.id, { request: b.charge, asset: "tBNB", value: PRICE });
    assert.throws(() => db.refund(b.id, "different", false));
    const pending = db.refund(b.id, b.destination, true);
    assert.equal(pending.state, "checking");
    assert.ok(pending.attempt);
    db.close();
    db = openDemo(file);
    assert.deepEqual(db.refund(b.id, b.destination, false), pending);
    assert.equal(db.sync(b.id).state, "checking");
    assert.equal(db.reconcile(b.id).state, "sent");
    assert.equal(db.sync(b.id).state, "received");
    assert.equal(
      db.refund(b.id, b.destination, false).attempt,
      pending.attempt,
    );
    assert.equal(db.get(b.id).state, "received");
  } finally {
    db.close();
    rmSync(dir, { recursive: true });
  }
});
test("a stale return request or insufficient relay fee reserve blocks the refund", () => {
  const db = openDemo(":memory:");
  try {
    const b = db.book("Bob");
    db.pay(b.id, { request: b.charge, asset: "tBNB", value: PRICE });
    assert.throws(
      () =>
        db.refund(b.id, b.destination, false, {
          now: b.created + 7 * 86400000,
        }),
      /expired/,
    );
    assert.throws(
      () => db.refund(b.id, b.destination, false, { reserve: 0n }),
      /fee/,
    );
    assert.equal(db.get(b.id).attempt, null);
    assert.equal(db.refund(b.id, b.destination, false).state, "sent");
  } finally {
    db.close();
  }
});
