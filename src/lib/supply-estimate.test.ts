import assert from "node:assert/strict";
import test from "node:test";
import { estimateJobsFromTemplates, type JobberJob } from "./jobber";
import type { InventoryItem, LineItemTemplate } from "./types";

const item = {
  id: "batts",
  name: "R-38 Batts",
  category: "insulation",
  quantity: 2,
  unit: "bags",
  unitCost: 0,
  lowStockThreshold: 8,
  location: "Bay",
  notes: "",
  updatedAt: "2026-01-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
  lastAlertSentAt: null,
} satisfies InventoryItem;

const template = {
  id: "t1",
  name: "Attic",
  notes: "",
  materials: [
    {
      itemId: "batts",
      itemName: "R-38 Batts",
      unit: "bags",
      calcMode: "per_line",
      quantity: 12,
      coverageSqft: 0,
    },
  ],
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
} satisfies LineItemTemplate;

const jobs: JobberJob[] = [
  {
    id: "job",
    jobNumber: 1,
    title: "Smith",
    jobStatus: "upcoming",
    startAt: null,
    address: "",
    lineItems: [{ id: "line", name: "Attic", quantity: 1, description: "" }],
  },
];

test("upcoming shortfall stays physical and shows on-order beside it", () => {
  const [job] = estimateJobsFromTemplates(jobs, [template], [item], new Map([["batts", 12]]));
  const row = job.materials[0];
  assert.equal(row.quantity, 12);
  assert.equal(row.stockOnHand, 2);
  assert.equal(row.shortfall, 10);
  assert.equal(row.onOrder, 12);
});

test("no orders leaves shortfall math unchanged", () => {
  const [job] = estimateJobsFromTemplates(jobs, [template], [item]);
  const row = job.materials[0];
  assert.equal(row.shortfall, 10);
  assert.equal(row.onOrder, 0);
});
