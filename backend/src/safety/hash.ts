/**
 * Keyed hashes for the safety tables: `ip_hash` (group requests by address without reading the
 * address) and `text_hash` (find the same text sent by many accounts without keeping the text).
 *
 * HMAC-SHA256 with SAFETY_HASH_KEY, or, when that is unset, a key derived from JWT_SECRET with
 * HKDF (a separate purpose label, so the JWT key itself is never used for anything else). Without
 * the key nobody can test a guessed text or address against the stored hash.
 */
import { createHmac, hkdfSync } from 'crypto';
import { env } from '../config/env';

let key: Buffer | null = null;

function hashKey(): Buffer {
  if (!key) {
    key = env.SAFETY_HASH_KEY
      ? Buffer.from(env.SAFETY_HASH_KEY, 'utf8')
      : Buffer.from(hkdfSync('sha256', env.JWT_SECRET, 'yigly-safety', 'yigly-safety-hash-v1', 32));
  }
  return key;
}

/**
 * Hex HMAC of a value, tagged with its kind so an IP, a text and a device never share a hash space.
 * 'device': the referral claim's device id (already a one-way hash made on the phone).
 * 'email': a referral person key (normalised email), so caps survive deleting and re-creating an account.
 */
export function safetyHash(kind: 'ip' | 'text' | 'device' | 'email', value: string): string {
  return createHmac('sha256', hashKey()).update(`${kind}\u0000${value}`, 'utf8').digest('hex');
}

export function _resetSafetyHashKeyForTests(): void {
  key = null;
}
