/**
 * A tiny MaxMind DB (.mmdb) writer for tests: IPv4 networks → plain JSON-like records, 24-bit
 * records, format 2.0 (https://maxmind.github.io/MaxMind-DB/). Enough to build a fixture in memory
 * so the real `maxmind` reader can be exercised without the DB-IP files.
 */
type Value = string | number | boolean | Value[] | { [k: string]: Value };

function ctrl(type: number, size: number): Buffer {
  const parts: number[] = [];
  let first: number;
  const ext = type > 7;
  const t = ext ? 0 : type;
  if (size < 29) first = (t << 5) | size;
  else if (size < 285) {
    first = (t << 5) | 29;
    parts.push(size - 29);
  } else {
    first = (t << 5) | 30;
    const s = size - 285;
    parts.push((s >> 8) & 0xff, s & 0xff);
  }
  return Buffer.from(ext ? [first, type - 7, ...parts] : [first, ...parts]);
}

function uintBytes(n: number | bigint): Buffer {
  let v = BigInt(n);
  const out: number[] = [];
  while (v > 0n) {
    out.unshift(Number(v & 0xffn));
    v >>= 8n;
  }
  return Buffer.from(out);
}

function encode(v: Value, uintType = 6): Buffer {
  if (typeof v === 'string') {
    const b = Buffer.from(v, 'utf8');
    return Buffer.concat([ctrl(2, b.length), b]);
  }
  if (typeof v === 'boolean') return ctrl(14, v ? 1 : 0);
  if (typeof v === 'number') {
    const b = uintBytes(v);
    return Buffer.concat([ctrl(uintType, b.length), b]);
  }
  if (Array.isArray(v)) return Buffer.concat([ctrl(11, v.length), ...v.map((x) => encode(x))]);
  const keys = Object.keys(v);
  return Buffer.concat([ctrl(7, keys.length), ...keys.flatMap((k) => [encode(k), encode(v[k])])]);
}

interface Node {
  children: [Node | number | null, Node | number | null]; // number = data offset
}

function ipBits(ip: string): number[] {
  const n = ip.split('.').reduce((acc, o) => acc * 256 + Number(o), 0);
  return Array.from({ length: 32 }, (_, i) => Math.floor(n / 2 ** (31 - i)) % 2);
}

/** networks: ["1.2.3.0/24", record] … (IPv4 only). */
export function buildMmdb(databaseType: string, networks: Array<[string, Record<string, Value>]>): Buffer {
  const data: Buffer[] = [];
  let dataLen = 0;
  const root: Node = { children: [null, null] };
  for (const [cidr, record] of networks) {
    const [ip, prefix] = cidr.split('/');
    const bits = ipBits(ip).slice(0, Number(prefix));
    const enc = encode(record);
    const offset = dataLen;
    data.push(enc);
    dataLen += enc.length;
    let node = root;
    bits.forEach((bit, i) => {
      if (i === bits.length - 1) {
        node.children[bit as 0 | 1] = offset;
        return;
      }
      let next = node.children[bit as 0 | 1];
      if (typeof next !== 'object' || next === null) {
        next = { children: [null, null] };
        node.children[bit as 0 | 1] = next;
      }
      node = next;
    });
  }
  // Number nodes breadth first.
  const nodes: Node[] = [];
  const queue: Node[] = [root];
  while (queue.length) {
    const n = queue.shift()!;
    nodes.push(n);
    for (const c of n.children) if (c && typeof c === 'object') queue.push(c);
  }
  const index = new Map(nodes.map((n, i) => [n, i]));
  const count = nodes.length;
  const tree = Buffer.alloc(count * 6);
  nodes.forEach((n, i) => {
    n.children.forEach((c, side) => {
      const v = c === null ? count : typeof c === 'number' ? count + 16 + c : index.get(c)!;
      tree.writeUIntBE(v, i * 6 + side * 3, 3);
    });
  });
  const meta = Buffer.concat([
    ctrl(7, 9),
    encode('node_count'), encode(count, 6),
    encode('record_size'), encode(24, 5),
    encode('ip_version'), encode(4, 5),
    encode('database_type'), encode(databaseType),
    encode('languages'), encode(['en']),
    encode('binary_format_major_version'), encode(2, 5),
    encode('binary_format_minor_version'), Buffer.from([0xa0]), // uint16 of size 0 = 0
    encode('build_epoch'), encode(1_700_000_000, 9),
    encode('description'), encode({ en: 'test fixture' }),
  ]);
  return Buffer.concat([tree, Buffer.alloc(16), ...data, Buffer.from('\xab\xcd\xefMaxMind.com', 'latin1'), meta]);
}
