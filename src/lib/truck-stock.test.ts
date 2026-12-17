import assert from "node:assert/strict";
import test from "node:test";
import {
  addToTruckLine,
  retainTruckStock,
  takeFromTruckLine,
  truckStockUnits,
} from "./truck-stock";
import type { TruckStockItem } from "./types";

const foam: TruckStockItem = {
  itemId: "foam",
  itemName: "Demo foam (sample)",
  unit: "cans",
  quantity: 4,
};
const caulk: TruckStockItem = {
  itemId: "caulk",
  itemName: "Demo caulk (sample)",
  unit: "tubes",
  quantity: 2,
};

test("using up a truck material keeps it on the truck at 0", () => {
  const used = takeFromTruckLine([foam, caulk], "caulk", 2, "Truck A");
  assert.equal(used.stock.length, 2);
  assert.deepEqual(
    used.stock.map((line) => [line.itemId, line.quantity]),
    [
      ["foam", 4],
      ["caulk", 0],
    ]
  );
  assert.equal(used.taken.quantity, 2);

  const returned = takeFromTruckLine(used.stock, "foam", 4, "Truck A");
  assert.equal(returned.stock.find((line) => line.itemId === "foam")?.quantity, 0);
  assert.equal(returned.stock.length, 2);
});

test("a zero count cannot be taken below zero", () => {
  const empty = takeFromTruckLine([caulk], "caulk", 2, "Truck A").stock;
  assert.equal(empty[0].quantity, 0);
  assert.throws(
    () => takeFromTruckLine(empty, "caulk", 1, "Truck A"),
    /Only 0 tubes of Demo caulk \(sample\) on Truck A/
  );
  assert.equal(empty[0].quantity, 0);
  assert.equal(empty.length, 1);
});

test("loading more onto a zero line raises that same line", () => {
  const empty = takeFromTruckLine([foam], "foam", 4, "Truck A").stock;
  const loaded = addToTruckLine(empty, foam, 3);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].itemId, "foam");
  assert.equal(loaded[0].quantity, 3);
});

test("zero lines stay in the list and do not change the total", () => {
  const lines = retainTruckStock([
    foam,
    { ...caulk, quantity: 0 },
    { itemId: "bad", itemName: "Bad count", unit: "bags", quantity: -3 },
  ]);
  assert.equal(lines.length, 3);
  assert.equal(lines.find((line) => line.itemId === "caulk")?.quantity, 0);
  assert.equal(lines.find((line) => line.itemId === "bad")?.quantity, 0);
  assert.equal(truckStockUnits(lines), 4);
});
