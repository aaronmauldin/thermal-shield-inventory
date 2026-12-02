import assert from "node:assert/strict";
import test from "node:test";
import {
  applyMigration,
  decideCommit,
  joinChunks,
  runTransaction,
  splitChunks,
  type VersionedStore,
} from "./inventory-tx";

function createCasStore(initial: string | null): VersionedStore & {
  snapshot(): Promise<{ version: number; json: string | null }>;
} {
  let version = initial == null ? 0 : 1;
  let json = initial;
  return {
    async load() {
      return { version, json };
    },
    async snapshot() {
      return { version, json };
    },
    async commit(expected, next) {
      await new Promise((resolve) => setTimeout(resolve, 15));
      const decision = decideCommit({ version, json }, expected, next);
      if (!decision.ok) return decision;
      version = decision.version;
      json = next;
      return decision;
    },
  };
}

/** The old bug: both writers read the same copy, then the later save replaces it. */
function createLastWriteWinsStore(initial: string): VersionedStore {
  let version = 1;
  let json = initial;
  return {
    async load() {
      return { version, json };
    },
    async commit(expected, next) {
      const seen = version;
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (expected !== seen) return { ok: false, version };
      json = next;
      version = seen + 1;
      return { ok: true, version };
    },
  };
}

async function addOne(store: VersionedStore) {
  return runTransaction(store, async (snapshot) => {
    const doc = JSON.parse(snapshot.json || "{\"n\":0}") as { n: number };
    await new Promise((resolve) => setTimeout(resolve, 25));
    doc.n += 1;
    return { json: JSON.stringify(doc), result: doc.n };
  });
}

test("concurrent adds both stick when saves are versioned", async () => {
  const store = createCasStore(JSON.stringify({ n: 0 }));
  const results = await Promise.all(Array.from({ length: 12 }, () => addOne(store)));
  const saved = JSON.parse((await store.snapshot()).json || "{}") as { n: number };
  assert.equal(saved.n, 12);
  assert.equal(new Set(results).size, 12);
});

test("last-write-wins drops overlapping adds", async () => {
  const store = createLastWriteWinsStore(JSON.stringify({ n: 0 }));
  await Promise.all([addOne(store), addOne(store)]);
  const saved = JSON.parse((await store.load()).json || "{}") as { n: number };
  assert.equal(saved.n, 1);
});

test("a failed change does not save", async () => {
  const store = createCasStore(JSON.stringify({ n: 3 }));
  await assert.rejects(
    () =>
      runTransaction(store, async () => {
        throw new Error("nope");
      }),
    /nope/
  );
  const saved = JSON.parse((await store.snapshot()).json || "{}") as { n: number };
  assert.equal(saved.n, 3);
});

test("decideCommit only accepts the version that was read", () => {
  assert.deepEqual(decideCommit({ version: 0, json: null }, 0, "{}"), {
    ok: true,
    version: 1,
  });
  assert.deepEqual(decideCommit({ version: 0, json: null }, 1, "{}"), {
    ok: false,
    version: 0,
  });
  assert.deepEqual(decideCommit({ version: 4, json: "{}" }, 4, "{}"), {
    ok: true,
    version: 5,
  });
  assert.deepEqual(decideCommit({ version: 4, json: "{}" }, 3, "{}"), {
    ok: false,
    version: 4,
  });
});

test("KV migration copies once and never seeds over real data", () => {
  const live = JSON.stringify({ items: [{ name: "Real batts" }] });
  const first = applyMigration({ version: 0, json: null }, live);
  assert.equal(first.changed, true);
  assert.equal(first.snapshot.version, 1);
  assert.equal(first.snapshot.json, live);

  const again = applyMigration(first.snapshot, JSON.stringify({ items: [{ name: "Sample" }] }));
  assert.equal(again.changed, false);
  assert.equal(again.snapshot.json, live);

  const empty = applyMigration({ version: 0, json: null }, null);
  assert.equal(empty.changed, false);
  assert.equal(empty.snapshot.json, null);

  const blank = applyMigration({ version: 0, json: null }, "");
  assert.equal(blank.changed, false);
  assert.equal(blank.snapshot.json, null);
});

test("chunks join back to the original document", () => {
  const json = "abcdefghijklmnopqrstuvwxyz";
  assert.equal(joinChunks(splitChunks(json, 4)), json);
  assert.deepEqual(splitChunks("", 4), [""]);
});
