import { DurableObject } from "cloudflare:workers";
import {
  INVENTORY_KV_KEY,
  applyMigration,
  decideCommit,
  joinChunks,
  splitChunks,
  type DocSnapshot,
} from "../src/lib/inventory-tx";

type KvBinding = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
};

type Env = {
  INVENTORY_KV?: KvBinding;
};

/**
 * One object for the whole inventory. A checkout touches warehouse counts,
 * truck stock, and the history together, so those have to commit as one
 * document. A warehouse crew is nowhere near the limit of a single object.
 */
export class InventoryStore extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS meta (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          version INTEGER NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS chunks (
          idx INTEGER PRIMARY KEY,
          data TEXT NOT NULL
        )
      `);
    });
  }

  async load(): Promise<DocSnapshot> {
    const current = this.readSync();
    if (current.json != null) return current;

    let kvJson: string | null = null;
    let kvOk = false;
    try {
      if (this.env.INVENTORY_KV) {
        kvJson = await this.env.INVENTORY_KV.get(INVENTORY_KV_KEY);
        kvOk = true;
      }
    } catch (err) {
      console.error("inventory kv read failed", err);
    }

    return this.ctx.storage.transactionSync(() => {
      const again = this.readSync();
      if (!kvOk) return again;
      const applied = applyMigration(again, kvJson);
      if (applied.changed && applied.snapshot.json != null) {
        this.writeAll(applied.snapshot.version, applied.snapshot.json);
        return this.readSync();
      }
      return again;
    });
  }

  async commit(
    expectedVersion: number,
    json: string
  ): Promise<{ ok: boolean; version: number }> {
    const result = this.ctx.storage.transactionSync(() => {
      const current = this.readSync();
      const decision = decideCommit(current, expectedVersion, json);
      if (!decision.ok) return decision;
      this.writeAll(decision.version, json);
      return { ok: true as const, version: decision.version };
    });

    if (result.ok) {
      try {
        await this.mirrorToKv();
      } catch (err) {
        console.error("inventory kv mirror failed", err);
      }
    }
    return result;
  }

  private readSync(): DocSnapshot {
    const meta = this.ctx.storage.sql
      .exec<{ version: number }>("SELECT version FROM meta WHERE id = 1")
      .toArray();
    if (meta.length === 0) return { version: 0, json: null };
    const rows = this.ctx.storage.sql
      .exec<{ idx: number; data: string }>(
        "SELECT idx, data FROM chunks ORDER BY idx"
      )
      .toArray();
    if (rows.length === 0) return { version: 0, json: null };
    return {
      version: meta[0].version,
      json: joinChunks(rows.map((row) => row.data)),
    };
  }

  private writeAll(version: number, json: string) {
    const parts = splitChunks(json);
    this.ctx.storage.sql.exec("DELETE FROM chunks");
    for (let idx = 0; idx < parts.length; idx++) {
      this.ctx.storage.sql.exec(
        "INSERT INTO chunks (idx, data) VALUES (?, ?)",
        idx,
        parts[idx]
      );
    }
    this.ctx.storage.sql.exec(
      "INSERT INTO meta (id, version) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET version = excluded.version",
      version
    );
  }

  /** Best-effort copy so a rollback to the previous app can still see recent stock. */
  private async mirrorToKv() {
    const kv = this.env.INVENTORY_KV;
    if (!kv) return;
    for (let attempt = 0; attempt < 3; attempt++) {
      const snap = this.readSync();
      if (snap.json == null) return;
      const version = snap.version;
      await kv.put(INVENTORY_KV_KEY, snap.json);
      if (this.readSync().version === version) return;
    }
  }
}
