// Who uses the app and how often, from the same event log as the other pilot metrics.
// A "user" is one scrambled id: one browser, or one Google account on any number of devices.
import { campusParts } from "../time";
import type { MetricEvent } from "../types";

/** Days shown in the daily chart. */
export const USAGE_DAYS = 14;

export interface UsageSummary {
  totalUsers: number;
  /** Distinct users active today, and in the last 7 and 30 campus days (today included). */
  activeToday: number;
  active7: number;
  active30: number;
  /** Users active on two or more different days. */
  returning: number;
  /** Oldest first, ending today; days nobody came are included as 0. */
  daily: { date: string; users: number; newUsers: number }[];
  /** How many users ever did each thing. */
  features: { key: "plan" | "ask" | "report" | "import"; users: number }[];
}

/** Campus-local calendar day, "YYYY-MM-DD". */
export function campusDay(d: Date): string {
  const p = campusParts(d);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** The `n` campus days ending on `now`'s, oldest first. Calendar arithmetic, so DST can't skip a day. */
function lastDays(now: Date, n: number): string[] {
  const { year, month, day } = campusParts(now);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(year, month - 1, day - (n - 1 - i))).toISOString().slice(0, 10));
}

export function summarizeUsage(events: MetricEvent[], now = new Date()): UsageSummary {
  const daysByUser = new Map<string, Set<string>>();
  for (const e of events) {
    const days = daysByUser.get(e.reporter) ?? new Set<string>();
    days.add(campusDay(new Date(e.createdAt)));
    daysByUser.set(e.reporter, days);
  }
  const users = [...daysByUser.values()].map((days) => ({ days, first: [...days].sort()[0] }));
  const activeIn = (n: number) => {
    const window = lastDays(now, n);
    return users.filter((u) => window.some((d) => u.days.has(d))).length;
  };
  const usersWho = (type: MetricEvent["type"]) => new Set(events.filter((e) => e.type === type).map((e) => e.reporter)).size;

  return {
    totalUsers: users.length,
    activeToday: activeIn(1),
    active7: activeIn(7),
    active30: activeIn(30),
    returning: users.filter((u) => u.days.size >= 2).length,
    daily: lastDays(now, USAGE_DAYS).map((date) => ({
      date,
      users: users.filter((u) => u.days.has(date)).length,
      newUsers: users.filter((u) => u.first === date).length,
    })),
    features: [
      { key: "plan", users: usersWho("decision") },
      { key: "ask", users: usersWho("chat_message") },
      { key: "report", users: usersWho("report") },
      { key: "import", users: usersWho("schedule_import") },
    ],
  };
}
