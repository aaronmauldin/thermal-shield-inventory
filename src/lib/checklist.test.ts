import assert from "node:assert/strict";
import test from "node:test";
import {
  addCustomChecklistEntry,
  addStockChecklistEntry,
  removeChecklistEntry,
  toggleChecklistEntry,
  viewChecklist,
  type ChecklistEntry,
  type ChecklistStockRef,
} from "./checklist";

const stock: ChecklistStockRef[] = [
  { id: "foam", name: "Fireblock Foam", photo: "data:image/png;base64,aaa" },
  { id: "gone-photo", name: "Old name", photo: null },
];

function entry(patch: Partial<ChecklistEntry> & Pick<ChecklistEntry, "id" | "userId">): ChecklistEntry {
  return {
    stockItemId: null,
    name: "Task",
    photo: null,
    createdAt: "2026-12-02T12:00:00.000Z",
    checks: [],
    ...patch,
  };
}

const lists: ChecklistEntry[] = [
  entry({
    id: "a1",
    userId: "alice",
    stockItemId: "foam",
    name: "Saved foam name",
    createdAt: "2026-12-01T12:00:00.000Z",
    checks: [{ date: "2026-12-01", checkedAt: "2026-12-01T15:00:00.000Z" }],
  }),
  entry({
    id: "b1",
    userId: "bob",
    name: "Bob's private task",
    checks: [{ date: "2026-12-02", checkedAt: "2026-12-02T14:00:00.000Z" }],
  }),
];

test("a user only sees their own list, with no counts and no other person's rows", () => {
  const view = viewChecklist(lists, "alice", stock, "2026-12-02");
  assert.deepEqual(
    view.map((row) => row.id),
    ["a1"]
  );
  assert.equal(view.some((row) => row.name.includes("Bob")), false);
  for (const row of view) {
    assert.equal("userId" in row, false);
    assert.equal("quantity" in row, false);
    assert.equal("checks" in row, false);
  }
  const bob = viewChecklist(lists, "bob", stock, "2026-12-02");
  assert.equal(bob.length, 1);
  assert.equal(bob[0].name, "Bob's private task");
  assert.equal(bob[0].checkedAt, "2026-12-02T14:00:00.000Z");
});

test("one user cannot remove or check the other user's item", () => {
  assert.throws(() => removeChecklistEntry(lists, "b1", "alice"), /Not on your list/);
  assert.throws(
    () => toggleChecklistEntry(lists, "b1", "alice", "2026-12-02", "2026-12-02T16:00:00.000Z"),
    /Not on your list/
  );
  assert.deepEqual(lists[1].checks, [
    { date: "2026-12-02", checkedAt: "2026-12-02T14:00:00.000Z" },
  ]);
});

test("checks reset the next Eastern day and the list item stays", () => {
  const yesterday = viewChecklist(lists, "alice", stock, "2026-12-01");
  assert.equal(yesterday[0].checkedAt, "2026-12-01T15:00:00.000Z");
  assert.equal(yesterday[0].name, "Fireblock Foam");

  const today = viewChecklist(lists, "alice", stock, "2026-12-02");
  assert.equal(today[0].checkedAt, null);
  assert.equal(today[0].id, "a1");
  assert.equal(today[0].name, "Fireblock Foam");

  const checked = toggleChecklistEntry(
    lists,
    "a1",
    "alice",
    "2026-12-02",
    "2026-12-02T18:05:00.000Z"
  );
  const after = viewChecklist(checked, "alice", stock, "2026-12-02");
  assert.equal(after[0].checkedAt, "2026-12-02T18:05:00.000Z");
  const nextDay = viewChecklist(checked, "alice", stock, "2026-12-03");
  assert.equal(nextDay[0].checkedAt, null);
  assert.equal(nextDay[0].name, "Fireblock Foam");
});

test("a deleted stock item keeps its name and drops the photo", () => {
  const deleted = entry({
    id: "a2",
    userId: "alice",
    stockItemId: "missing",
    name: "LED BR30",
    photo: "data:image/png;base64,should-not-show",
  });
  const view = viewChecklist([deleted], "alice", stock, "2026-12-02");
  assert.equal(view[0].name, "LED BR30");
  assert.equal(view[0].photo, null);
  assert.equal(view[0].custom, false);
});

test("custom tasks can be added without a photo and stay personal", () => {
  const added = addCustomChecklistEntry(lists, "alice", "Lock the gate", null, "a3", "2026-12-02T19:00:00.000Z");
  const view = viewChecklist(added, "alice", stock, "2026-12-02");
  assert.equal(view.at(-1)?.name, "Lock the gate");
  assert.equal(view.at(-1)?.photo, null);
  assert.equal(view.at(-1)?.custom, true);
  assert.equal(viewChecklist(added, "bob", stock, "2026-12-02").length, 1);
});

test("adding a stock row does not copy a quantity and skips duplicates", () => {
  const once = addStockChecklistEntry(
    [],
    "alice",
    { id: "foam", name: "Fireblock Foam", photo: "data:image/png;base64,aaa" },
    "a1",
    "2026-12-02T12:00:00.000Z"
  );
  assert.equal(once[0].photo, null);
  assert.equal("quantity" in once[0], false);
  const twice = addStockChecklistEntry(
    once,
    "alice",
    { id: "foam", name: "Fireblock Foam" },
    "a2",
    "2026-12-02T13:00:00.000Z"
  );
  assert.equal(twice.length, 1);
});
