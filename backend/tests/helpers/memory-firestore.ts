/**
 * A small in-memory Firestore for tests: documents by path, `runTransaction` with optimistic
 * concurrency like the real one (a transaction whose reads changed before it commits runs again),
 * `get`, `getAll`, `set`, `update` (top-level fields), `delete`. No network.
 *
 *   jest.mock('../../src/config/firebase', () => require('../helpers/memory-firestore').firebaseModule());
 *   import { memoryFirestore } from '../helpers/memory-firestore';
 */

type Data = Record<string, unknown>;

interface Doc {
  data: Data;
  rev: number;
}

class MemoryFirestore {
  readonly docs = new Map<string, Doc>();
  /** Paths written, in order (a test can check that nothing was written). */
  readonly writes: string[] = [];
  /** How many times transactions ran again after a conflict. */
  retries = 0;
  private rev = 0;

  clear(): void {
    this.docs.clear();
    this.writes.length = 0;
    this.retries = 0;
  }

  data(path: string): Data | undefined {
    return this.docs.get(path)?.data;
  }

  put(path: string, data: Data): void {
    this.docs.set(path, { data: structuredClone(data), rev: ++this.rev });
  }

  remove(path: string): void {
    this.docs.delete(path);
  }

  private snapshot(path: string) {
    const doc = this.docs.get(path);
    const data = doc ? structuredClone(doc.data) : undefined;
    return { exists: !!doc, id: path.split('/').pop(), data: () => data };
  }

  ref(path: string): MemoryRef {
    return new MemoryRef(this, path);
  }

  read(path: string) {
    return { snap: this.snapshot(path), rev: this.docs.get(path)?.rev ?? 0 };
  }

  write(path: string, data: Data | null): void {
    this.writes.push(path);
    if (data === null) this.docs.delete(path);
    else this.put(path, data);
  }

  async runTransaction<T>(fn: (tx: unknown) => Promise<T>, opts?: { readOnly?: boolean }): Promise<T> {
    for (let attempt = 0; attempt < 50; attempt++) {
      const reads = new Map<string, number>();
      const pending: Array<[string, Data | null]> = [];
      const read = (ref: MemoryRef) => {
        const { snap, rev } = this.read(ref.path);
        reads.set(ref.path, rev);
        return snap;
      };
      const tx = {
        get: async (ref: MemoryRef) => {
          await Promise.resolve(); // let other transactions run in between, like a network call
          return read(ref);
        },
        getAll: async (...refs: MemoryRef[]) => {
          await Promise.resolve();
          return refs.map(read);
        },
        set: (ref: MemoryRef, data: Data) => {
          if (opts?.readOnly) throw new Error('write in a read-only transaction');
          pending.push([ref.path, data]);
          return tx;
        },
        delete: (ref: MemoryRef) => {
          if (opts?.readOnly) throw new Error('write in a read-only transaction');
          pending.push([ref.path, null]);
          return tx;
        },
        /** Like Firestore's update: the document must exist; the given top-level fields are replaced. */
        update: (ref: MemoryRef, fields: Data) => {
          if (opts?.readOnly) throw new Error('write in a read-only transaction');
          const base = pending.filter(([p]) => p === ref.path).pop()?.[1] ?? this.data(ref.path);
          if (!base) throw new Error(`update: no document at ${ref.path}`);
          pending.push([ref.path, { ...structuredClone(base), ...structuredClone(fields) }]);
          return tx;
        },
      };
      const out = await fn(tx);
      await Promise.resolve();
      const stale = [...reads].some(([path, rev]) => (this.docs.get(path)?.rev ?? 0) !== rev);
      if (stale) {
        this.retries += 1;
        continue;
      }
      for (const [path, data] of pending) this.write(path, data);
      return out;
    }
    throw new Error('transaction: too much contention');
  }
}

class MemoryRef {
  constructor(
    private readonly db: MemoryFirestore,
    readonly path: string,
  ) {}

  get id(): string {
    return this.path.split('/').pop()!;
  }

  collection(name: string) {
    return { doc: (id: string) => this.db.ref(`${this.path}/${name}/${id}`) };
  }

  async get() {
    return this.db.read(this.path).snap;
  }

  async set(data: Data) {
    this.db.write(this.path, data);
  }

  async delete() {
    this.db.write(this.path, null);
  }

  async update(fields: Data) {
    const base = this.db.data(this.path);
    if (!base) throw new Error(`update: no document at ${this.path}`);
    this.db.write(this.path, { ...structuredClone(base), ...structuredClone(fields) });
  }
}

export const memoryFirestore = new MemoryFirestore();

/** The module that replaces src/config/firebase in a test. */
export function firebaseModule() {
  return {
    firebaseAuth: {},
    firebaseMessaging: {},
    firestoreDb: {
      collection: (c: string) => ({ doc: (id: string) => memoryFirestore.ref(`${c}/${id}`) }),
      runTransaction: (fn: (tx: unknown) => Promise<unknown>, opts?: { readOnly?: boolean }) => memoryFirestore.runTransaction(fn, opts),
      getAll: async (...refs: MemoryRef[]) => Promise.all(refs.map((r) => r.get())),
    },
  };
}
