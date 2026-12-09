import { generateKeyPairSync } from 'crypto';
import {
  APPLE_ROOT_CA_G3_SHA256,
  OID_RECEIPT_SIGNING,
  OID_WWDR_INTERMEDIATE,
  SignedDataError,
  extensionOids,
  normalizeFingerprint,
  verifyAppleSignedData,
} from '../../src/providers/apple/signed-data';
import { makeCert, makeChain, signJws, type TestChain } from '../helpers/apple-test-chain';

const SIGNED = Date.parse('2026-12-01T00:00:00Z');

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    if (e instanceof SignedDataError) return e.code;
    throw e;
  }
  return 'OK';
}

describe('verifyAppleSignedData', () => {
  let chain: TestChain;
  let opts: { rootFingerprints: string[] };
  beforeAll(() => {
    chain = makeChain();
    opts = { rootFingerprints: [chain.rootFingerprint] };
  });

  it('accepts a JWS signed by a pinned chain and returns its payload', () => {
    const jws = signJws({ productId: 'p', signedDate: SIGNED }, chain);
    expect(verifyAppleSignedData(jws, opts)).toEqual({ productId: 'p', signedDate: SIGNED });
  });

  it('accepts fingerprints with colons and lower case', () => {
    const fp = chain.rootFingerprint.toLowerCase().match(/../g)!.join(':');
    const jws = signJws({ signedDate: SIGNED }, chain);
    expect(code(() => verifyAppleSignedData(jws, { rootFingerprints: [fp] }))).toBe('OK');
  });

  it('by default trusts only Apple Root CA - G3, so a self-made root is refused', () => {
    const jws = signJws({ signedDate: SIGNED }, chain);
    expect(code(() => verifyAppleSignedData(jws))).toBe('UNTRUSTED_ROOT');
    expect(code(() => verifyAppleSignedData(jws, { rootFingerprints: [] }))).toBe('UNTRUSTED_ROOT');
  });

  it('pins a well-formed SHA-256 for Apple Root CA - G3', () => {
    expect(APPLE_ROOT_CA_G3_SHA256).toMatch(/^[0-9A-F]{64}$/);
    expect(normalizeFingerprint('63:34:3a')).toBe('63343A');
  });

  it('refuses a payload changed after signing', () => {
    const jws = signJws({ productId: 'monthly', signedDate: SIGNED }, chain);
    const [h, , s] = jws.split('.');
    const forged = Buffer.from(JSON.stringify({ productId: 'yearly', signedDate: SIGNED })).toString('base64url');
    expect(code(() => verifyAppleSignedData(`${h}.${forged}.${s}`, opts))).toBe('BAD_SIGNATURE');
  });

  it('refuses a signature made with a key other than the leaf', () => {
    const other = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey;
    const jws = signJws({ signedDate: SIGNED }, chain, { signWith: other });
    expect(code(() => verifyAppleSignedData(jws, opts))).toBe('BAD_SIGNATURE');
  });

  it('refuses algorithms other than ES256 (none, HS256, RS256)', () => {
    for (const alg of ['none', 'HS256', 'RS256', 'ES384']) {
      const jws = signJws({ signedDate: SIGNED }, chain, { alg });
      expect(code(() => verifyAppleSignedData(jws, opts))).toBe('UNSUPPORTED_ALG');
    }
  });

  it('needs exactly three certificates', () => {
    const two = signJws({ signedDate: SIGNED }, chain, { x5c: [chain.leaf.der, chain.intermediate.der] });
    const four = signJws({ signedDate: SIGNED }, chain, {
      x5c: [chain.leaf.der, chain.intermediate.der, chain.root.der, chain.root.der],
    });
    expect(code(() => verifyAppleSignedData(two, opts))).toBe('BAD_CHAIN');
    expect(code(() => verifyAppleSignedData(four, opts))).toBe('BAD_CHAIN');
  });

  it('refuses a leaf that the intermediate in the chain did not sign', () => {
    const otherChain = makeChain();
    // Pinned root and intermediate, but a leaf from another chain (with all the right extensions).
    const jws = signJws({ signedDate: SIGNED }, { ...chain, leaf: otherChain.leaf });
    expect(code(() => verifyAppleSignedData(jws, opts))).toBe('BAD_CHAIN');
  });

  it('refuses an intermediate the pinned root did not sign', () => {
    const rogueRoot = makeCert({ subject: 'Test Root CA - G3', ca: true });
    const rogueInt = makeCert({ subject: 'Test WWDR Intermediate', issuer: rogueRoot, ca: true, extraOids: [OID_WWDR_INTERMEDIATE] });
    const leaf = makeCert({ subject: 'Test Receipt Signing', issuer: rogueInt, extraOids: [OID_RECEIPT_SIGNING] });
    const jws = signJws({ signedDate: SIGNED }, { root: chain.root, intermediate: rogueInt, leaf });
    expect(code(() => verifyAppleSignedData(jws, opts))).toBe('BAD_CHAIN');
  });

  it('refuses an intermediate that is not a CA', () => {
    const c = makeChain({ intermediate: { ca: false } });
    const jws = signJws({ signedDate: SIGNED }, c);
    expect(code(() => verifyAppleSignedData(jws, { rootFingerprints: [c.rootFingerprint] }))).toBe('BAD_CHAIN');
  });

  it("refuses a leaf without Apple's receipt-signing extension", () => {
    const c = makeChain({ leaf: { extraOids: [] } });
    const jws = signJws({ signedDate: SIGNED }, c);
    expect(code(() => verifyAppleSignedData(jws, { rootFingerprints: [c.rootFingerprint] }))).toBe('MISSING_APPLE_EXTENSION');
  });

  it("refuses an intermediate without Apple's WWDR extension", () => {
    const c = makeChain({ intermediate: { extraOids: [] } });
    const jws = signJws({ signedDate: SIGNED }, c);
    expect(code(() => verifyAppleSignedData(jws, { rootFingerprints: [c.rootFingerprint] }))).toBe('MISSING_APPLE_EXTENSION');
  });

  it('refuses a leaf key that is not P-256', () => {
    const c = makeChain({ leaf: { curve: 'secp384r1' } });
    const jws = signJws({ signedDate: SIGNED }, c);
    expect(code(() => verifyAppleSignedData(jws, { rootFingerprints: [c.rootFingerprint] }))).toBe('BAD_CHAIN');
  });

  it('checks certificate validity at signedDate (and needs a signedDate)', () => {
    const c = makeChain({ leaf: { notBefore: new Date('2025-01-01Z'), notAfter: new Date('2026-01-01Z') } });
    const o = { rootFingerprints: [c.rootFingerprint] };
    expect(code(() => verifyAppleSignedData(signJws({ signedDate: Date.parse('2025-06-01Z') }, c), o))).toBe('OK');
    expect(code(() => verifyAppleSignedData(signJws({ signedDate: SIGNED }, c), o))).toBe('CERT_NOT_VALID_AT_SIGNED_DATE');
    expect(code(() => verifyAppleSignedData(signJws({ signedDate: Date.parse('2024-06-01Z') }, c), o))).toBe('CERT_NOT_VALID_AT_SIGNED_DATE');
    expect(code(() => verifyAppleSignedData(signJws({ productId: 'p' }, c), o))).toBe('MALFORMED');
  });

  it('refuses things that are not a compact JWS', () => {
    for (const bad of [undefined, null, 42, '', 'a.b', 'a.b.c.d', '..', 'x'.repeat(70_000), '!!.@@.##']) {
      expect(code(() => verifyAppleSignedData(bad, opts))).toBe('MALFORMED');
    }
    const notJson = `${Buffer.from('nope').toString('base64url')}.e30.AA`;
    expect(code(() => verifyAppleSignedData(notJson, opts))).toBe('MALFORMED');
    const badCert = signJws({ signedDate: SIGNED }, chain, { x5c: [Buffer.from('junk'), chain.intermediate.der, chain.root.der] });
    expect(code(() => verifyAppleSignedData(badCert, opts))).toBe('MALFORMED');
  });
});

describe('extensionOids', () => {
  it('lists the v3 extension OIDs of a certificate', () => {
    const c = makeChain();
    expect(extensionOids(c.leaf.der)).toEqual([OID_RECEIPT_SIGNING]);
    expect(extensionOids(c.intermediate.der)).toEqual(['2.5.29.19', OID_WWDR_INTERMEDIATE]);
    expect(extensionOids(makeCert({ subject: 'bare' }).der)).toEqual([]);
  });

  it('throws on truncated DER', () => {
    const c = makeChain();
    expect(() => extensionOids(c.leaf.der.subarray(0, 40))).toThrow();
  });
});
