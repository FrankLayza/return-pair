import { load } from './deposit-proof.mjs';
import { DEFAULT_CIRCUIT_MANIFEST } from '@0xbow/privacy-pools-v2-sdk';

// Byte counts from the same pinned LFS revision as the contracts. The SDK
// manifest independently pins the SHA-256 digests for all three files.
const sizes = { transact_1x2: [3247355, 18776273, 4720], transact_2x3: [3354438, 32537474, 5116] };
export function circuitFiles(dir) {
  const file = async (name, path, slot, key) => {
    if (name === 'deposit') return new Uint8Array(await load(path, dir));
    if (!Object.hasOwn(sizes, name)) throw Error('Unsupported rehearsal circuit');
    const digest = DEFAULT_CIRCUIT_MANIFEST[name][key];
    return new Uint8Array(await load(path, dir, name, [digest, sizes[name][slot]]));
  };
  return {
    getWasm: name => file(name, `${name}_js/${name}.wasm`, 0, 'wasmSha256'),
    getProvingKey: name => file(name, 'groth16_pkey.zkey', 1, 'provingKeySha256'),
    getVerificationKey: name => file(name, 'groth16_vkey.json', 2, 'verificationKeySha256'),
  };
}
