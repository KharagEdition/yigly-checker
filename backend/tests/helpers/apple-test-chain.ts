/**
 * A throw-away certificate chain shaped like Apple's App Store signing chain (root → WWDR-style
 * intermediate → receipt-signing leaf), built in memory with node:crypto and a tiny DER encoder.
 * Keys are generated per test run; nothing here is Apple's and nothing is written to disk.
 */
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'crypto';
import { OID_RECEIPT_SIGNING, OID_WWDR_INTERMEDIATE } from '../../src/providers/apple/signed-data';

function len(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const bytes: number[] = [];
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n = Math.floor(n / 256);
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag: number, ...content: Buffer[]): Buffer => {
  const body = Buffer.concat(content);
  return Buffer.concat([Buffer.from([tag]), len(body.length), body]);
};
const seq = (...c: Buffer[]) => tlv(0x30, ...c);
const set = (...c: Buffer[]) => tlv(0x31, ...c);
const int = (n: number) => {
  const bytes: number[] = [];
  do {
    bytes.unshift(n & 0xff);
    n = Math.floor(n / 256);
  } while (n > 0);
  if (bytes[0] & 0x80) bytes.unshift(0);
  return tlv(0x02, Buffer.from(bytes));
};
const oid = (s: string) => {
  const parts = s.split('.').map(Number);
  const out = [parts[0] * 40 + parts[1]];
  for (const p of parts.slice(2)) {
    const stack = [p & 0x7f];
    let v = Math.floor(p / 128);
    while (v > 0) {
      stack.unshift((v & 0x7f) | 0x80);
      v = Math.floor(v / 128);
    }
    out.push(...stack);
  }
  return tlv(0x06, Buffer.from(out));
};
const time = (d: Date) => {
  const iso = d.toISOString().replace(/[-:T]/g, '').slice(0, 14); // YYYYMMDDHHMMSS
  return d.getUTCFullYear() < 2050 ? tlv(0x17, Buffer.from(`${iso.slice(2)}Z`)) : tlv(0x18, Buffer.from(`${iso}Z`));
};
const name = (cn: string) => seq(set(seq(oid('2.5.4.3'), tlv(0x0c, Buffer.from(cn)))));
const ECDSA_SHA256 = seq(oid('1.2.840.10045.4.3.2'));

export interface TestCert {
  der: Buffer;
  key: KeyObject; // private key
  subject: string;
}

export interface CertSpec {
  subject: string;
  issuer?: TestCert; // undefined → self-signed
  ca?: boolean;
  extraOids?: string[];
  notBefore?: Date;
  notAfter?: Date;
  curve?: string;
  serial?: number;
}

let serialCounter = 1;

export function makeCert(spec: CertSpec): TestCert {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: spec.curve ?? 'prime256v1' });
  const exts: Buffer[] = [];
  if (spec.ca) exts.push(seq(oid('2.5.29.19'), tlv(0x01, Buffer.from([0xff])), tlv(0x04, seq(tlv(0x01, Buffer.from([0xff]))))));
  for (const o of spec.extraOids ?? []) exts.push(seq(oid(o), tlv(0x04, Buffer.from([0x05, 0x00]))));
  const tbs = seq(
    tlv(0xa0, int(2)),
    int(spec.serial ?? serialCounter++),
    ECDSA_SHA256,
    name(spec.issuer?.subject ?? spec.subject),
    seq(time(spec.notBefore ?? new Date('2020-01-01T00:00:00Z')), time(spec.notAfter ?? new Date('2040-01-01T00:00:00Z'))),
    name(spec.subject),
    publicKey.export({ type: 'spki', format: 'der' }),
    ...(exts.length ? [tlv(0xa3, seq(...exts))] : []),
  );
  const signature = sign('sha256', tbs, spec.issuer?.key ?? privateKey);
  const der = seq(tbs, ECDSA_SHA256, tlv(0x03, Buffer.concat([Buffer.from([0]), signature])));
  return { der, key: privateKey, subject: spec.subject };
}

export interface TestChain {
  root: TestCert;
  intermediate: TestCert;
  leaf: TestCert;
  /** SHA-256 of the root, for `rootFingerprints`. */
  rootFingerprint: string;
}

export function makeChain(overrides: { intermediate?: Partial<CertSpec>; leaf?: Partial<CertSpec> } = {}): TestChain {
  const root = makeCert({ subject: 'Test Root CA - G3', ca: true });
  const intermediate = makeCert({
    subject: 'Test WWDR Intermediate',
    issuer: root,
    ca: true,
    extraOids: [OID_WWDR_INTERMEDIATE],
    ...overrides.intermediate,
  });
  const leaf = makeCert({
    subject: 'Test Receipt Signing',
    issuer: intermediate,
    extraOids: [OID_RECEIPT_SIGNING],
    ...overrides.leaf,
  });
  return { root, intermediate, leaf, rootFingerprint: createHash('sha256').update(root.der).digest('hex') };
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

/** Signs `payload` like the App Store does: ES256, x5c = [leaf, intermediate, root]. */
export function signJws(
  payload: Record<string, unknown>,
  chain: Pick<TestChain, 'root' | 'intermediate' | 'leaf'>,
  opts: { alg?: string; signWith?: KeyObject; x5c?: Buffer[] } = {},
): string {
  const header = {
    alg: opts.alg ?? 'ES256',
    x5c: (opts.x5c ?? [chain.leaf.der, chain.intermediate.der, chain.root.der]).map((d) => d.toString('base64')),
  };
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const sig = sign('sha256', Buffer.from(input), { key: opts.signWith ?? chain.leaf.key, dsaEncoding: 'ieee-p1363' });
  return `${input}.${b64url(sig)}`;
}
