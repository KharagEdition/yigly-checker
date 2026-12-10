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

describe('x5c entries must be exactly one DER certificate (security review SEC-1)', () => {
  // Node's X509Certificate falls back to a PEM block found anywhere in the input and ignores
  // trailing bytes. A genuine Apple certificate wrapped with another certificate's PEM inside
  // must not let the extension check and the signature check read different certificates.
  const NL = String.fromCharCode(10);
  const pem = (der: Buffer) =>
    ['-----BEGIN CERTIFICATE-----', ...der.toString('base64').match(/.{1,64}/g)!, '-----END CERTIFICATE-----', ''].join(NL);
  function lenB(n: number): Buffer {
    if (n < 0x80) return Buffer.from([n]);
    const b: number[] = [];
    while (n > 0) {
      b.unshift(n & 0xff);
      n = Math.floor(n / 256);
    }
    return Buffer.from([0x80 | b.length, ...b]);
  }
  const tlv = (tag: number, body: Buffer) => Buffer.concat([Buffer.from([tag]), lenB(body.length), body]);
  function innerOf(der: Buffer): Buffer {
    let len = der[1];
    let pos = 2;
    if (len & 0x80) {
      const n = len & 0x7f;
      len = 0;
      for (let i = 0; i < n; i++) len = len * 256 + der[2 + i];
      pos = 2 + n;
    }
    return der.subarray(pos, pos + len);
  }
  const smuggle = (genuine: Buffer, attacker: Buffer) => tlv(0x30, Buffer.concat([innerOf(genuine), tlv(0x04, Buffer.from(NL + pem(attacker)))]));

  let chain: TestChain;
  let opts: { rootFingerprints: string[] };
  beforeAll(() => {
    chain = makeChain();
    opts = { rootFingerprints: [chain.rootFingerprint] };
  });

  it('refuses a genuine leaf that carries another certificate (one the attacker has the key of)', () => {
    // A certificate the attacker holds the key for, issued by the genuine intermediate, without Apple's leaf OID.
    const devLeaf = makeCert({ subject: 'Attacker dev cert', issuer: chain.intermediate });
    const jws = signJws({ signedDate: SIGNED }, chain, {
      x5c: [smuggle(chain.leaf.der, devLeaf.der), chain.intermediate.der, chain.root.der],
      signWith: devLeaf.key,
    });
    expect(code(() => verifyAppleSignedData(jws, opts))).toBe('MALFORMED');
  });

  it('refuses a smuggled intermediate and leaf (another CA under the pinned root)', () => {
    const otherCA = makeCert({ subject: 'Other Apple CA', issuer: chain.root, ca: true });
    const atkLeaf = makeCert({ subject: 'Attacker leaf', issuer: otherCA });
    const jws = signJws({ signedDate: SIGNED }, chain, {
      x5c: [smuggle(chain.leaf.der, atkLeaf.der), smuggle(chain.intermediate.der, otherCA.der), chain.root.der],
      signWith: atkLeaf.key,
    });
    expect(code(() => verifyAppleSignedData(jws, opts))).toBe('MALFORMED');
  });

  it('refuses trailing bytes after the DER and a PEM-text entry', () => {
    const junk = signJws({ signedDate: SIGNED }, chain, { x5c: [Buffer.concat([chain.leaf.der, Buffer.from([0, 1, 2])]), chain.intermediate.der, chain.root.der] });
    expect(code(() => verifyAppleSignedData(junk, opts))).toBe('MALFORMED');
    const pemText = signJws({ signedDate: SIGNED }, chain, { x5c: [Buffer.from(pem(chain.leaf.der)), chain.intermediate.der, chain.root.der] });
    expect(code(() => verifyAppleSignedData(pemText, opts))).toBe('MALFORMED');
  });

  it('extensionOids refuses input longer than one certificate', () => {
    expect(() => extensionOids(Buffer.concat([chain.leaf.der, Buffer.from([0])]))).toThrow();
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
