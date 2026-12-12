import { describe, expect, it } from "vitest";
import zips from "@/data/zips.json";
import { searchZips, zipLabel, type ZipRow } from "./zips";

const ROWS = zips.zips as unknown as ZipRow[];

describe("searchZips", () => {
  it("finds a ZIP by its digits", () => {
    expect(searchZips(ROWS, "08817").map(zipLabel)).toEqual(["Edison, NJ 08817"]);
  });
  it("finds a town's ZIPs by name, in any case, with or without the state", () => {
    const found = searchZips(ROWS, "edison").map((r) => r[0]);
    expect(found).toEqual(expect.arrayContaining(["08817", "08820", "08837"]));
    expect(searchZips(ROWS, "Edison, NJ").map((r) => r[0])).toEqual(expect.arrayContaining(["08817"]));
  });
  it("puts names that start with the text before ones that contain it", () => {
    expect(searchZips(ROWS, "brunswick", 6).some((r) => r[1].includes("New Brunswick"))).toBe(true);
    expect(searchZips(ROWS, "new bru")[0][1]).toBe("New Brunswick");
  });
  it("waits for two characters and caps the list", () => {
    expect(searchZips(ROWS, "e")).toEqual([]);
    expect(searchZips(ROWS, "08")).toHaveLength(6);
  });
});
