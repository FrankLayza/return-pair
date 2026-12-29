import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveRecovery, loadRecovery } from "../experiments/buyer-recovery.mjs";

const scope = { owner: "buyer", chainId: 97, vault: "fixture", order: "booking-1" };

test("buyer can reopen a sealed checkout, and an existing backup cannot be replaced", async t => {
  const dir = await mkdtemp(join(tmpdir(), "return-pair-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "buyer.bin");
  const code = randomBytes(32);
  const state = { request: "synthetic-request-for-testing", slots: [["test", "value"]] };
  await saveRecovery(file, code, scope, state);
  assert.equal((await readFile(file)).includes(state.request), false);
  await assert.rejects(saveRecovery(file, code, scope, {}), { code: "EEXIST" });
  assert.deepEqual(await loadRecovery(file, code, scope), state);
});

test("missing, damaged, misdirected and locked backups all leave recovery unresolved", async t => {
  const dir = await mkdtemp(join(tmpdir(), "return-pair-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "buyer.bin");
  const code = randomBytes(32);
  const unresolved = /^Error: Buyer recovery unavailable/;
  await assert.rejects(loadRecovery(file, code, scope), unresolved);
  await saveRecovery(file, code, scope, { request: "test" });
  await assert.rejects(loadRecovery(file, randomBytes(32), scope), unresolved);
  for (const change of [{ owner: "other" }, { chainId: 1 }, { vault: "other" }, { order: "booking-2" }]) {
    await assert.rejects(loadRecovery(file, code, { ...scope, ...change }), unresolved);
  }
  const bytes = await readFile(file);
  bytes[bytes.length - 1] ^= 1;
  await writeFile(file, bytes);
  await assert.rejects(loadRecovery(file, code, scope), unresolved);
  await writeFile(file, bytes.subarray(0, 20));
  await assert.rejects(loadRecovery(file, code, scope), unresolved);
});
