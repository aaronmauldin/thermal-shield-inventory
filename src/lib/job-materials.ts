export type JobMaterialLine = {
  itemId: string;
  itemName: string;
  unit: string;
  quantity: number;
};

/** Bags stay on the bag tally, not in these two lists. */
export function isBagMaterialLine(item: { unit: string; itemName: string }): boolean {
  return /bag/i.test(item.unit) || /bag/i.test(item.itemName) || /insul/i.test(item.itemName);
}

/**
 * Used lines are what is already logged on the job.
 * Selectable lines are truck materials with a count above 0 that are not
 * already on the job. A zero count stays off the picker. Something already
 * used is adjusted on the used line, even when the truck still has some left.
 */
export function splitJobMaterialLists<T extends JobMaterialLine, U extends JobMaterialLine>(input: {
  used: readonly T[];
  onTruck: readonly U[];
}): { usedOnJob: T[]; toSelect: U[] } {
  const usedOnJob = input.used.filter(
    (item) => Number(item.quantity) > 0 && !isBagMaterialLine(item)
  );
  const usedIds = new Set(usedOnJob.map((item) => item.itemId));
  const toSelect = input.onTruck.filter(
    (item) =>
      Number(item.quantity) > 0 && !isBagMaterialLine(item) && !usedIds.has(item.itemId)
  );
  return { usedOnJob, toSelect };
}

export function usedEmptyMessage(usedCount: number): string | null {
  return usedCount > 0 ? null : "Nothing used on this job yet.";
}

export function selectEmptyMessage(input: {
  selectableCount: number;
  usedStillOnTruck: boolean;
}): string | null {
  if (input.selectableCount > 0) return null;
  if (input.usedStillOnTruck) {
    return "Nothing new to add. Raise a used quantity above to take more of what's already on this job.";
  }
  return "Nothing left on the truck to add.";
}
