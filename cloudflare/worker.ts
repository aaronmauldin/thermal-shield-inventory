export { InventoryStore } from "./inventory-store";

/**
 * OpenNext generates `.open-next/worker.js` at build time. Import it only when
 * a request arrives so `next dev` can load this module before that file exists.
 */
const worker = {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const { default: handler } = await import("../.open-next/worker.js");
    return handler.fetch(request, env, ctx);
  },
};

export default worker;
