"use client";

import { useMemo, useState } from "react";
import { OrderSheet } from "@/components/OrderSheet";
import { OnOrderBadge } from "@/components/StatusBadge";
import { isOrderOverdue, outstandingQty } from "@/lib/orders";
import { todayYmd } from "@/lib/jobSort";
import type { InventoryItem, StockOrder } from "@/lib/types";

function formatWhen(iso: string) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(date);
}

export function ItemOrders({
  item,
  orders: initialOrders,
  onQuantity,
}: {
  item: InventoryItem;
  orders: StockOrder[];
  onQuantity: (quantity: number) => void;
}) {
  const [orders, setOrders] = useState(initialOrders);
  const [ordering, setOrdering] = useState(false);
  const [partialId, setPartialId] = useState<string | null>(null);
  const [partialQty, setPartialQty] = useState("");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [priceByOrder, setPriceByOrder] = useState<Record<string, string>>({});

  const open = useMemo(
    () =>
      orders
        .filter((order) => order.status === "open")
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [orders]
  );
  const history = useMemo(
    () =>
      orders
        .filter((order) => order.status !== "open")
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 8),
    [orders]
  );
  const onOrder = open.reduce((sum, order) => sum + outstandingQty(order), 0);
  const today = todayYmd();

  function pricedBody(orderId: string, body: Record<string, unknown>) {
    const raw = (priceByOrder[orderId] || "").trim();
    if (!raw) return body;
    return { ...body, unitCost: Number(raw) };
  }

  async function postOrder(orderId: string, body: Record<string, unknown>) {
    setBusyId(orderId);
    setError("");
    try {
      const res = await fetch(`/api/items/${item.id}/orders/${orderId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pricedBody(orderId, body)),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not update the order");
      setOrders(data.orders || []);
      if (typeof data.item?.quantity === "number") onQuantity(data.item.quantity);
      setPartialId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the order");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="panel order-panel">
      <div className="order-panel-head">
        <div>
          <p className="eyebrow">Supply</p>
          {onOrder > 0 ? (
            <OnOrderBadge
              quantity={onOrder}
              overdue={open.some((order) => isOrderOverdue(order, new Date(), today))}
            />
          ) : (
            <h2 className="section-title">Nothing on order</h2>
          )}
        </div>
        <button type="button" className="btn btn-accent" onClick={() => setOrdering(true)}>
          Mark as ordered
        </button>
      </div>

      {open.length > 0 ? (
        <div className="order-list">
          {open.map((order) => {
            const left = outstandingQty(order);
            const overdue = isOrderOverdue(order, new Date(), today);
            const partial = partialId === order.id;
            return (
              <article key={order.id} className="order-card">
                <div>
                  <strong>
                    {left} {order.unit} still coming
                  </strong>
                  <p className="hint">
                    Ordered {order.quantityOrdered} on {formatWhen(order.createdAt)}
                    {order.vendor ? ` · ${order.vendor}` : ""}
                    {order.expectedDate
                      ? ` · expected ${order.expectedDate}`
                      : " · no expected date"}
                    {order.note ? ` · ${order.note}` : ""}
                  </p>
                  {overdue ? (
                    <p className="order-overdue">
                      {order.expectedDate
                        ? "Overdue"
                        : "Overdue — open more than 2 weeks"}
                    </p>
                  ) : null}
                </div>
                <PricePaid
                  orderId={order.id}
                  unit={order.unit}
                  quantity={partial ? Number(partialQty) || 0 : left}
                  value={priceByOrder[order.id] ?? ""}
                  onChange={(value) =>
                    setPriceByOrder((prev) => ({ ...prev, [order.id]: value }))
                  }
                />
                {partial ? (
                  <div className="order-partial">
                    <label className="field">
                      <span>How many arrived?</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0.01}
                        step="0.01"
                        value={partialQty}
                        onChange={(event) => setPartialQty(event.target.value)}
                      />
                    </label>
                    <div className="order-actions">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busyId === order.id}
                        onClick={() => setPartialId(null)}
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busyId === order.id}
                        onClick={() =>
                          postOrder(order.id, {
                            action: "receive",
                            quantity: Number(partialQty),
                          })
                        }
                      >
                        {busyId === order.id ? "Saving..." : "Add to stock"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="order-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busyId === order.id}
                      onClick={() =>
                        postOrder(order.id, { action: "receive", quantity: left })
                      }
                    >
                      {busyId === order.id ? "Saving..." : "Received"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busyId === order.id}
                      onClick={() => {
                        setPartialId(order.id);
                        setPartialQty(String(left));
                      }}
                    >
                      Part of it
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={busyId === order.id}
                      onClick={() => {
                        if (!confirm("Cancel this order? It stays in the history.")) return;
                        void postOrder(order.id, { action: "cancel" });
                      }}
                    >
                      Cancel order
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : null}

      {error ? <p className="form-error">{error}</p> : null}

      {history.length > 0 ? (
        <details className="order-history">
          <summary>Earlier orders</summary>
          <ul>
            {history.map((order) => (
              <li key={order.id}>
                <strong>{order.status === "received" ? "Received" : "Cancelled"}</strong>
                {" · "}
                {order.quantityOrdered} {order.unit}
                {order.status === "received" && order.quantityReceived !== order.quantityOrdered
                  ? ` (${order.quantityReceived} arrived)`
                  : ""}
                {order.vendor ? ` · ${order.vendor}` : ""}
                {" · "}
                {formatWhen(order.updatedAt)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {ordering ? (
        <OrderSheet
          item={item}
          onOrder={onOrder}
          onClose={() => setOrdering(false)}
          onDone={(result) => setOrders(result.orders)}
        />
      ) : null}
    </section>
  );
}

function PricePaid({
  unit,
  quantity,
  value,
  onChange,
}: {
  orderId: string;
  unit: string;
  quantity: number;
  value: string;
  onChange: (value: string) => void;
}) {
  const per = Number(value);
  const showTotal = value.trim() !== "" && Number.isFinite(per) && per >= 0 && quantity > 0;
  const total = showTotal ? Math.round(per * quantity * 100) / 100 : null;
  return (
    <label className="field">
      <span>Price paid per {unit} (optional)</span>
      <input
        inputMode="decimal"
        min={0}
        step="0.01"
        placeholder="Blank keeps the current cost"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="hint">
        {total != null
          ? `Total for ${quantity} ${unit}: $${total.toFixed(2)}`
          : "Leave blank if you don't have the price. Nothing is guessed."}
      </span>
    </label>
  );
}
