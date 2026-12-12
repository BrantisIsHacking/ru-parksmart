import { describe, expect, it } from "vitest";
import { EMPTY_PROFILE, MAX_CLASSES, sanitizeProfile } from "./profileSchema";

const cls = { course: "Linear Optimization", building: "Tillett Hall", buildingId: "b1", buildingCode: "TIL", room: "254", campus: "livingston", days: [1, 3], start: "10:20", end: "11:40" };
const base = { ...EMPTY_PROFILE, permitId: "commuter-livingston", commuteMin: 25, homeZip: "08817", classes: [cls], lastLotId: "LIV-105", decisions: 4, ratedSatisfaction: true };

describe("sanitizeProfile", () => {
  it("keeps a valid profile as is", () => {
    expect(sanitizeProfile(base)).toEqual(base);
  });

  it("rejects anything that isn't a profile object", () => {
    expect(sanitizeProfile(null)).toBeNull();
    expect(sanitizeProfile("x")).toBeNull();
    expect(sanitizeProfile([])).toBeNull();
  });

  it("rejects an unknown permit, accepts a known primary+secondary pair, and allows no permit", () => {
    expect(sanitizeProfile({ ...base, permitId: "vip-parking" })).toBeNull();
    expect(sanitizeProfile({ ...base, permitId: "commuter-livingston+nope" })).toBeNull();
    expect(sanitizeProfile({ ...base, permitId: "commuter-livingston+secondary-busch" })?.permitId).toBe("commuter-livingston+secondary-busch");
    expect(sanitizeProfile({ ...base, permitId: null })?.permitId).toBeNull();
  });

  it("drops a drive time outside 1-180 minutes", () => {
    expect(sanitizeProfile({ ...base, commuteMin: 0 })?.commuteMin).toBeNull();
    expect(sanitizeProfile({ ...base, commuteMin: 500 })?.commuteMin).toBeNull();
    expect(sanitizeProfile({ ...base, commuteMin: "20" })?.commuteMin).toBeNull();
    expect(sanitizeProfile({ ...base, homeZip: "12 Main St, Edison" })?.homeZip).toBeNull();
  });

  it(`keeps at most ${MAX_CLASSES} classes and drops broken ones`, () => {
    const many = Array.from({ length: 50 }, () => cls);
    expect(sanitizeProfile({ ...base, classes: many })?.classes).toHaveLength(MAX_CLASSES);
    const broken = [{ ...cls, building: "" }, { ...cls, start: "25:99" }, { ...cls, days: [9] }, { ...cls, days: [] }, "nope", cls];
    expect(sanitizeProfile({ ...base, classes: broken })?.classes).toEqual([cls]);
  });

  it("caps long strings and strips unknown fields", () => {
    const p = sanitizeProfile({ ...base, extra: "x", classes: [{ ...cls, course: "A".repeat(500), sneaky: 1 }] })!;
    expect(p.classes[0].course).toHaveLength(120);
    expect("extra" in p).toBe(false);
    expect("sneaky" in p.classes[0]).toBe(false);
  });

  it("ignores a bad campus or review list instead of rejecting the class", () => {
    const p = sanitizeProfile({ ...base, classes: [{ ...cls, campus: "mars", needsReview: ["room", "evil"] }] })!;
    expect(p.classes[0].campus).toBeNull();
    expect(p.classes[0].needsReview).toEqual(["room"]);
  });
});
