// Offline experiment only. No RPC, wallet signature, real deposit, proof or relay.
import { randomBytes } from "node:crypto";
import {
  bigintToHex, CryptoService, decodeNoteData, EvmNoteDiscoveryService, EvmAddressFieldConverter, InMemoryStorageService,
  NATIVE_ASSET_ADDRESS, NoteComputationService, PaymentRequestService,
  PaymentRequestStorageAdapter, PoseidonHashService, serializePaymentRequest,
} from "@0xbow/privacy-pools-v2-sdk";
import { PRICE } from "../server/demo.ts";

const cryptoService = new CryptoService();
const hashService = await PoseidonHashService.create();
const noteComputationService = new NoteComputationService({ cryptoService, hashService });
const services = {
  cryptoService, hashService, noteComputationService,
  addressFieldConverter: new EvmAddressFieldConverter(),
};

// The SDK only needs a viewing key pair for request creation and scanning.
// Each fixture keeps its own ephemeral identity and in-memory request store.
export function participant() {
  const ownerAddress = `0x${randomBytes(20).toString("hex")}`;
  const identity = cryptoService.generateEphemeralKeyPair();
  const keystoreManager = { getViewingKeyPair: () => identity };
  const storage = new InMemoryStorageService();
  return {
    async connect({ restoreRequests = true } = {}) {
      const requests = new PaymentRequestService({
        ...services, ownerAddress, keystoreManager,
        storageAdapter: new PaymentRequestStorageAdapter(
          97, restoreRequests ? storage : new InMemoryStorageService(), ownerAddress,
        ),
      });
      const scanner = new EvmNoteDiscoveryService(services);
      await requests.loadFromStorage();
      return {
        // Synthetic event, including the commitment: this cannot prove settlement.
        localEvent(request, now = Date.now()) {
          if (!request.expiresAt || BigInt(request.expiresAt) <= BigInt(now)) {
            throw new Error("Request expired or missing its deadline");
          }
          const payload = {
            noteAddressHash: request.noteAddressHashes[0], value: request.amount,
            tokenId: request.tokenId, label: cryptoService.generateSecret(),
          };
          const { hint, data } = noteComputationService.generatePaymentRequestNoteData(
            payload, request.paymentPubKey, request.tag,
          );
          return {
            hint, ...decodeNoteData(data),
            commitment: noteComputationService.computeFullCommitment(payload),
            blockNumber: bigintToHex(1n), txHash: `0x${randomBytes(32).toString("hex")}`,
          };
        },
        async discover(event, expected) {
          // One slot, one credit. An event tag alone never proves payment.
          const open = await requests.getOpenRequests();
          const original = open.find((record) => record.paymentId === expected.paymentId);
          if (!original || original.tag !== expected.tag ||
              original.paymentPubKey !== expected.paymentPubKey ||
              original.noteAddressHashes[0] !== expected.noteAddressHashes[0] ||
              original.tokenId.toLowerCase() !== expected.tokenId.toLowerCase() ||
              BigInt(original.amount) !== BigInt(expected.amount)) return false;
          const [note] = scanner.scanPaymentRequests([event], [original]);
          if (!note || note.paymentId !== original.paymentId ||
              note.commitment !== event.commitment ||
              note.tokenId.toLowerCase() !== original.tokenId.toLowerCase() ||
              BigInt(note.value) !== BigInt(original.amount)) return false;
          await requests.markFulfilled(note.paymentId, {
            commitment: note.commitment, value: note.value,
            noteAddressHash: original.noteAddressHashes[0],
          });
          return true;
        },
        async request() {
          // Never serialize a local request record. Share the SDK's public fields only.
          const { paymentId, noteAddressHashes, amount, tokenId, tag, paymentPubKey, expiresAt } =
            await requests.generate({
              amount: bigintToHex(BigInt(PRICE)), tokenId: NATIVE_ASSET_ADDRESS, slots: 1,
            });
          return serializePaymentRequest({
            paymentId, noteAddressHashes, amount, tokenId, tag, paymentPubKey, expiresAt,
          });
        },
      };
    },
  };
}
