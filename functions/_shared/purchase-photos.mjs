// Purchase customer photos: each JPEG is re-encoded on the client, checked here and
// sealed with AES-GCM bound to the request token hash and its slot. Only ciphertext reaches SQL.
import { encodeImage, decodeImage, validateJpeg } from './intake-photos.mjs';
export const PURCHASE_SLOTS = Object.freeze(['identity', 'business', 'vehicle']);
const encoder = new TextEncoder();
async function photoKey(rawKey) {
  const secret = await crypto.subtle.importKey('raw', rawKey, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('snote:purchase-document:1'), info: encoder.encode('purchase-docs-v1') },
    secret, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
function params(tokenHash, slot, iv) {
  if (!PURCHASE_SLOTS.includes(slot) || !/^[a-f0-9]{64}$/.test(tokenHash || '')) throw Error('photo context');
  return { name: 'AES-GCM', iv, additionalData: encoder.encode(JSON.stringify(['purchase-docs-v1', tokenHash, slot])), tagLength: 128 };
}
export async function sealPurchasePhotos(photos, tokenHash, rawKey) {
  const key = await photoKey(rawKey), sealed = {};
  for (const [slot, value] of Object.entries(photos)) {
    const plain = decodeImage(value); validateJpeg(plain);
    const iv = crypto.getRandomValues(new Uint8Array(12)), cipher = new Uint8Array(await crypto.subtle.encrypt(params(tokenHash, slot, iv), key, plain));
    const packed = new Uint8Array(12 + cipher.length); packed.set(iv); packed.set(cipher, 12); sealed[slot] = encodeImage(packed);
  }
  return sealed;
}
export async function openPurchasePhoto(ciphertext, tokenHash, slot, rawKeys) {
  const bytes = decodeImage(ciphertext);
  for (const rawKey of rawKeys) {
    try {
      const jpeg = new Uint8Array(await crypto.subtle.decrypt(params(tokenHash, slot, bytes.slice(0, 12)), await photoKey(rawKey), bytes.slice(12)));
      validateJpeg(jpeg); return encodeImage(jpeg);
    } catch { /* next configured key */ }
  }
  throw Error('unavailable');
}
