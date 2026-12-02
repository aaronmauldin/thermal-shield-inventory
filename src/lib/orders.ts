import type { InventoryItem, StockOrder } from "./types";

/** Open orders with no expected date are flagged after this many days. */
export const ORDER_STALE_DAYS = 14;

export function roundOrderQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function outstandingQty(
  order: Pick<StockOrder, "status" | "quantityOrdered" | "quantityReceived">
): number {
  if (order.status !== "open") return 0;
  return roundOrderQty(Math.max(0, order.quantityOrdered - order.quantityReceived));
}

export function openQuantityForItem(orders: readonly StockOrder[], itemId: string): number {
  return roundOrderQty(
    orders
      .filter((order) => order.itemId === itemId)
      .reduce((sum, order) => sum + outstandingQty(order), 0)
  );
}

/**
 * The app treats "at the low-stock line" as still low. Suggest enough new
 * units that on-hand, plus what is already coming, sits one above that line.
 * If that gap is already covered, start at 1 so a deliberate extra order is
 * still easy to record.
 */
export function suggestOrderQty(
  item: Pick<InventoryItem, "quantity" | "lowStockThreshold">,
  alreadyOnOrder: number
): number {
  const gap = item.lowStockThreshold - item.quantity - alreadyOnOrder + 1;
  return Math.max(1, roundOrderQty(gap));
}

/** True when arrival of the open orders would clear the low-stock state. */
export function isCoveredByOpenOrders(
  item: Pick<InventoryItem, "quantity" | "lowStockThreshold">,
  onOrder: number
): boolean {
  if (onOrder <= 0) return false;
  return item.quantity + onOrder > item.lowStockThreshold;
}

export function isOrderOverdue(order: StockOrder, now: Date, today: string): boolean {
  if (order.status !== "open") return false;
  if (order.expectedDate) return order.expectedDate < today;
  const created = new Date(order.createdAt).getTime();
  if (!Number.isFinite(created)) return false;
  return now.getTime() - created > ORDER_STALE_DAYS * 24 * 60 * 60 * 1000;
}

export function itemOrdersAreOverdue(
  orders: readonly StockOrder[],
  itemId: string,
  now: Date,
  today: string
): boolean {
  return orders.some(
    (order) => order.itemId === itemId && isOrderOverdue(order, now, today)
  );
}

/**
 * Physical shortfall stays "needed minus on hand". On-order is extra context,
 * not a substitute for stock that has not arrived.
 * With no open order the label is unchanged ("10" or "OK").
 */
export function supplyNote(shortLabel: string, onOrder: number, onOrderLabel: string): string {
  if (!onOrder || onOrder <= 0) return shortLabel;
  return `${shortLabel}, ${onOrderLabel} on order`;
}

export function applyReceive(
  order: StockOrder,
  quantity: number,
  nowIso: string
): { order: StockOrder; applied: number } {
  if (order.status !== "open") {
    throw new Error("That order is already closed");
  }
  const qty = roundOrderQty(quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error("Received quantity must be more than 0");
  }
  const outstanding = outstandingQty(order);
  if (qty > outstanding + 0.001) {
    throw new Error(`Only ${outstanding} ${order.unit} still on this order`);
  }
  const quantityReceived = roundOrderQty(order.quantityReceived + qty);
  const done = quantityReceived >= order.quantityOrdered - 0.001;
  return {
    applied: qty,
    order: {
      ...order,
      quantityReceived: done ? order.quantityOrdered : quantityReceived,
      status: done ? "received" : "open",
      closedAt: done ? nowIso : null,
      updatedAt: nowIso,
    },
  };
}

export function cancelStockOrderRecord(order: StockOrder, nowIso: string): StockOrder {
  if (order.status !== "open") {
    throw new Error("That order is already closed");
  }
  return {
    ...order,
    status: "cancelled",
    closedAt: nowIso,
    updatedAt: nowIso,
  };
}
