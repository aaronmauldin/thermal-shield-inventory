/** Blank means "don't change the saved cost." A typed 0 is an explicit price. */
export function paidUnitCost(value: unknown): number | undefined {
  if (value == null || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isFinite(n) || n < 0) throw new Error("Price must be 0 or more");
  if (n > 1_000_000) throw new Error("Price is too large");
  return Math.round(n * 100) / 100;
}

export function applyPaidUnitCost(current: number, paid: number | undefined): number {
  if (paid === undefined) return current;
  return paid;
}

export function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

export function receiveTotal(perUnit: number, quantity: number): number {
  if (!Number.isFinite(perUnit) || !Number.isFinite(quantity)) return 0;
  return Math.round(perUnit * quantity * 100) / 100;
}

export type PricedMaterial = {
  itemId: string;
  itemName: string;
  quantity: number;
  unit: string;
  unitCost: number;
  /** Null when nobody has entered a price. Never invent one. */
  amount: number | null;
  complete: boolean;
};

export function priceMaterials(
  materials: readonly {
    itemId: string;
    itemName: string;
    quantity: number;
    unit: string;
  }[],
  unitCostById: ReadonlyMap<string, number>
): { lines: PricedMaterial[]; knownTotal: number; missingNames: string[] } {
  const costOf = (id: string) => unitCostById.get(id);

  const lines = materials.map((material) => {
    const raw = costOf(material.itemId);
    const unitCost = typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
    const complete = unitCost > 0 && Number.isFinite(material.quantity) && material.quantity > 0;
    return {
      itemId: material.itemId,
      itemName: material.itemName,
      quantity: material.quantity,
      unit: material.unit,
      unitCost: complete ? unitCost : 0,
      amount: complete ? Math.round(material.quantity * unitCost * 100) / 100 : null,
      complete,
    };
  });

  const knownTotal =
    Math.round(lines.reduce((sum, line) => sum + (line.amount ?? 0), 0) * 100) / 100;
  return {
    lines,
    knownTotal,
    missingNames: lines.filter((line) => !line.complete).map((line) => line.itemName),
  };
}
