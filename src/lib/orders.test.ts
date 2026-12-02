import assert from "node:assert/strict";
import test from "node:test";
import {
  applyReceive,
  cancelStockOrderRecord,
  isCoveredByOpenOrders,
  isOrderOverdue,
  netUsedInWindow,
  openQuantityForItem,
  suggestOrderQty,
  suggestReorderQty,
  supplyNote,
  usageSuggestionNote,
} from "./orders";
import type { StockOrder } from "./types";

function order(patch: Partial<StockOrder> = {}): StockOrder {
  return {
    id: "o1",
    itemId: "item",
    itemName: "Caulk",
    unit: "tubes",
    quantityOrdered: 10,
    quantityReceived: 0,
    vendor: "",
    expectedDate: null,
    note: "",
    status: "open",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    closedAt: null,
    createdBy: "",
    ...patch,
  };
}

const item = { quantity: 4, lowStockThreshold: 10 };

test("reorder suggestion uses 30-day checkouts minus returns, and never drops below the low-stock minimum", () => {
  const now = new Date("2026-12-02T15:00:00.000Z");
  const recent = "2026-11-20T15:00:00.000Z";
  const old = "2026-10-01T15:00:00.000Z";
  const movements = [
    { itemId: "foam", quantity: 10, createdAt: recent, kind: "checkout" },
    { itemId: "foam", quantity: 4, createdAt: recent, kind: "return" },
    { itemId: "foam", quantity: 100, createdAt: recent, kind: "transfer" },
    { itemId: "foam", quantity: 50, createdAt: old, kind: "checkout" },
    { itemId: "other", quantity: 9, createdAt: recent, kind: "checkout" },
  ];
  const used = netUsedInWindow(movements, "foam", now);
  assert.equal(used, 6);

  const quiet = suggestReorderQty({
    quantity: 2,
    lowStockThreshold: 8,
    onOrder: 1,
    netUsed: used,
  });
  // 6 used − 2 on hand − 1 on order = 3, and the low-stock minimum is also 6.
  assert.equal(quiet.fromUsage, 3);
  assert.equal(quiet.minimum, 6);
  assert.equal(quiet.quantity, 6);

  const busy = suggestReorderQty({
    quantity: 2,
    lowStockThreshold: 8,
    onOrder: 1,
    netUsed: 20,
  });
  assert.equal(busy.fromUsage, 17);
  assert.equal(busy.quantity, 17);
  assert.equal(
    usageSuggestionNote(1416, 240, 0),
    "Based on the last 30 days: 1,416 used, 240 on hand"
  );
  assert.match(usageSuggestionNote(6, 2, 1), /already on order/);
});

test("suggested order reaches one above the low-stock line", () => {
  assert.equal(suggestOrderQty(item, 0), 7);
  assert.equal(suggestOrderQty({ quantity: 4, lowStockThreshold: 6 }, 0), 3);
  assert.equal(suggestOrderQty({ quantity: 6, lowStockThreshold: 6 }, 0), 1);
  assert.equal(suggestOrderQty(item, 7), 1);
  assert.equal(suggestOrderQty({ quantity: 0, lowStockThreshold: 8 }, 9), 1);
});

test("enough on order covers a low item, and zero on order does not", () => {
  assert.equal(isCoveredByOpenOrders(item, 0), false);
  assert.equal(isCoveredByOpenOrders(item, 6), false);
  assert.equal(isCoveredByOpenOrders(item, 7), true);
  assert.equal(isCoveredByOpenOrders({ quantity: 0, lowStockThreshold: 8 }, 8), false);
  assert.equal(isCoveredByOpenOrders({ quantity: 0, lowStockThreshold: 8 }, 9), true);
});

test("open quantity ignores closed orders and counts only what is left", () => {
  const orders = [
    order({ id: "a", quantityOrdered: 10, quantityReceived: 4 }),
    order({ id: "b", quantityOrdered: 2, status: "cancelled" }),
    order({ id: "c", quantityOrdered: 5, quantityReceived: 5, status: "received" }),
    order({ id: "d", itemId: "other", quantityOrdered: 9 }),
  ];
  assert.equal(openQuantityForItem(orders, "item"), 6);
});

test("receive full, partial, then the rest", () => {
  const full = applyReceive(order(), 10, "2026-02-01T00:00:00.000Z");
  assert.equal(full.applied, 10);
  assert.equal(full.order.status, "received");
  assert.equal(full.order.quantityReceived, 10);
  assert.equal(full.order.closedAt, "2026-02-01T00:00:00.000Z");

  const part = applyReceive(order(), 4, "2026-02-01T00:00:00.000Z");
  assert.equal(part.applied, 4);
  assert.equal(part.order.status, "open");
  assert.equal(part.order.quantityReceived, 4);
  assert.equal(part.order.closedAt, null);

  const rest = applyReceive(part.order, 6, "2026-02-02T00:00:00.000Z");
  assert.equal(rest.order.status, "received");
  assert.equal(rest.order.quantityReceived, 10);
});

test("receive rejects too much or a closed order", () => {
  assert.throws(() => applyReceive(order(), 11, "2026-02-01T00:00:00.000Z"), /Only 10/);
  assert.throws(() => applyReceive(order(), 0, "2026-02-01T00:00:00.000Z"), /more than 0/);
  const closed = cancelStockOrderRecord(order(), "2026-02-01T00:00:00.000Z");
  assert.equal(closed.status, "cancelled");
  assert.throws(() => applyReceive(closed, 1, "2026-02-02T00:00:00.000Z"), /already closed/);
  assert.throws(() => cancelStockOrderRecord(closed, "2026-02-03T00:00:00.000Z"), /already closed/);
});

test("overdue when the expected date passed, or when an undated order is older than two weeks", () => {
  const now = new Date("2026-03-20T15:00:00.000Z");
  assert.equal(isOrderOverdue(order({ expectedDate: "2026-03-19" }), now, "2026-03-20"), true);
  assert.equal(isOrderOverdue(order({ expectedDate: "2026-03-20" }), now, "2026-03-20"), false);
  assert.equal(isOrderOverdue(order({ expectedDate: "2026-03-21" }), now, "2026-03-20"), false);

  const old = order({ createdAt: "2026-03-01T00:00:00.000Z" });
  const fresh = order({ createdAt: "2026-03-10T00:00:00.000Z" });
  assert.equal(isOrderOverdue(old, now, "2026-03-20"), true);
  assert.equal(isOrderOverdue(fresh, now, "2026-03-20"), false);
  assert.equal(
    isOrderOverdue({ ...old, status: "received", closedAt: old.createdAt }, now, "2026-03-20"),
    false
  );
});

test("shortfall text stays the same until something is on order", () => {
  assert.equal(supplyNote("10", 0, "12"), "10");
  assert.equal(supplyNote("OK", 0, "0"), "OK");
  assert.equal(supplyNote("10", 12, "12"), "10, 12 on order");
});
