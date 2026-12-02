import { DurableObject } from "cloudflare:workers";

/**
 * Unused on purpose. The live app still reads and writes Workers KV.
 *
 * After InventoryStore has been deployed, Cloudflare will not accept a Worker
 * that drops this class, and deleting the class would erase its stored data.
 * This empty class keeps the name, the binding, and the SQLite database in
 * place so this build can be deployed on top of that version.
 */
export class InventoryStore extends DurableObject {
  // Do not read or write storage. Existing rows must stay untouched.
}
