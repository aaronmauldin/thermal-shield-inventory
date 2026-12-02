import assert from "node:assert/strict";
import test from "node:test";
import {
  applyPaidUnitCost,
  paidUnitCost,
  priceMaterials,
  receiveTotal,
} from "./material-cost";

test("a blank price does not change unit cost, and a typed price replaces it", () => {
  assert.equal(paidUnitCost(""), undefined);
  assert.equal(paidUnitCost(null), undefined);
  assert.equal(paidUnitCost(undefined), undefined);
  assert.equal(applyPaidUnitCost(4, undefined), 4);
  assert.equal(applyPaidUnitCost(4, paidUnitCost("2.5")), 2.5);
  assert.equal(applyPaidUnitCost(4, paidUnitCost(0)), 0);
  assert.equal(receiveTotal(2.5, 6), 15);
  assert.throws(() => paidUnitCost("free"), /0 or more/);
});

test("material cost is quantity times unit cost, and a zero cost stays incomplete", () => {
  const priced = priceMaterials(
    [
      { itemId: "caulk", itemName: "Demo caulk", quantity: 4, unit: "tubes" },
      { itemId: "foam", itemName: "Demo foam", quantity: 2, unit: "cans" },
      { itemId: "missing", itemName: "Gone item", quantity: 3, unit: "bags" },
    ],
    new Map<string, number>([
      ["caulk", 2.5],
      ["foam", 0],
    ])
  );

  assert.equal(priced.lines[0].complete, true);
  assert.equal(priced.lines[0].amount, 10);
  assert.equal(priced.lines[1].complete, false);
  assert.equal(priced.lines[1].amount, null);
  assert.equal(priced.lines[2].complete, false);
  assert.equal(priced.knownTotal, 10);
  assert.deepEqual(priced.missingNames, ["Demo foam", "Gone item"]);
});
