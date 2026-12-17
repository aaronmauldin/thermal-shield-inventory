import assert from "node:assert/strict";
import test from "node:test";
import {
  selectEmptyMessage,
  splitJobMaterialLists,
  usedEmptyMessage,
} from "./job-materials";

test("used materials and materials to select stay in separate lists", () => {
  const split = splitJobMaterialLists({
    used: [
      { itemId: "caulk", itemName: "Demo caulk (sample)", unit: "tubes", quantity: 3 },
      { itemId: "foam", itemName: "Demo foam (sample)", unit: "cans", quantity: 1 },
    ],
    onTruck: [
      { itemId: "foam", itemName: "Demo foam (sample)", unit: "cans", quantity: 5 },
      { itemId: "tape", itemName: "Demo tape (sample)", unit: "rolls", quantity: 2 },
    ],
  });

  assert.deepEqual(
    split.usedOnJob.map((line) => line.itemId),
    ["caulk", "foam"]
  );
  assert.deepEqual(
    split.toSelect.map((line) => line.itemId),
    ["tape"]
  );
  assert.equal(usedEmptyMessage(split.usedOnJob.length), null);
  assert.equal(selectEmptyMessage({ selectableCount: 1, usedStillOnTruck: true }), null);
});

test("a zero count on the truck is not selectable, and an empty job has no used lines", () => {
  const split = splitJobMaterialLists({
    used: [],
    onTruck: [
      { itemId: "caulk", itemName: "Demo caulk (sample)", unit: "tubes", quantity: 0 },
      { itemId: "foam", itemName: "Demo foam (sample)", unit: "cans", quantity: 5 },
      { itemId: "bags", itemName: "Insulation bags", unit: "bags", quantity: 8 },
    ],
  });

  assert.deepEqual(split.usedOnJob, []);
  assert.deepEqual(
    split.toSelect.map((line) => line.itemId),
    ["foam"]
  );
  assert.equal(usedEmptyMessage(0), "Nothing used on this job yet.");
  assert.equal(
    selectEmptyMessage({ selectableCount: 0, usedStillOnTruck: false }),
    "Nothing left on the truck to add."
  );
  assert.match(
    selectEmptyMessage({ selectableCount: 0, usedStillOnTruck: true }) || "",
    /Raise a used quantity/
  );
});
