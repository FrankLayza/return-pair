// Local proof only. No RPC, wallet or transaction submission.
import { createHash, randomBytes } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";

const revision = "61fac03acd1fc306164ddc234f7fac4147d04493";
const artifacts = {
  "deposit_js/deposit.wasm": [
    "833e7b3c44a900a95496009a36284e11f57ba0385fab6b63f92075750817550a",
    2337270
  ],
  "groth16_pkey.zkey": [
    "e6fb5283c7b7511b0422a773d9f054925969e47e8ddf55a6b38b590c951a73a4",
    1234244
  ],
  "groth16_verifier.sol": [
    "72c2f3459849828af64553da247d538a600476ebd17bfba4ed6ea4f73bafbac0",
    8225
  ],
  "groth16_vkey.json": [
    "923f71ca381d6f8ee07c18807f738c4b2617494388efc4b1f914c3253f01da86",
    3741
  ]
};
export function checkArtifact(data, digest, size) {
  if (data.length !== size) throw new Error("Circuit length mismatch");
  if (createHash("sha256").update(data).digest("hex") !== digest) throw new Error("Circuit digest mismatch");
}
export async function load(name, dir, circuit = "deposit", spec = artifacts[name]) {
  const [digest, size] = spec;
  const file = join(dir, digest);
  try {
    const data = await readFile(file);
    checkArtifact(data, digest, size);
    return data;
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  const host = name.endsWith(".json") ? "raw.githubusercontent.com" : "media.githubusercontent.com/media";
  const url = `https://${host}/0xbow-io/privacy-pools-v2-monorepo/${revision}/packages/circuits/build/${circuit}/${name}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(100000) });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  checkArtifact(data, digest, size);
  await writeFile(file, data);
  return data;
}
async function prove() {
  const dir = fileURLToPath(new URL("../.data/circuits/", import.meta.url));
  await mkdir(dir, { recursive: true });
  const [wasm, zkey, vk] = await Promise.all(["deposit_js/deposit.wasm", "groth16_pkey.zkey", "groth16_vkey.json"].map(name => load(name, dir)));
  const {
    NATIVE_ASSET_ADDRESS, NoteComputationService, PoseidonHashService, CryptoService,
    bigintToHex, MerkleService, WitnessPreparationService, ProofService, Groth16Prover,
  } = await import("@0xbow/privacy-pools-v2-sdk");
  const cryptoService = new CryptoService();
  const hashService = await PoseidonHashService.create();
  const notes = new NoteComputationService({ cryptoService, hashService });
  const owner = `0x${randomBytes(20).toString("hex")}`;
  const input = {
    tokenId: NATIVE_ASSET_ADDRESS, value: bigintToHex(5000000000000000n),
    context: bigintToHex(97n), depositSecret: cryptoService.generateSecret(),
    noteAddressHash: notes.computeNoteAddressHash(owner, cryptoService.generateSecret()),
  };
  const witness = await new WitnessPreparationService({
    noteComputationService: notes, hashService, merkleService: new MerkleService({ hashService }),
  }).buildDepositWitness(input);
  const service = new ProofService({
    groth16Prover: new Groth16Prover(),
    circuitArtifacts: {
      getWasm: async () => new Uint8Array(wasm),
      getProvingKey: async () => new Uint8Array(zkey),
      getVerificationKey: async () => new Uint8Array(vk),
    },
  });
  const result = await service.proveDeposit(witness);
  if (!await service.verifyDeposit(result)) throw new Error("Local proof verification failed");
  const precommitment = notes.computePrecommitment(input.noteAddressHash, input.tokenId, input.value);
  const label = notes.computeLabel(precommitment, input.depositSecret);
  const commitment = notes.computeFullCommitment({ ...input, label });
  const expected = [commitment, input.tokenId, input.value, input.context];
  if (result.publicSignals.length !== expected.length ||
      expected.some((v, i) => BigInt(v) !== BigInt(result.publicSignals[i]))) {
    throw new Error("SDK commitment or public input mismatch");
  }
  console.log("SDK: verified Groth16 deposit, commitment, token, amount and synthetic context.");
  if (process.argv.includes("--solidity")) {
    const verifier = await load("groth16_verifier.sol", dir);
    await verifyInEvm(verifier, service.formatForChain(result));
  }
}

// Run a throwaway Foundry test VM without RPC, account files, or broadcasting.
async function verifyInEvm(verifier, { pA, pB, pC, pubSignals }) {
  const dir = await mkdtemp(join(tmpdir(), "return-pair-verify-"));
  const array = (values) => `[${values.map(v => `uint256(${BigInt(v)})`).join(",")}]`;
  try {
    await mkdir(join(dir, "test"));
    await writeFile(join(dir, "test", "Verifier.sol"), verifier);
    await writeFile(join(dir, "test", "Deposit.t.sol"), `// SPDX-License-Identifier: GPL-3.0
pragma solidity 0.8.32;
import {Groth16Verifier} from "./Verifier.sol";
contract DepositTest {
  function testDeposit() external {
    Groth16Verifier verifier = new Groth16Verifier();
    uint[2] memory a = ${array(pA)};
    uint[2][2] memory b = [${array(pB[0])},${array(pB[1])}];
    uint[2] memory c = ${array(pC)};
    uint[4] memory inputs = ${array(pubSignals)};
    require(verifier.verifyProof(a,b,c,inputs), "deposit failed");
  }
}`);
    const args = ["test", "--root", dir, "--offline", "--use", process.env.RETURN_PAIR_SOLC || "0.8.32"];
    const output = execFileSync(process.env.RETURN_PAIR_FORGE || "forge", args, {
      cwd: dir, encoding: "utf8", timeout: 90000, stdio: ["ignore", "pipe", "inherit"],
    });
    if (!output.includes("[PASS] testDeposit()")) throw new Error("Missing Solidity test result");
    console.log("Solidity: [PASS] testDeposit() in the local Foundry VM.");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  prove().then(() => process.exit(0), err => {
    console.error("Local deposit check failed:", err.message, err.cause?.code ?? "");
    process.exit(1);
  });
}
