// Local document store with the subset of the Firestore Admin API this app
// uses: collection().get(), .where(field, "==", v), .limit(n), .doc(id).get()
// and .doc(id).set(data, { merge }). Data persists to .data/store.json, so the
// platform runs entirely on one machine with no cloud database dependency.
import "server-only";
import fs from "node:fs";
import path from "node:path";

type Doc = Record<string, unknown>;
type Db = Record<string, Record<string, Doc>>;

const FILE = path.join(process.cwd(), ".data", "store.json");

// Survive Next.js dev hot reloads: one in-memory copy per server process.
const g = globalThis as unknown as { __ksStore?: Db };

function load(): Db {
  if (!g.__ksStore) {
    try {
      g.__ksStore = JSON.parse(fs.readFileSync(FILE, "utf8")) as Db;
    } catch {
      g.__ksStore = {};
    }
  }
  return g.__ksStore;
}

function persist() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(g.__ksStore ?? {}));
  fs.renameSync(tmp, FILE);
}

const snapDoc = (name: string, id: string, data: Doc | undefined) => ({
  id,
  exists: data !== undefined,
  data: () => (data ? structuredClone(data) : undefined),
  ref: new LocalCollection(name).doc(id),
});

class LocalQuery {
  constructor(
    protected name: string,
    private filters: [string, unknown][] = [],
    private max = Infinity,
  ) {}

  where(field: string, op: string, value: unknown) {
    if (op !== "==") throw new Error(`local store supports only "==" (got ${op})`);
    return new LocalQuery(this.name, [...this.filters, [field, value]], this.max);
  }

  limit(n: number) {
    return new LocalQuery(this.name, this.filters, n);
  }

  async get() {
    const col = load()[this.name] ?? {};
    const docs = Object.entries(col)
      .filter(([, d]) => this.filters.every(([f, v]) => d[f] === v))
      .slice(0, this.max)
      .map(([id, d]) => snapDoc(this.name, id, d));
    return { docs, empty: docs.length === 0, size: docs.length };
  }
}

class LocalCollection extends LocalQuery {
  doc(id: string) {
    const name = this.name;
    return {
      id,
      async get() {
        return snapDoc(name, id, load()[name]?.[id]);
      },
      async set(data: Doc, opts?: { merge?: boolean }) {
        const db = load();
        const col = (db[name] ??= {});
        col[id] = opts?.merge ? { ...(col[id] ?? {}), ...structuredClone(data) } : structuredClone(data);
        persist();
      },
    };
  }
}

export const localDb = {
  collection: (name: string) => new LocalCollection(name),
};
