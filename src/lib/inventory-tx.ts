/**
 * Compare-and-swap rules for the single inventory document.
 *
 * The Durable Object and the local file store both use these functions so a
 * save only lands if nobody else saved in between. Callers retry the whole
 * change against the latest copy.
 */

export const INVENTORY_KV_KEY = "inventory-data";
export const INVENTORY_OBJECT_NAME = "inventory";

/** Stay under the 8 MB SQLite row limit with room for multi-byte characters. */
export const CHUNK_CHARS = 500_000;

/** Enough for a whole crew saving at once. Past this, the save fails instead of overwriting. */
export const SAVE_ATTEMPTS = 25;

export type DocSnapshot = {
  version: number;
  json: string | null;
};

export type CommitResult = { ok: true; version: number } | { ok: false; version: number };

export interface VersionedStore {
  load(): Promise<DocSnapshot>;
  commit(expectedVersion: number, json: string): Promise<CommitResult>;
}

export type TransactionOutcome<T> = { result: T; json?: string };

export function decideCommit(
  current: DocSnapshot,
  expectedVersion: number,
  _nextJson: string
): CommitResult {
  if (current.json == null) {
    if (expectedVersion !== 0) return { ok: false, version: 0 };
    return { ok: true, version: 1 };
  }
  if (current.version !== expectedVersion) {
    return { ok: false, version: current.version };
  }
  return { ok: true, version: current.version + 1 };
}

/**
 * Copy KV into an empty store once. Never replaces a document that is already
 * there, and never invents sample data when KV is empty.
 */
export function applyMigration(
  current: DocSnapshot,
  kvJson: string | null
): { snapshot: DocSnapshot; changed: boolean } {
  if (current.json != null) return { snapshot: current, changed: false };
  if (kvJson == null || kvJson === "") return { snapshot: current, changed: false };
  return {
    snapshot: { version: 1, json: kvJson },
    changed: true,
  };
}

export function splitChunks(json: string, size = CHUNK_CHARS): string[] {
  if (json.length === 0) return [""];
  const parts: string[] = [];
  for (let i = 0; i < json.length; i += size) {
    parts.push(json.slice(i, i + size));
  }
  return parts;
}

export function joinChunks(parts: readonly string[]): string {
  return parts.join("");
}

/**
 * Run a read-modify-write until the save matches the version that was read.
 * `fn` must be safe to run more than once. Throw to cancel without saving.
 */
export async function runTransaction<T>(
  store: VersionedStore,
  fn: (snapshot: DocSnapshot) => Promise<TransactionOutcome<T>>
): Promise<T> {
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
    const snapshot = await store.load();
    const outcome = await fn(snapshot);
    if (outcome.json === undefined) return outcome.result;
    const saved = await store.commit(snapshot.version, outcome.json);
    if (saved.ok) return outcome.result;
  }
  throw new Error(
    "Could not save inventory because it was changed at the same time. Please try again."
  );
}
