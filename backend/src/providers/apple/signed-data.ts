/**
 * App Store signed data (JWS) verification — StoreKit 2 transactions, renewal info and App Store
 * Server Notifications V2 all arrive as a compact JWS signed by Apple.
 *
 * What makes a JWS trusted (the same checks as Apple's own `SignedDataVerifier` with online checks
 * off; docs/billing/APP-STORE-BILLING.md):
 *  1. header `alg` is ES256 and `x5c` holds exactly three certificates: leaf, intermediate, root;
 *  2. the root's SHA-256 fingerprint is one we pin (Apple Root CA - G3), and it signed itself;
 *  3. the root signed the intermediate, the intermediate signed the leaf, the intermediate is a CA;
 *  4. the leaf carries Apple's "App Store receipt signing" extension (1.2.840.113635.100.6.11.1) and
 *     the intermediate Apple's WWDR intermediate marker (1.2.840.113635.100.6.2.1);
 *  5. all three certificates were valid at the payload's `signedDate` (Apple's choice: a
 *     transaction stays verifiable after the leaf certificate expires);
 *  6. the leaf's P-256 key verifies the signature over `header.payload`.
 *
 * Nothing here calls the network: no OCSP, no App Store Server API. Pure function of its input and
 * the pinned fingerprints, so it is fully unit-testable with a test certificate chain.
 */
import { X509Certificate, verify as cryptoVerify } from 'crypto';

/**
 * SHA-256 of Apple Root CA - G3 (https://www.apple.com/certificateauthority/AppleRootCA-G3.cer),
 * colon-free upper-case hex. Override with the verifier's `rootFingerprints` option (planned config
 * var `APPLE_ROOT_CA_SHA256`). Check: `certutil -hashfile AppleRootCA-G3.cer SHA256` or
 * `openssl x509 -inform der -in AppleRootCA-G3.cer -noout -fingerprint -sha256`.
 */
export const APPLE_ROOT_CA_G3_SHA256 = '63343ABFB89A6A03EBB57E9B3F5FA7BE7C4F5C756F3017B3A8C488C3653E9179';

/** Leaf certificate: Apple "Mac App Store and iTunes Store Receipt Signing". */
export const OID_RECEIPT_SIGNING = '1.2.840.113635.100.6.11.1';
/** Intermediate certificate: Apple Worldwide Developer Relations intermediate marker. */
export const OID_WWDR_INTERMEDIATE = '1.2.840.113635.100.6.2.1';

/** Apple's JWS are a few KiB; anything far larger is not one. */
export const MAX_JWS_LENGTH = 64 * 1024;

export type SignedDataErrorCode =
  | 'MALFORMED'
  | 'UNSUPPORTED_ALG'
  | 'BAD_CHAIN'
  | 'UNTRUSTED_ROOT'
  | 'MISSING_APPLE_EXTENSION'
  | 'CERT_NOT_VALID_AT_SIGNED_DATE'
  | 'BAD_SIGNATURE';

export class SignedDataError extends Error {
  constructor(public readonly code: SignedDataErrorCode, message: string) {
    super(message);
    this.name = 'SignedDataError';
  }
}

export interface VerifyOptions {
  /** Accepted root fingerprints (SHA-256 hex, any case, colons allowed). Default: Apple Root CA - G3. */
  rootFingerprints?: readonly string[];
}

export function normalizeFingerprint(fp: string): string {
  return fp.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
}

function fail(code: SignedDataErrorCode, message: string): never {
  throw new SignedDataError(code, message);
}

function decodeSegmentJson(segment: string, what: string): Record<string, unknown> {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) fail('MALFORMED', `${what} is not base64url`);
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
  } catch {
    fail('MALFORMED', `${what} is not JSON`);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('MALFORMED', `${what} is not an object`);
  return value as Record<string, unknown>;
}

// ── Minimal DER reader: just enough to list a certificate's extension OIDs ──────────────────────

interface Tlv {
  tag: number;
  start: number; // first content byte
  end: number; // one past the last content byte
}

function readTlv(buf: Buffer, offset: number, limit: number): Tlv {
  if (offset + 2 > limit) throw new Error('DER truncated');
  const tag = buf[offset];
  let len = buf[offset + 1];
  let pos = offset + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n === 0 || n > 4 || pos + n > limit) throw new Error('DER length');
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + buf[pos + i];
    pos += n;
  }
  if (pos + len > limit) throw new Error('DER truncated');
  return { tag, start: pos, end: pos + len };
}

function children(buf: Buffer, parent: Tlv): Tlv[] {
  const out: Tlv[] = [];
  let pos = parent.start;
  while (pos < parent.end) {
    const t = readTlv(buf, pos, parent.end);
    out.push(t);
    pos = t.end;
  }
  return out;
}

function decodeOid(bytes: Buffer): string {
  if (bytes.length === 0) throw new Error('empty OID');
  const parts: number[] = [];
  const first = bytes[0];
  parts.push(first < 80 ? Math.floor(first / 40) : 2, first < 80 ? first % 40 : first - 80);
  let value = 0;
  for (let i = 1; i < bytes.length; i++) {
    value = value * 128 + (bytes[i] & 0x7f);
    if (!(bytes[i] & 0x80)) {
      parts.push(value);
      value = 0;
    }
  }
  return parts.join('.');
}

/** OIDs of a certificate's v3 extensions (empty when it has none). Throws on malformed DER. */
export function extensionOids(der: Buffer): string[] {
  const cert = readTlv(der, 0, der.length);
  if (cert.tag !== 0x30 || cert.end !== der.length) throw new Error('not exactly one certificate');
  const [tbs] = children(der, cert);
  if (!tbs || tbs.tag !== 0x30) throw new Error('no tbsCertificate');
  const ext = children(der, tbs).find((t) => t.tag === 0xa3); // [3] EXPLICIT Extensions
  if (!ext) return [];
  const [seq] = children(der, ext);
  if (!seq || seq.tag !== 0x30) throw new Error('bad extensions');
  return children(der, seq).map((e) => {
    const [oid] = children(der, e);
    if (!oid || oid.tag !== 0x06) throw new Error('bad extension');
    return decodeOid(der.subarray(oid.start, oid.end));
  });
}

// ── Verification ─────────────────────────────────────────────────────────────────────────────────

/**
 * Parses one x5c entry. The extension check below must read the very bytes Node verifies: Node's
 * `X509Certificate` falls back to scanning the input for a PEM block and ignores trailing bytes, so
 * a genuine Apple certificate's DER could carry a different certificate inside it (a PEM in an
 * extra field) that Node would verify while our DER reader saw Apple's extensions. So the input
 * must be exactly one DER certificate: Node's parsed `raw` must equal it byte for byte.
 */
function parseCert(b64: unknown, which: string): { cert: X509Certificate; der: Buffer } {
  if (typeof b64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) fail('MALFORMED', `x5c ${which} is not base64`);
  const input = Buffer.from(b64, 'base64');
  if (input.length === 0 || input[0] !== 0x30) fail('MALFORMED', `x5c ${which} is not DER`);
  let cert: X509Certificate;
  try {
    cert = new X509Certificate(input);
  } catch {
    fail('MALFORMED', `x5c ${which} is not a certificate`);
  }
  if (!cert.raw.equals(input)) fail('MALFORMED', `x5c ${which} is not a single DER certificate`);
  return { cert, der: cert.raw };
}

function hasOid(der: Buffer, oid: string): boolean {
  try {
    return extensionOids(der).includes(oid);
  } catch {
    return false;
  }
}

function validAt(cert: X509Certificate, at: number): boolean {
  const from = Date.parse(cert.validFrom);
  const to = Date.parse(cert.validTo);
  return Number.isFinite(from) && Number.isFinite(to) && from <= at && at <= to;
}

/**
 * Verifies an Apple-signed compact JWS and returns its payload. Throws `SignedDataError` when any
 * check fails; never returns an unverified payload. The payload must carry a numeric `signedDate`
 * (milliseconds), as every App Store payload does.
 */
export function verifyAppleSignedData(jws: unknown, options: VerifyOptions = {}): Record<string, unknown> {
  if (typeof jws !== 'string' || jws.length === 0 || jws.length > MAX_JWS_LENGTH) fail('MALFORMED', 'not a JWS');
  const parts = jws.split('.');
  if (parts.length !== 3 || parts.some((p) => p.length === 0)) fail('MALFORMED', 'not a compact JWS');
  const [h, p, s] = parts;

  const header = decodeSegmentJson(h, 'header');
  if (header.alg !== 'ES256') fail('UNSUPPORTED_ALG', 'alg must be ES256');
  const x5c = header.x5c;
  if (!Array.isArray(x5c) || x5c.length !== 3) fail('BAD_CHAIN', 'x5c must hold three certificates');
  const payload = decodeSegmentJson(p, 'payload');

  const leaf = parseCert(x5c[0], 'leaf');
  const intermediate = parseCert(x5c[1], 'intermediate');
  const root = parseCert(x5c[2], 'root');

  const pinned = (options.rootFingerprints ?? [APPLE_ROOT_CA_G3_SHA256]).map(normalizeFingerprint);
  if (pinned.length === 0 || !pinned.includes(normalizeFingerprint(root.cert.fingerprint256))) {
    fail('UNTRUSTED_ROOT', 'root certificate is not pinned');
  }

  try {
    if (!root.cert.verify(root.cert.publicKey)) fail('BAD_CHAIN', 'root is not self-signed');
    if (!intermediate.cert.checkIssued(root.cert) || !intermediate.cert.verify(root.cert.publicKey)) {
      fail('BAD_CHAIN', 'intermediate not signed by root');
    }
    if (!intermediate.cert.ca) fail('BAD_CHAIN', 'intermediate is not a CA');
    if (!leaf.cert.checkIssued(intermediate.cert) || !leaf.cert.verify(intermediate.cert.publicKey)) {
      fail('BAD_CHAIN', 'leaf not signed by intermediate');
    }
  } catch (e) {
    if (e instanceof SignedDataError) throw e;
    fail('BAD_CHAIN', 'certificate chain does not verify');
  }

  if (!hasOid(leaf.der, OID_RECEIPT_SIGNING)) fail('MISSING_APPLE_EXTENSION', 'leaf lacks the receipt-signing extension');
  if (!hasOid(intermediate.der, OID_WWDR_INTERMEDIATE)) fail('MISSING_APPLE_EXTENSION', 'intermediate lacks the WWDR extension');

  const key = leaf.cert.publicKey;
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    fail('BAD_CHAIN', 'leaf key is not P-256');
  }
  if (!/^[A-Za-z0-9_-]+$/.test(s)) fail('MALFORMED', 'signature is not base64url');
  const signature = Buffer.from(s, 'base64url');
  if (signature.length !== 64) fail('BAD_SIGNATURE', 'ES256 signature must be 64 bytes');
  const ok = cryptoVerify('sha256', Buffer.from(`${h}.${p}`, 'ascii'), { key, dsaEncoding: 'ieee-p1363' }, signature);
  if (!ok) fail('BAD_SIGNATURE', 'signature does not verify');

  const signedDate = payload.signedDate;
  if (typeof signedDate !== 'number' || !Number.isFinite(signedDate)) fail('MALFORMED', 'payload has no signedDate');
  for (const [name, c] of [['leaf', leaf], ['intermediate', intermediate], ['root', root]] as const) {
    if (!validAt(c.cert, signedDate)) fail('CERT_NOT_VALID_AT_SIGNED_DATE', `${name} certificate not valid at signedDate`);
  }
  return payload;
}
