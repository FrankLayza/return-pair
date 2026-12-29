import test from "node:test";
import assert from "node:assert/strict";
import { checkArtifact } from "../experiments/deposit-proof.mjs";
import { createHash } from "node:crypto";

test("deposit artifacts must match both pinned length and SHA-256", () => {
  const sample = Buffer.from("example public circuit");
  const digest = createHash("sha256").update(sample).digest("hex");
  assert.doesNotThrow(() => checkArtifact(sample, digest, sample.length));
  assert.throws(() => checkArtifact(sample, digest, sample.length + 1), /length/);
  assert.throws(() => checkArtifact(Buffer.alloc(sample.length), digest, sample.length), /digest/);
});
