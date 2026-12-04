/**
 * The pure part of the text encryption (see text-crypto.ts for the design and
 * docs/privacy/TEXT-ENCRYPTION.md for the owner's guide): key parsing, encrypt and decrypt with
 * keys passed in. No config, no logger, so the owner's local export tool
 * (backend/scripts/export-texts.ts) can use it without the backend's other config vars.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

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

function aad(requestId: string, column: string): Buffer {
  return Buffer.from(`yigly-safety-text\u0000${requestId}\u0000${column}`, 'utf8');
}

/** Encrypts one value for one row and column with the current key. Null in, null out. */
export function encryptWithKeys(keys: TextKeys, plain: string | null, requestId: string, column: string): string | null {
  if (plain === null) return null;
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', keys.current.key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad(requestId, column));
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, ct, cipher.getAuthTag()]).toString('base64');
}

/** Decrypts one value. Throws if the key version is unknown or the value was altered or moved. */
export function decryptWithKeys(
  keys: TextKeys | null,
  enc: string | null,
  version: string,
  requestId: string,
  column: string,
): string | null {
  if (enc === null) return null;
  const key = keys?.all.get(version);
  if (!key) throw new Error(`No key for version ${version}`);
  const buf = Buffer.from(enc, 'base64');
  if (buf.length < IV_BYTES + TAG_BYTES) throw new Error('Ciphertext too short');
  const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
  decipher.setAAD(aad(requestId, column));
  decipher.setAuthTag(buf.subarray(buf.length - TAG_BYTES));
  return Buffer.concat([decipher.update(buf.subarray(IV_BYTES, buf.length - TAG_BYTES)), decipher.final()]).toString('utf8');
}
