import { stockStatus, type InventoryItem } from "@/lib/types";

export function StatusBadge({ item }: { item: InventoryItem }) {
  const status = stockStatus(item);
  const label = status === "ok" ? "In stock" : status === "low" ? "Low" : "Out";
  const className =
    status === "ok" ? "badge badge-ok" : status === "low" ? "badge badge-low" : "badge badge-out";

  return <span className={className}>{label}</span>;
}

/** Status only. Render nothing unless this item actually has an open order. */
export function OnOrderBadge({
  quantity,
  overdue = false,
}: {
  quantity?: number;
  overdue?: boolean;
}) {
  if (!quantity || quantity <= 0) return null;
  return (
    <span className={overdue ? "badge badge-ordered is-overdue" : "badge badge-ordered"}>
      Ordered: {quantity}
      {overdue ? " · Overdue" : ""}
    </span>
  );
}
