import { describe, expect, it } from "vitest";
import { sharpest } from "../strip/player/castModel";

describe("a person's picture", () => {
  it("keeps only the two sharpest sizes, so faces don't smear a few steps away", () => {
    expect(sharpest([2048, 1024, 512, 256])).toEqual([2048, 1024]);
    expect(sharpest([1024])).toEqual([1024]);
    expect(sharpest(undefined)).toEqual([]);
  });
});
