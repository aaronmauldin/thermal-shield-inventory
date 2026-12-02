"use client";

import { useEffect, useMemo, useState } from "react";
import { compressPhoto } from "@/lib/compressPhoto";
import { formatCheckedTime, type ChecklistView } from "@/lib/checklist";

type StockChoice = { id: string; name: string; photo: string | null };

type ChecklistPayload = {
  today: string;
  entries: ChecklistView[];
  stock: StockChoice[];
};

export default function ChecklistPage() {
  const [data, setData] = useState<ChecklistPayload | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [task, setTask] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/checklist")
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "Could not load your list");
        return body as ChecklistPayload;
      })
      .then((body) => {
        if (!cancelled) setData(body);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load your list");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const done = data?.entries.filter((entry) => entry.checkedAt).length ?? 0;
  const stockMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const already = new Set(
      (data?.entries || []).map((entry) => entry.stockItemId).filter(Boolean)
    );
    return (data?.stock || []).filter(
      (item) =>
        !already.has(item.id) && (!q || item.name.toLowerCase().includes(q))
    );
  }, [data, query]);

  async function send(url: string, init: RequestInit) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(url, init);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Could not update your list");
      setData(body);
      return body as ChecklistPayload;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update your list");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function addTask(event: React.FormEvent) {
    event.preventDefault();
    const saved = await send("/api/checklist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: task, photo }),
    });
    if (saved) {
      setTask("");
      setPhoto(null);
    }
  }

  async function addStock(id: string) {
    const saved = await send("/api/checklist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stockItemId: id }),
    });
    if (saved) setPicking(false);
  }

  if (!data && !error) {
    return (
      <div className="panel empty animate-rise" aria-live="polite">
        <h2>Loading your list...</h2>
      </div>
    );
  }

  return (
    <div className="checklist-page">
      <div className="page-title-block">
        <div>
          <h1 className="page-title">Checklist</h1>
          <p className="page-lead">
            Your list only. Checks clear at midnight Eastern.
            {data ? ` ${done} of ${data.entries.length} done.` : ""}
          </p>
        </div>
      </div>

      <form className="panel checklist-add" onSubmit={addTask}>
        <label className="field">
          <span className="sr-only">New task</span>
          <input
            value={task}
            onChange={(event) => setTask(event.target.value)}
            placeholder="Add a task that isn't in stock"
            maxLength={120}
          />
        </label>
        <div className="checklist-add-actions">
          <label className="btn btn-secondary checklist-photo-btn">
            {photo ? "Photo added" : "Photo"}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                try {
                  setPhoto(await compressPhoto(file));
                  setError("");
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Could not use that photo");
                }
              }}
            />
          </label>
          <button className="btn btn-primary" type="submit" disabled={busy || !task.trim()}>
            Add
          </button>
        </div>
      </form>

      <button
        type="button"
        className="btn btn-accent checklist-stock-btn"
        onClick={() => setPicking(true)}
      >
        Add from stock
      </button>

      {error ? <p className="form-error">{error}</p> : null}

      <section className="item-list">
        {data && data.entries.length === 0 ? (
          <div className="panel empty">
            <h2>Nothing on your list</h2>
            <p>Add a task, or pick a material by name.</p>
          </div>
        ) : (
          data?.entries.map((entry) => (
            <article
              key={entry.id}
              className={`panel checklist-row${entry.checkedAt ? " is-checked" : ""}`}
            >
              <button
                type="button"
                className="checklist-main"
                disabled={busy}
                onClick={() =>
                  send(`/api/checklist/${entry.id}`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "toggle" }),
                  })
                }
              >
                {entry.photo ? (
                  <span className="thumb-photo" aria-hidden>
                    <img src={entry.photo} alt="" />
                  </span>
                ) : null}
                <span className="checklist-mark" aria-hidden>
                  {entry.checkedAt ? "✓" : ""}
                </span>
                <span className="thumb-copy">
                  <strong>{entry.name}</strong>
                  <span>
                    {entry.checkedAt
                      ? `Checked ${formatCheckedTime(entry.checkedAt)}`
                      : entry.custom
                        ? "Task"
                        : "Tap when done"}
                  </span>
                </span>
              </button>
              <button
                type="button"
                className="btn btn-danger checklist-remove"
                disabled={busy}
                onClick={() => {
                  if (!confirm(`Remove ${entry.name} from your list?`)) return;
                  void send(`/api/checklist/${entry.id}`, { method: "DELETE" });
                }}
              >
                Remove
              </button>
            </article>
          ))
        )}
      </section>

      {picking ? (
        <div className="jobs-sheet" role="presentation" onClick={() => setPicking(false)}>
          <div
            className="panel jobs-sheet-panel"
            role="dialog"
            aria-modal="true"
            aria-label="Add from stock"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="eyebrow">Stock</p>
            <h2 className="section-title">Add by name</h2>
            <label className="field">
              <span className="sr-only">Search materials</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search materials"
                autoFocus
              />
            </label>
            <div className="checklist-picker">
              {stockMatches.length === 0 ? (
                <p className="hint">No materials match.</p>
              ) : (
                stockMatches.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="checklist-pick"
                    disabled={busy}
                    onClick={() => addStock(item.id)}
                  >
                    {item.photo ? (
                      <span className="thumb-photo" aria-hidden>
                        <img src={item.photo} alt="" />
                      </span>
                    ) : (
                      <span className="checklist-mark" aria-hidden />
                    )}
                    <strong>{item.name}</strong>
                  </button>
                ))
              )}
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => setPicking(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
