import { promises as fs } from "fs";
import path from "path";
import {
  INVENTORY_OBJECT_NAME,
  decideCommit,
  type DocSnapshot,
  type VersionedStore,
} from "./inventory-tx";

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "inventory.json");
const VERSION_FILE = path.join(DATA_DIR, "inventory.version");
const JOBBER_CACHE_KEY = "jobber-jobs-cache";
const JOBBER_CACHE_FILE = path.join(DATA_DIR, "jobber-jobs-cache.json");
const PUSH_SUBS_KEY = "push-subscriptions";
const PUSH_SUBS_FILE = path.join(DATA_DIR, "push-subscriptions.json");
const AUTH_KEY = "auth-data";
const AUTH_FILE = path.join(DATA_DIR, "auth.json");

type KvLike = {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string) => Promise<void>;
};

async function getInventoryKv(): Promise<KvLike | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const kv = (env as { INVENTORY_KV?: KvLike }).INVENTORY_KV;
    return kv ?? null;
  } catch {
    return null;
  }
}

type InventoryStub = {
  load(): Promise<DocSnapshot>;
  commit(expectedVersion: number, json: string): Promise<{ ok: boolean; version: number }>;
};

function isWorkerd(): boolean {
  return typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== "undefined";
}

async function cloudflareEnv(): Promise<{
  INVENTORY_KV?: KvLike;
  INVENTORY_STORE?: { getByName(name: string): InventoryStub };
} | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return env as {
      INVENTORY_KV?: KvLike;
      INVENTORY_STORE?: { getByName(name: string): InventoryStub };
    };
  } catch {
    return null;
  }
}

let fileChain: Promise<unknown> = Promise.resolve();

function withFileLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = fileChain.then(fn, fn);
  fileChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function readFileSnapshot(): Promise<DocSnapshot> {
  let json: string;
  try {
    json = await fs.readFile(DATA_FILE, "utf8");
  } catch {
    return { version: 0, json: null };
  }
  let version = 1;
  try {
    const raw = Number(await fs.readFile(VERSION_FILE, "utf8"));
    if (Number.isInteger(raw) && raw > 0) version = raw;
  } catch {
    // A file written before versioning still counts as version 1.
  }
  return { version, json };
}

const fileStore: VersionedStore = {
  load() {
    return withFileLock(() => readFileSnapshot());
  },
  commit(expectedVersion, json) {
    return withFileLock(async () => {
      const current = await readFileSnapshot();
      const decision = decideCommit(current, expectedVersion, json);
      if (!decision.ok) return decision;
      await fs.mkdir(DATA_DIR, { recursive: true });
      let pretty = json;
      try {
        pretty = JSON.stringify(JSON.parse(json), null, 2);
      } catch {
        pretty = json;
      }
      const tmp = `${DATA_FILE}.tmp`;
      await fs.writeFile(tmp, pretty, "utf8");
      await fs.rename(tmp, DATA_FILE);
      await fs.writeFile(VERSION_FILE, String(decision.version), "utf8");
      return { ok: true as const, version: decision.version };
    });
  },
};

/**
 * On the deployed Worker, the Durable Object is the only writer. Local
 * `next dev` keeps using data/inventory.json so a laptop setup does not
 * need Cloudflare.
 */
export async function getInventoryStore(): Promise<VersionedStore> {
  if (!isWorkerd()) return fileStore;
  const env = await cloudflareEnv();
  const namespace = env?.INVENTORY_STORE;
  if (!namespace) {
    throw new Error(
      "INVENTORY_STORE is not configured. Deploy tsi-inv with the InventoryStore durable object."
    );
  }
  const stub = namespace.getByName(INVENTORY_OBJECT_NAME);
  return {
    load: () => stub.load(),
    commit: (expectedVersion, json) => stub.commit(expectedVersion, json),
  };
}

export async function loadJobberJobsCacheRaw(): Promise<string | null> {
  const kv = await getInventoryKv();
  if (kv) {
    return kv.get(JOBBER_CACHE_KEY);
  }
  try {
    return await fs.readFile(JOBBER_CACHE_FILE, "utf8");
  } catch {
    return null;
  }
}

export async function saveJobberJobsCacheRaw(payload: string): Promise<void> {
  const kv = await getInventoryKv();
  if (kv) {
    await kv.put(JOBBER_CACHE_KEY, payload);
    return;
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(JOBBER_CACHE_FILE, payload, "utf8");
}

export async function loadPushSubscriptionsRaw(): Promise<string | null> {
  const kv = await getInventoryKv();
  if (kv) {
    return kv.get(PUSH_SUBS_KEY);
  }
  try {
    return await fs.readFile(PUSH_SUBS_FILE, "utf8");
  } catch {
    return null;
  }
}

export async function savePushSubscriptionsRaw(payload: string): Promise<void> {
  const kv = await getInventoryKv();
  if (kv) {
    await kv.put(PUSH_SUBS_KEY, payload);
    return;
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(PUSH_SUBS_FILE, payload, "utf8");
}

export async function loadAuthRaw(): Promise<string | null> {
  const kv = await getInventoryKv();
  if (kv) {
    return kv.get(AUTH_KEY);
  }
  try {
    return await fs.readFile(AUTH_FILE, "utf8");
  } catch {
    return null;
  }
}

export async function saveAuthRaw(payload: string): Promise<void> {
  const kv = await getInventoryKv();
  if (kv) {
    await kv.put(AUTH_KEY, payload);
    return;
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(AUTH_FILE, payload, "utf8");
}
