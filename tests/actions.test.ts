import test from "node:test";
import assert from "node:assert/strict";
import { action } from "../server/actions.ts";
import { openDemo } from "../server/demo.ts";

test("scenario starts with Bob checking out and Alice paid; new checkout does not replace older orders", () => {
  const store = openDemo(":memory:");
  try {
    const list = action(store, { type: "list" });
    assert.deepEqual(
      list.map((b) => [b.buyer, b.state]),
      [
        ["Bob", "open"],
        ["Alice", "paid"],
      ],
    );
    assert.throws(() => action(store, { type: "send", id: list[0].id }));
    assert.throws(() =>
      action(store, { type: "pay", id: list[0].id, request: "unknown" }),
    );
    const more = action(store, { type: "new", buyer: "Bob" });
    assert.equal(more.length, 3);
    assert.equal(more[1].id, list[0].id);
  } finally {
    store.close();
  }
});
