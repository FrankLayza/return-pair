// Only the SDK's public serialization leaves the browser. The local wrapping
// key cannot be exported. Losing site data still loses access to this device.
import { CryptoService, PoseidonHashService, NoteComputationService, EvmAddressFieldConverter,
  PaymentRequestService, PaymentRequestStorageAdapter, InMemoryStorageService,
  NATIVE_ASSET_ADDRESS, bigintToHex, serializePaymentRequest } from '@0xbow/privacy-pools-v2-sdk';

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function open() {
  const request = indexedDB.open('return-pair-requests', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('requests');
  return result(request);
}
async function unpack(db, id) {
  const entry = await result(db.transaction('requests').objectStore('requests').get(id));
  if (!entry) throw Error('Missing checkout');
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: entry.iv,
    additionalData: new TextEncoder().encode(id) }, entry.key, entry.data);
  return JSON.parse(new TextDecoder().decode(bytes));
}
async function service(ownerAddress, viewing, storage) {
  const cryptoService = new CryptoService();
  const hashService = await PoseidonHashService.create();
  const opts = { ownerAddress, cryptoService, hashService, addressFieldConverter: new EvmAddressFieldConverter(),
    noteComputationService: new NoteComputationService({ cryptoService, hashService }) };
  return new PaymentRequestService({ ...opts, keystoreManager: { getViewingKeyPair: () => viewing },
    storageAdapter: new PaymentRequestStorageAdapter(97, storage, ownerAddress) });
}
export async function issue(ownerAddress) {
  const cryptoService = new CryptoService();
  const viewing = cryptoService.generateEphemeralKeyPair();
  const storage = new InMemoryStorageService();
  let saved;
  const capturing = {
    get: k => storage.get(k),
    set: async (k, v) => { saved = [k, v]; await storage.set(k, v); },
  };
  const svc = await service(ownerAddress, viewing, capturing);
  const { paymentId, noteAddressHashes, amount, tokenId, tag, paymentPubKey, expiresAt } =
    await svc.generate({ amount: bigintToHex(5000000000000000n), tokenId: NATIVE_ASSET_ADDRESS, slots: 1 });
  const id = `97:${paymentId}`;
  const db = await open();
  try {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id) },
      key, new TextEncoder().encode(JSON.stringify({ saved, viewing })));
    const tx = db.transaction('requests', 'readwrite', { durability: 'strict' });
    await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.objectStore('requests').add({ key, iv, data }, id);
    });
    const restored = await unpack(db, id);
    const fresh = new InMemoryStorageService();
    await fresh.set(...restored.saved);
    const reader = await service(ownerAddress, restored.viewing, fresh);
    await reader.loadFromStorage();
    const [record] = await reader.getOpenRequests();
    if (record?.paymentId !== paymentId || record.noteAddressHashes[0] !== noteAddressHashes[0]) throw Error('Restore failed');
    return serializePaymentRequest({ paymentId, noteAddressHashes, amount, tokenId, tag, paymentPubKey, expiresAt });
  } finally { db.close(); }
}
// Resume check: reload every locally saved request through the SDK and report
// whether one matches the booking's public return request (paymentId, single
// slot and tag). Matching is fingerprint-based, not string-based, so harmless
// serialization differences cannot hide a valid local copy. This proves only
// that this browser still holds the request; it cannot restore lost site data.
export async function hasSaved(ownerAddress, publicRequestJson) {
  const expected = JSON.parse(publicRequestJson);
  const db = await open();
  try {
    for (const id of await dbIds(db)) {
      try {
        const restored = await unpack(db, id);
        const fresh = new InMemoryStorageService();
        await fresh.set(...restored.saved);
        const reader = await service(ownerAddress, restored.viewing, fresh);
        await reader.loadFromStorage();
        const records = await reader.getOpenRequests();
        const match = records.some(record =>
          String(record.paymentId) === String(expected.paymentId) &&
          record.noteAddressHashes?.length === 1 &&
          BigInt(record.noteAddressHashes[0]).toString() === BigInt(expected.noteAddressHashes[0]).toString() &&
          BigInt(record.tag).toString() === BigInt(expected.tag).toString());
        if (match) return true;
      } catch { /* unreadable entry: keep checking the rest */ }
    }
    return false;
  } finally { db.close(); }
}
async function dbIds(db) {
  const tx = db.transaction('requests').objectStore('requests').getAllKeys();
  return result(tx);
}
