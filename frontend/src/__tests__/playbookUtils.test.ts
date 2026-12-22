import { describe, expect, it } from "vitest";

import {
  calculateProgressPercent,
  formatUtcTimestamp,
  moveItem,
} from "../domain/playbookUtils";

describe("playbookUtils", () => {
  it("calculates clamped progress percentages", () => {
    expect(calculateProgressPercent(0, 0)).toBe(0);
    expect(calculateProgressPercent(1, 3)).toBe(33);
    expect(calculateProgressPercent(5, 3)).toBe(100);
    expect(calculateProgressPercent(-2, 3)).toBe(0);
  });

  it("moves array items immutably and ignores out-of-bounds moves", () => {
    const original = ["a", "b", "c"];
    expect(moveItem(original, 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveItem(original, 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveItem(original, 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveItem(original, 2, 1)).toEqual(["a", "b", "c"]);
    // Original array must stay unchanged.
    expect(original).toEqual(["a", "b", "c"]);
  });

  it("formats naive SQLite UTC timestamps, zoned timestamps, and invalid input safely", () => {
    expect(formatUtcTimestamp("")).toBe("");
    expect(formatUtcTimestamp("not-a-date")).toBe("not-a-date");

    const naiveFormatted = formatUtcTimestamp("2026-12-22T16:28:34.822449");
    const zonedFormatted = formatUtcTimestamp("2026-12-22T16:28:34.822449Z");
    expect(naiveFormatted).toBe(zonedFormatted);
  });
});
