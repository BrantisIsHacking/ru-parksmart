import { describe, expect, it } from "vitest";
import { chatSuggestions, GENERIC_SUGGESTIONS, nextClass } from "./chatSuggestions";
import type { ClassEntry } from "./types";

const cls = (building: string, days: number[], start: string, extra: Partial<ClassEntry> = {}): ClassEntry => ({
  building,
  days,
  start,
  ...extra,
});

// Monday Nov 30 2026, 9:00 AM local time
const MON_9AM = new Date(2026, 10, 30, 9, 0);

describe("nextClass", () => {
  it("returns null with no classes", () => {
    expect(nextClass([], MON_9AM)).toBeNull();
  });

  it("picks the soonest class later today", () => {
    const n = nextClass([cls("Hill Center", [1, 3], "14:00"), cls("Tillett Hall", [1, 3], "11:00")], MON_9AM);
    expect(n?.cls.building).toBe("Tillett Hall");
    expect(n?.daysAhead).toBe(0);
  });

  it("rolls over to tomorrow when today's classes already started", () => {
    const n = nextClass([cls("Beck Hall", [1], "08:00"), cls("Hill Center", [2], "10:20")], MON_9AM);
    expect(n?.cls.building).toBe("Hill Center");
    expect(n?.daysAhead).toBe(1);
  });

  it("wraps around the week", () => {
    const n = nextClass([cls("Beck Hall", [1], "08:00")], MON_9AM);
    expect(n?.daysAhead).toBe(7);
  });
});

describe("chatSuggestions", () => {
  it("falls back to the generic questions without a schedule", () => {
    expect(chatSuggestions([], MON_9AM, false)).toEqual(GENERIC_SUGGESTIONS);
  });

  it("writes questions around the next class", () => {
    const s = chatSuggestions([cls("Hill Center", [1, 3], "14:00", { course: "Data Structures" })], MON_9AM, true);
    expect(s).toEqual([
      "Where should I park for my 2:00 PM Data Structures class in Hill Center today?",
      "How full will the lots near Hill Center be today around 1:45 PM?",
      "Should I park and take the bus to Hill Center today instead?",
    ]);
  });

  it("names the weekday when the class is more than a day away", () => {
    const s = chatSuggestions([cls("Beck Hall", [4], "10:20")], MON_9AM, false);
    expect(s[0]).toBe("Where should I park for my 10:20 AM class in Beck Hall on Thursday?");
    expect(s[2]).toBe("Which permits let me park near Beck Hall?");
  });
});
