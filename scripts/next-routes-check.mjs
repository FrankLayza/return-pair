// Route existence check for the Next.js pages. Usage:
//   node scripts/next-routes-check.mjs http://127.0.0.1:5196
const base = (process.argv[2] ?? 'http://127.0.0.1:5196').replace(/\/$/, '');

const routes = ['/', '/app', '/app/merchant', '/app/bookings', '/book/invalid-id', '/demo', '/halo'];

let failed = false;
for (const route of routes) {
  const res = await fetch(`${base}${route}`, { redirect: 'manual' });
  const ok = res.status === 200;
  console.log(`${ok ? 'ok' : 'FAIL'} ${route} -> ${res.status}`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
console.log('NEXT ROUTES CHECK PASSED');
