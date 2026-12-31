// Integration check for the Next.js API adapters. Usage:
//   node scripts/next-api-check.mjs http://127.0.0.1:5196
// Exits non-zero on the first failed expectation.
const base = (process.argv[2] ?? 'http://127.0.0.1:5196').replace(/\/$/, '');
const host = new URL(base).host;

function fail(message) {
  console.error(`FAIL: ${message}`);
  process.exit(1);
}

async function post(path, body, extraHeaders = {}) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: base,
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, json };
}

// 1. Anonymous profile -> 200 null
const profile = await post('/api/links', { action: 'profile' });
if (profile.status !== 200 || profile.json !== null)
  fail(`profile expected 200 null, got ${profile.status} ${JSON.stringify(profile.json)}`);
console.log('ok profile 200 null');

// 2. Cross-origin -> 403 {}
const cross = await post('/api/links', { action: 'profile' }, { origin: 'http://127.0.0.1:6000' });
if (cross.status !== 403) fail(`cross-origin expected 403, got ${cross.status}`);
console.log('ok cross-origin 403');

// 3. Unknown action -> 409
const unknown = await post('/api/links', { action: 'nope' });
if (unknown.status !== 409 || unknown.json?.error !== 'Unknown booking action.')
  fail(`unknown action expected 409 Unknown booking action, got ${unknown.status} ${JSON.stringify(unknown.json)}`);
console.log('ok unknown action 409');

// 4. Merchant list without session -> 401
const list = await post('/api/links', { action: 'list' });
if (list.status !== 401) fail(`unauthenticated list expected 401, got ${list.status} ${JSON.stringify(list.json)}`);
console.log('ok unauthenticated list 401');

// 5. Demo namespace responds and stays separate
const demo = await post('/api/demo', { type: 'list' });
if (demo.status !== 200 || !Array.isArray(demo.json)) fail(`demo list expected 200 array, got ${demo.status}`);
console.log(`ok demo list 200 (${demo.json.length} simulated bookings)`);

console.log(`NEXT API CHECK PASSED for ${host}`);
