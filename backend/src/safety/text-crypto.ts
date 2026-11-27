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
 * Stored form: base64(iv[12] | ciphertext | tag[16]).
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { env } from '../config/env';
import logger from '../utils/logger';

const VERSION = /^[A-Za-z0-9_-]{1,16}$/;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface TextKeys {
  current: { version: string; key: Buffer };
  all: Map<string, Buffer>;
}

/** Parses SAFETY_TEXT_KEY. Returns null (feature off) with the reason when it is missing or invalid. */
export function parseTextKeys(raw: string | undefined): { keys: TextKeys | null; problem: string | null } {
  if (!raw || !raw.trim()) return { keys: null, problem: 'SAFETY_TEXT_KEY is not set' };
  const all = new Map<string, Buffer>();
  let current: TextKeys['current'] | null = null;
  for (const part of raw.split(',').map((p) => p.trim()).filter(Boolean)) {
    const i = part.indexOf(':');
    const version = i > 0 ? part.slice(0, i) : '';
    const b64 = i > 0 ? part.slice(i + 1) : '';
    if (!VERSION.test(version)) return { keys: null, problem: 'SAFETY_TEXT_KEY: each key must be "<version>:<base64>"' };
    const key = Buffer.from(b64, 'base64');
    if (key.length !== 32 || key.toString('base64') !== b64.replace(/\s/g, '')) {
      return { keys: null, problem: `SAFETY_TEXT_KEY: key ${version} is not 32 bytes of base64` };
    }
    if (all.has(version)) return { keys: null, problem: `SAFETY_TEXT_KEY: version ${version} appears twice` };
    all.set(version, key);
    current ??= { version, key };
  }
  if (!current) return { keys: null, problem: 'SAFETY_TEXT_KEY is empty' };
  return { keys: { current, all }, problem: null };
}

let cached: TextKeys | null | undefined;

function keys(): TextKeys | null {
  if (cached === undefined) {
    const { keys: k, problem } = parseTextKeys(env.SAFETY_TEXT_KEY);
    cached = k;
    if (problem) logger.warn(`Safety text store is off: ${problem}`); // the reason only, never the value
  }
  return cached;
}

function aad(requestId: string, column: string): Buffer {
  return Buffer.from(`yigly-safety-text\u0000${requestId}\u0000${column}`, 'utf8');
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
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', k.current.key, iv);
    cipher.setAAD(aad(requestId, column));
    const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, ct, cipher.getAuthTag()]).toString('base64');
  },

  /** Decrypts one value. Throws if the key version is unknown or the value was altered or moved. */
  decrypt(enc: string | null, version: string, requestId: string, column: string): string | null {
    if (enc === null) return null;
    const key = keys()?.all.get(version);
    if (!key) throw new Error(`No key for version ${version}`);
    const buf = Buffer.from(enc, 'base64');
    if (buf.length < IV_BYTES + TAG_BYTES) throw new Error('Ciphertext too short');
    const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(0, IV_BYTES));
    decipher.setAAD(aad(requestId, column));
    decipher.setAuthTag(buf.subarray(buf.length - TAG_BYTES));
    return Buffer.concat([decipher.update(buf.subarray(IV_BYTES, buf.length - TAG_BYTES)), decipher.final()]).toString('utf8');
  },

  /** Tests: read SAFETY_TEXT_KEY again. */
  _resetForTests(): void {
    cached = undefined;
  },
};
