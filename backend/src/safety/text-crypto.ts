/**
 * Encryption of the users' text in `safety.texts` (plan §4.2, owner decision D4): AES-256-GCM in
 * the backend, so BigQuery only ever holds ciphertext.
 *
 * Key: config var SAFETY_TEXT_KEY = "<version>:<base64 of 32 random bytes>", e.g. "v1:3q2+7w…".
 * To rotate, put the new key first and keep the old ones after it, comma-separated:
 *   SAFETY_TEXT_KEY="v2:<new>,v1:<old>"
 * New rows use the first key; old rows still decrypt with theirs (column `key_version`).
 *
 * Missing or invalid key: the text store is off (nothing is written), logged once. The app never
 * crashes over it. Losing the key makes every stored text unreadable: back it up with the other
 * secrets.
 *
 * Each value is bound to its row and column (request id + column name as GCM additional data), so a
 * ciphertext copied into another row or column fails to decrypt instead of showing the wrong text.
 * Stored form: base64(iv[12] | ciphertext | tag[16]). The pure functions are in text-crypto-core.ts;
 * the owner's guide (keys, rotation, decrypting for analytics or training) is
 * docs/privacy/TEXT-ENCRYPTION.md.
 */
import { env } from '../config/env';
import logger from '../utils/logger';
import { decryptWithKeys, encryptWithKeys, parseTextKeys, type TextKeys } from './text-crypto-core';

export { parseTextKeys, type TextKeys } from './text-crypto-core';

let cached: TextKeys | null | undefined;

function keys(): TextKeys | null {
  if (cached === undefined) {
    const { keys: k, problem } = parseTextKeys(env.SAFETY_TEXT_KEY);
    cached = k;
    if (problem) logger.warn(`Safety text store is off: ${problem}`); // the reason only, never the value
  }
  return cached;
}

export const textCrypto = {
  enabled(): boolean {
    return keys() !== null;
  },

  /** The version new rows are written with, or null when the store is off. */
  keyVersion(): string | null {
    return keys()?.current.version ?? null;
  },

  /** Encrypts one value for one row and column. Null in, null out. Throws when the store is off. */
  encrypt(plain: string | null, requestId: string, column: string): string | null {
    if (plain === null) return null;
    const k = keys();
    if (!k) throw new Error('Safety text store is off');
    return encryptWithKeys(k, plain, requestId, column);
  },

  /** Decrypts one value. Throws if the key version is unknown or the value was altered or moved. */
  decrypt(enc: string | null, version: string, requestId: string, column: string): string | null {
    if (enc === null) return null;
    return decryptWithKeys(keys(), enc, version, requestId, column);
  },

  /** Tests: read SAFETY_TEXT_KEY again. */
  _resetForTests(): void {
    cached = undefined;
  },
};
