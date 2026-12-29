import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openLinks } from '../server/links.ts';
import { participant } from '../experiments/local-pair.mjs';

test('one workshop link pairs once, remains private to its sessions and can be closed only by its organizer', async t => {
  const store = openLinks(':memory:');
  t.after(store.close);
  const charge = await (await participant().connect()).request();
  const request = await (await participant().connect()).request();
  const details = { title: 'Bookbinding', studio: 'Folio', start: Date.now() + 3600000, charge };
  const link = store.create('host', details);
  assert.equal(store.create('host', details).id, link.id);
  assert.deepEqual(store.list('other'), []);
  assert.equal(store.view('other', link.id).title, details.title);
  assert.throws(() => store.cancel('other', link.id));
  assert.throws(() => store.pair('buyer', link.id, charge));
  const paired = store.pair('buyer', link.id, request);
  assert.equal(paired.destination, request);
  assert.equal(store.pair('buyer', link.id, request).destination, request);
  assert.equal(store.list('host')[0].destination, request);
  assert.ok(!store.view('other', link.id).destination);
  assert.throws(() => store.pair('other', link.id, request));
  store.cancel('host', link.id);
  assert.equal(store.view('buyer', link.id).status, 'cancelled');
  assert.throws(() => store.pair('buyer', link.id, request));
});
