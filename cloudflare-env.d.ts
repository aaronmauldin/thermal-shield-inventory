interface InventoryStoreStub {
  load(): Promise<{ version: number; json: string | null }>;
  commit(
    expectedVersion: number,
    json: string
  ): Promise<{ ok: boolean; version: number }>;
}

interface CloudflareEnv {
  INVENTORY_KV: KVNamespace;
  /** SQLite Durable Object. One instance named "inventory" holds the catalog. */
  INVENTORY_STORE?: {
    getByName(name: string): InventoryStoreStub;
  };
  JOBBER_CLIENT_ID?: string;
  JOBBER_CLIENT_SECRET?: string;
  JOBBER_REDIRECT_URI?: string;
  RESTORE_CODE?: string;
}
