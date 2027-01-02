// Read-only prerequisite check for the local Privacy Pools rehearsal.
// Reports what is present/missing; installs nothing and starts nothing.
// Exit 0 only when every required component for `pnpm run test:rehearsal`
// is in place. See docs/LOCAL_DEVELOPMENT.md for reconstruction steps.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PINNED_REV = '61fac03acd1fc306164ddc234f7fac4147d04493';
const base = join(tmpdir(), 'opencode', 'return-pair-v2-pinned');
const upstream = join(base, 'upstream');
const contracts = join(upstream, 'packages', 'contracts');

let failed = 0;
function check(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed++;
}
function warn(label, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'WARN'}  ${label}${detail ? ` — ${detail}` : ''}`);
}
function versionOf(command, args = ['--version']) {
  try {
    return execFileSync(command, args, { timeout: 15000, encoding: 'utf8' }).trim().split('\n')[0];
  } catch {
    return null;
  }
}

check('Node >= 24', Number(process.versions.node.split('.')[0]) >= 24, process.version);

const anvilExe = join(base, 'tools', 'node_modules', '@foundry-rs', 'anvil-win32-amd64', 'bin', 'anvil.exe');
const anvilVersion = existsSync(anvilExe) ? versionOf(anvilExe) : versionOf('anvil');
check('Anvil (rehearsal path or PATH)', !!anvilVersion, anvilVersion ?? `expected at ${anvilExe}`);

const forgeExe = join(base, 'foundry', 'forge.exe');
const forgeVersion = existsSync(forgeExe) ? versionOf(forgeExe) : versionOf('forge');
check('Forge (contract build)', !!forgeVersion, forgeVersion ?? `expected at ${forgeExe}`);

let rev = null;
try {
  rev = execFileSync('git', ['-C', upstream, 'rev-parse', 'HEAD'], { timeout: 15000, encoding: 'utf8' }).trim();
} catch { /* handled below */ }
check('Pinned upstream checkout', rev === PINNED_REV, rev ? `HEAD ${rev.slice(0, 12)}` : `missing at ${upstream}`);

const leanImt = join(contracts, 'lib', 'lean-imt');
check('lean-imt sources restored', existsSync(join(leanImt, 'LeanIMT.sol')) && existsSync(join(leanImt, 'Constants.sol')));

// Paths mirror experiments/local-pool.mjs artifact(): out/<sourceFile>/<Contract>.json
const requiredArtifacts = [
  'PoseidonT3.sol/PoseidonT3.json', 'PoseidonT4.sol/PoseidonT4.json', 'LeanIMT.sol/LeanIMT.json',
  'AccessRouter.sol/AccessRouter.json', 'ERC1967Proxy.sol/ERC1967Proxy.json', 'ASPRegistry.sol/ASPRegistry.json',
  'Keystore.sol/Keystore.json', 'PoolVault.sol/PoolVault.json', 'Entrypoint.sol/Entrypoint.json',
  'ERC5564Announcer.sol/ERC5564Announcer.json', 'PrivacyPoolRelay.sol/PrivacyPoolRelay.json',
  'groth16_verifier.sol/Groth16Verifier.json', 'ragequit/groth16_verifier.sol/Groth16Verifier.json',
  'transact_1x2/groth16_verifier.sol/Groth16Verifier.json', 'transact_2x3/groth16_verifier.sol/Groth16Verifier.json',
];
const missingArtifacts = requiredArtifacts.filter((name) => !existsSync(join(contracts, 'out', name)));
check(
  'Compiled contract artifacts (contracts/out)',
  missingArtifacts.length === 0,
  missingArtifacts.length ? `missing ${missingArtifacts.length}/${requiredArtifacts.length}: ${missingArtifacts.slice(0, 4).join(', ')}… (run forge build)` : `${requiredArtifacts.length} artifacts`,
);

check('Mock ASP built (dist/evm.js)', existsSync(join(upstream, 'packages', 'mock-asp', 'dist', 'evm.js')));
check('Core SDK built (packages/core-sdk/dist)', existsSync(join(upstream, 'packages', 'core-sdk', 'dist')));

const relayerRoot = join(upstream, 'packages', 'relayer', 'relayer');
let tsNode = existsSync(join(relayerRoot, 'node_modules', 'ts-node', 'package.json'));
if (!tsNode) {
  try {
    tsNode = readdirSync(join(upstream, 'node_modules', '.pnpm')).some((entry) => entry.startsWith('ts-node@'));
  } catch { /* handled below */ }
}
check('Relayer dependencies installed (ts-node)', tsNode);

const circuitsDir = join(process.cwd(), '.data', 'circuits');
let circuitFiles = 0;
try { circuitFiles = readdirSync(circuitsDir).length; } catch { /* optional */ }
warn('Circuit artifacts cached (.data/circuits)', circuitFiles > 0, circuitFiles ? `${circuitFiles} files` : 'will download on first rehearsal run');

console.log(failed ? `\nBLOCKED: ${failed} required component(s) missing. See docs/LOCAL_DEVELOPMENT.md.` : '\nREADY: local rehearsal prerequisites complete.');
process.exit(failed ? 1 : 0);
