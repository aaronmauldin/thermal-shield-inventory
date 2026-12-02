import { JOB_TIMEZONE, formatYmdInZone } from "./jobSort";

/** Daily checks use the same Eastern calendar as the rest of the app. */
export const CHECKLIST_TIMEZONE = JOB_TIMEZONE;

export interface ChecklistCheck {
  /** YYYY-MM-DD in America/New_York */
  date: string;
  checkedAt: string;
}

export interface ChecklistEntry {
  id: string;
  userId: string;
  /** Set when the row was picked from stock. Null for a custom task. */
  stockItemId: string | null;
  /** Name at the time it was added. Used if the stock item is later deleted. */
  name: string;
  /** Custom tasks only. Stock photos are read from the live item. */
  photo?: string | null;
  createdAt: string;
  checks: ChecklistCheck[];
}

export interface ChecklistStockRef {
  id: string;
  name: string;
  photo?: string | null;
}

/** What one person is allowed to see. No user id and no stock counts. */
export interface ChecklistView {
  id: string;
  name: string;
  photo: string | null;
  stockItemId: string | null;
  custom: boolean;
  checkedAt: string | null;
  createdAt: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ENTRIES_PER_USER = 50;

export function checklistDate(now = new Date(), timeZone = CHECKLIST_TIMEZONE): string {
  return formatYmdInZone(now.toISOString(), timeZone) || "";
}

export function formatCheckedTime(iso: string, timeZone = CHECKLIST_TIMEZONE): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function cleanChecklistName(value: unknown): string {
  const name = String(value || "").trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Add a name");
  if (name.length > 120) throw new Error("Name is too long");
  return name;
}

export function cleanChecklistPhoto(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string" || !value.startsWith("data:image/")) return null;
  if (value.length > 120_000) {
    throw new Error("Photo is too large — try a smaller picture");
  }
  return value;
}

export function normalizeChecklistEntries(raw: unknown): ChecklistEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: ChecklistEntry[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const item = row as Partial<ChecklistEntry>;
    const id = String(item.id || "").trim();
    const userId = String(item.userId || "").trim();
    const name = String(item.name || "").trim().replace(/\s+/g, " ");
    if (!id || !userId || !name) continue;
    const stockRaw = item.stockItemId;
    const stockItemId =
      typeof stockRaw === "string" && stockRaw.trim() ? stockRaw.trim() : null;
    const photo = stockItemId ? null : cleanPhotoOrNull(item.photo);
    const checks = normalizeChecks(item.checks);
    entries.push({
      id,
      userId,
      stockItemId,
      name: name.slice(0, 120),
      photo,
      createdAt: String(item.createdAt || new Date(0).toISOString()),
      checks,
    });
  }
  return entries;
}

function cleanPhotoOrNull(value: unknown): string | null {
  try {
    return cleanChecklistPhoto(value);
  } catch {
    return null;
  }
}

function normalizeChecks(raw: unknown): ChecklistCheck[] {
  if (!Array.isArray(raw)) return [];
  const byDate = new Map<string, ChecklistCheck>();
  for (const row of raw) {
    if (!row || typeof row !== "object") continue;
    const check = row as Partial<ChecklistCheck>;
    const date = String(check.date || "");
    const checkedAt = String(check.checkedAt || "");
    if (!DATE_RE.test(date)) continue;
    if (!Number.isFinite(new Date(checkedAt).getTime())) continue;
    byDate.set(date, { date, checkedAt });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function viewChecklist(
  entries: readonly ChecklistEntry[],
  userId: string,
  stock: readonly ChecklistStockRef[],
  today: string
): ChecklistView[] {
  const byId = new Map(stock.map((item) => [item.id, item]));
  return entries
    .filter((entry) => entry.userId === userId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .map((entry) => {
      const linked = entry.stockItemId ? byId.get(entry.stockItemId) : undefined;
      const missingStock = Boolean(entry.stockItemId) && !linked;
      const photo = missingStock
        ? null
        : linked
          ? linked.photo || null
          : entry.photo || null;
      const todayCheck = entry.checks.find((check) => check.date === today);
      return {
        id: entry.id,
        name: linked?.name || entry.name,
        photo: typeof photo === "string" && photo.startsWith("data:image/") ? photo : null,
        stockItemId: entry.stockItemId,
        custom: !entry.stockItemId,
        checkedAt: todayCheck?.checkedAt ?? null,
        createdAt: entry.createdAt,
      };
    });
}

export function stockChoices(
  stock: readonly ChecklistStockRef[]
): { id: string; name: string; photo: string | null }[] {
  return [...stock]
    .map((item) => ({
      id: item.id,
      name: item.name,
      photo: item.photo && item.photo.startsWith("data:image/") ? item.photo : null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function ownedIndex(entries: readonly ChecklistEntry[], id: string, userId: string): number {
  return entries.findIndex((entry) => entry.id === id && entry.userId === userId);
}

export function addStockChecklistEntry(
  entries: readonly ChecklistEntry[],
  userId: string,
  stockItem: ChecklistStockRef | null,
  id: string,
  createdAt: string
): ChecklistEntry[] {
  if (!stockItem) throw new Error("That material is not in stock");
  const existing = entries.find(
    (entry) => entry.userId === userId && entry.stockItemId === stockItem.id
  );
  if (existing) return [...entries];
  const mine = entries.filter((entry) => entry.userId === userId).length;
  if (mine >= MAX_ENTRIES_PER_USER) throw new Error("Your list is full");
  return [
    ...entries,
    {
      id,
      userId,
      stockItemId: stockItem.id,
      name: stockItem.name,
      photo: null,
      createdAt,
      checks: [],
    },
  ];
}

export function addCustomChecklistEntry(
  entries: readonly ChecklistEntry[],
  userId: string,
  name: string,
  photo: string | null,
  id: string,
  createdAt: string
): ChecklistEntry[] {
  const mine = entries.filter((entry) => entry.userId === userId).length;
  if (mine >= MAX_ENTRIES_PER_USER) throw new Error("Your list is full");
  return [
    ...entries,
    {
      id,
      userId,
      stockItemId: null,
      name,
      photo,
      createdAt,
      checks: [],
    },
  ];
}

export function removeChecklistEntry(
  entries: readonly ChecklistEntry[],
  id: string,
  userId: string
): ChecklistEntry[] {
  const index = ownedIndex(entries, id, userId);
  if (index === -1) throw new Error("Not on your list");
  return entries.filter((entry) => entry.id !== id);
}

export function toggleChecklistEntry(
  entries: readonly ChecklistEntry[],
  id: string,
  userId: string,
  today: string,
  checkedAt: string
): ChecklistEntry[] {
  const index = ownedIndex(entries, id, userId);
  if (index === -1) throw new Error("Not on your list");
  const current = entries[index];
  const checked = current.checks.some((check) => check.date === today);
  const checks = checked
    ? current.checks.filter((check) => check.date !== today)
    : [...current.checks, { date: today, checkedAt }];
  const next = entries.slice();
  next[index] = { ...current, checks };
  return next;
}
