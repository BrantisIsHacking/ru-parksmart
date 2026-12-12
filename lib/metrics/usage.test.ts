import { describe, expect, it } from "vitest";
import type { MetricEvent } from "../types";
import { campusDay, summarizeUsage, USAGE_DAYS } from "./usage";

const NOW = new Date("2026-12-12T17:00:00Z"); // noon on campus
const ev = (reporter: string, createdAt: string, type: MetricEvent["type"] = "visit"): MetricEvent => ({ type, reporter, createdAt });

describe("summarizeUsage", () => {
  it("counts each user once per window, however much they did", () => {
    const u = summarizeUsage(
      [
        ev("a", "2026-12-12T15:00:00Z"),
        ev("a", "2026-12-12T16:00:00Z", "chat_message"),
        ev("b", "2026-12-06T15:00:00Z"), // 7th day back, counting today
        ev("c", "2026-12-05T15:00:00Z"), // just outside 7 days
        ev("d", "2026-10-01T15:00:00Z"),
      ],
      NOW,
    );
    expect(u).toMatchObject({ totalUsers: 4, activeToday: 1, active7: 2, active30: 3 });
  });

  it("counts a user as returning only after a second day", () => {
    const u = summarizeUsage(
      [ev("a", "2026-12-10T15:00:00Z"), ev("a", "2026-12-12T15:00:00Z"), ev("b", "2026-12-12T15:00:00Z"), ev("b", "2026-12-12T16:00:00Z")],
      NOW,
    );
    expect(u.returning).toBe(1);
  });

  it("lists every day up to today, with first-time users", () => {
    const u = summarizeUsage([ev("a", "2026-12-11T15:00:00Z"), ev("a", "2026-12-12T15:00:00Z"), ev("b", "2026-12-12T15:00:00Z")], NOW);
    expect(u.daily).toHaveLength(USAGE_DAYS);
    expect(u.daily[0].date).toBe("2026-11-29");
    expect(u.daily.slice(-3)).toEqual([
      { date: "2026-12-10", users: 0, newUsers: 0 },
      { date: "2026-12-11", users: 1, newUsers: 1 },
      { date: "2026-12-12", users: 2, newUsers: 1 },
    ]);
  });

  it("uses campus days, not UTC days", () => {
    expect(campusDay(new Date("2026-12-13T03:00:00Z"))).toBe("2026-12-12");
    expect(summarizeUsage([ev("a", "2026-12-13T03:00:00Z")], new Date("2026-12-13T04:00:00Z")).activeToday).toBe(1);
  });

  it("counts people per feature, not uses", () => {
    const at = "2026-12-12T15:00:00Z";
    const u = summarizeUsage([ev("a", at, "chat_message"), ev("a", at, "chat_message"), ev("b", at, "chat_message"), ev("b", at, "report")], NOW);
    expect(Object.fromEntries(u.features.map((f) => [f.key, f.users]))).toEqual({ plan: 0, ask: 2, report: 1, import: 0 });
  });

  it("handles no events", () => {
    expect(summarizeUsage([], NOW)).toMatchObject({ totalUsers: 0, activeToday: 0, returning: 0 });
  });
});
