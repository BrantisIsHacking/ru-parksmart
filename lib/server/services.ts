import "server-only";
// Shared server operations used by both the API routes and Gemini's tools,
// so the assistant and the app UI always give the same answer.
import { COUNT_MAX_AGE_MIN, estimateLot, OUTCOME_MAX_AGE_MIN, REPORT_MAX_AGE_MIN } from "../congestion/estimator";
import { LOTS, lotById } from "../data";
import { resolvePlace, type DestinationPoint } from "../places";
import { planTrip, type TripPlan } from "../planner/parkOrRide";
import { campusParts, campusTimeOnDay, parseHHMM } from "../time";
import type { ClassEntry, LotEstimate } from "../types";
import { getBaselines } from "./baselines";
import { getStore } from "./store";
import { driveTimes } from "./traffic";

export async function estimatesFor(forTime: Date, now = new Date()): Promise<Map<string, LotEstimate>> {
  const since = new Date(Math.min(forTime.getTime(), now.getTime()) - REPORT_MAX_AGE_MIN * 60_000);
  const countsSince = new Date(Math.min(forTime.getTime(), now.getTime()) - COUNT_MAX_AGE_MIN * 60_000);
  const outcomesSince = new Date(Math.min(forTime.getTime(), now.getTime()) - OUTCOME_MAX_AGE_MIN * 60_000);
  const store = getStore();
  const [reports, counts, outcomes, baselines] = await Promise.all([
    store.reportsSince(since.toISOString()),
    store.countsSince(countsSince.toISOString()),
    store.outcomesSince(outcomesSince.toISOString()),
    getBaselines(),
  ]);
  return new Map(LOTS.map((lot) => [lot.id, estimateLot({ lot, forTime, now, reports, counts, outcomes, baselines })]));
}

/**
 * Accepts "HH:MM" (campus time), "10:30 AM", or an ISO timestamp. Missing → now.
 * A clock time more than an hour in the past means that time tomorrow
 * ("arrive by 11:00" asked at 11 PM is about tomorrow morning).
 */
export function resolveTime(input: string | undefined | null, now = new Date()): Date {
  if (!input) return now;
  const s = input.trim();
  const upcoming = (minutes: number) => {
    const today = campusTimeOnDay(now, minutes);
    return today.getTime() < now.getTime() - 60 * 60_000
      ? campusTimeOnDay(new Date(now.getTime() + 24 * 60 * 60_000), minutes)
      : today;
  };
  const ampm = /^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/i.exec(s);
  if (ampm) {
    let h = Number(ampm[1]) % 12;
    if (ampm[3].toLowerCase() === "p") h += 12;
    return upcoming(h * 60 + Number(ampm[2] ?? 0));
  }
  if (/^\d{1,2}:\d{2}$/.test(s)) return upcoming(parseHHMM(s));
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new Error(`Could not read time "${input}". Use HH:MM (24h) or ISO.`);
  return d;
}

/** Next class today at or after now (campus time), with a small grace period. */
export function nextClassToday(classes: ClassEntry[], now = new Date()): (ClassEntry & { startsAt: Date }) | null {
  const { weekday, minutes } = campusParts(now);
  const upcoming = classes
    .filter((c) => c.days.includes(weekday))
    .map((c) => ({ ...c, startMin: parseHHMM(c.start) }))
    .filter((c) => c.startMin >= minutes - 5)
    .sort((a, b) => a.startMin - b.startMin)[0];
  if (!upcoming) return null;
  const { startMin, ...entry } = upcoming;
  return { ...entry, startsAt: campusTimeOnDay(now, startMin) };
}

export interface Recommendation {
  plan: TripPlan;
  /** When to leave home, from the drive with traffic, or else the drive time the student typed. */
  leaveBy: string | null;
}

export async function recommend(opts: {
  permitId: string;
  /** Building name or code. Ignored when destinationPoint is given. */
  destination?: string | null;
  /** A point picked on the map. */
  destinationPoint?: DestinationPoint | null;
  arriveBy: Date;
  commuteMin?: number | null;
  homeZip?: string | null;
  now?: Date;
}): Promise<Recommendation> {
  const place = resolvePlace(opts.destination, opts.destinationPoint);
  const now = opts.now ?? new Date();
  // Estimate congestion for roughly when the student will be parking.
  const parkingTime = new Date(Math.max(now.getTime(), opts.arriveBy.getTime() - 15 * 60_000));
  const estimates = await estimatesFor(parkingTime, now);
  const input = { permitId: opts.permitId, destination: place, arriveBy: opts.arriveBy, estimates };
  let plan = planTrip(input);
  if (opts.homeZip && plan.recommended) {
    // Look up only the campuses this plan could send them to, then rank again with the drive included.
    const campuses = [...new Set([plan.recommended, ...plan.alternatives].map((o) => lotById(o.lotId)!.campus))].sort();
    const drives = await driveTimes(opts.homeZip, campuses, new Date(plan.recommended.parkBy), now);
    if (drives) plan = planTrip({ ...input, drives });
  }
  const driveMin = plan.recommended?.drive?.min ?? opts.commuteMin;
  const leaveBy =
    plan.recommended && driveMin ? new Date(new Date(plan.recommended.parkBy).getTime() - driveMin * 60_000).toISOString() : null;
  return { plan, leaveBy };
}
