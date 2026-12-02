"use client";

import { useEffect, useId, useRef, useState } from "react";
import { suggestOrderQty } from "@/lib/orders";
import type { StockOrder } from "@/lib/types";

type OrderTarget = {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  lowStockThreshold: number;
};

type SavedOrder = {
  onOrder: number;
  orderOverdue: boolean;
  orders: StockOrder[];
};

export function OrderSheet({
  item,
  onOrder,
  onClose,
  onDone,
}: {
  item: OrderTarget;
  onOrder: number;
  onClose: () => void;
  onDone: (result: SavedOrder) => void;
}) {
  const titleId = useId();
  const suggested = suggestOrderQty(item, onOrder);
  const [quantity, setQuantity] = useState(String(suggested));
  const [basis, setBasis] = useState("Based on the last 30 days…");
  const edited = useRef(false);
  const [vendor, setVendor] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/items/${item.id}/order-suggestion`)
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || typeof data.quantity !== "number") return null;
        return data as { quantity: number; note?: string };
      })
      .then((data) => {
        if (cancelled || !data) return;
        if (data.note) setBasis(data.note);
        if (!edited.current) setQuantity(String(data.quantity));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [item.id]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/items/${item.id}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quantity: Number(quantity),
          vendor,
          expectedDate: expectedDate || null,
          note,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save the order");
      onDone(data);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the order");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="jobs-sheet" role="presentation" onClick={onClose}>
      <form
        className="panel jobs-sheet-panel order-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        onSubmit={onSubmit}
      >
        <p className="eyebrow">On order</p>
        <h2 id={titleId} className="section-title">
          {item.name}
        </h2>
        <p className="hint">
          This only records that you ordered it. It does not call a vendor.
          {onOrder > 0 ? ` ${onOrder} ${item.unit} are already on order.` : ""}
        </p>
        <div className="form-grid">
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <label htmlFor="order-qty">How many did you order?</label>
            <input
              id="order-qty"
              type="number"
              inputMode="decimal"
              min={0.01}
              step="0.01"
              required
              autoFocus
              value={quantity}
              onChange={(event) => {
                edited.current = true;
                setQuantity(event.target.value);
              }}
            />
            <span className="hint">
              {basis}. You can change the number. Nothing is ordered until you save.
            </span>
          </div>
          <div className="field">
            <label htmlFor="order-vendor">Vendor (optional)</label>
            <input
              id="order-vendor"
              value={vendor}
              onChange={(event) => setVendor(event.target.value)}
              placeholder="Who you called"
            />
          </div>
          <div className="field">
            <label htmlFor="order-date">Expected (optional)</label>
            <input
              id="order-date"
              type="date"
              value={expectedDate}
              onChange={(event) => setExpectedDate(event.target.value)}
            />
          </div>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <label htmlFor="order-note">Note (optional)</label>
            <input
              id="order-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="PO number, website, rep..."
            />
          </div>
        </div>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="order-actions">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-accent" disabled={busy}>
            {busy ? "Saving..." : "Mark as ordered"}
          </button>
        </div>
      </form>
    </div>
  );
}
