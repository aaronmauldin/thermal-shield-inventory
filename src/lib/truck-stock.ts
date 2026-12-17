import type { TruckStockItem } from "./types";

/** A count on a truck is never below zero. */
export function clampTruckQty(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n * 100) / 100);
}

/**
 * Keep every material that was loaded onto a truck, including a count of 0.
 * A stored negative is clamped to 0 instead of being deleted or left negative.
 */
export function retainTruckStock(
  stock: readonly TruckStockItem[] | null | undefined
): TruckStockItem[] {
  const next: TruckStockItem[] = [];
  for (const line of stock || []) {
    if (!line?.itemId) continue;
    const quantity = clampTruckQty(line.quantity);
    const index = next.findIndex((item) => item.itemId === line.itemId);
    if (index === -1) {
      next.push({ ...line, quantity });
      continue;
    }
    next[index] = {
      ...next[index],
      quantity: clampTruckQty(next[index].quantity + quantity),
    };
  }
  return next;
}

/** Add quantity onto a truck line. A line already at 0 stays and grows. */
export function addToTruckLine(
  stock: readonly TruckStockItem[],
  line: Pick<TruckStockItem, "itemId" | "itemName" | "unit">,
  quantity: number
): TruckStockItem[] {
  const add = clampTruckQty(quantity);
  const current = retainTruckStock(stock);
  const index = current.findIndex((item) => item.itemId === line.itemId);
  if (index === -1) {
    if (add <= 0) return current;
    return [
      ...current,
      {
        itemId: line.itemId,
        itemName: line.itemName,
        unit: line.unit,
        quantity: add,
      },
    ];
  }
  const next = [...current];
  next[index] = {
    ...next[index],
    itemName: line.itemName || next[index].itemName,
    unit: line.unit || next[index].unit,
    quantity: clampTruckQty(next[index].quantity + add),
  };
  return next;
}

/**
 * Take quantity off a truck line. The line stays when the count reaches 0.
 * Asking for more than is on the truck throws and does not change the list.
 */
export function takeFromTruckLine(
  stock: readonly TruckStockItem[],
  itemId: string,
  quantity: number,
  truckName: string
): { stock: TruckStockItem[]; taken: TruckStockItem } {
  const current = retainTruckStock(stock);
  const index = current.findIndex((item) => item.itemId === itemId);
  if (index === -1) {
    throw new Error("That material is not on this truck");
  }
  const onTruck = current[index];
  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty < 0) {
    throw new Error("Quantity cannot be negative");
  }
  if (qty > onTruck.quantity) {
    throw new Error(
      `Only ${onTruck.quantity} ${onTruck.unit} of ${onTruck.itemName} on ${truckName}`
    );
  }
  const next = [...current];
  next[index] = { ...onTruck, quantity: clampTruckQty(onTruck.quantity - qty) };
  return {
    stock: next,
    taken: { ...onTruck, quantity: clampTruckQty(qty) },
  };
}

/** Sum of counts. Zero lines stay in the list and add nothing to the total. */
export function truckStockUnits(stock: readonly TruckStockItem[]): number {
  return retainTruckStock(stock).reduce((sum, line) => sum + line.quantity, 0);
}
