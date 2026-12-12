import "server-only";
// Drive times with traffic, from a student's ZIP code to each campus (TomTom Routing API).
// TomTom sees a ZIP's center point and a campus, from our server: nothing about the student.
// Anything going wrong returns null, and the plan uses the typed drive time instead.
import zipsJson from "@/data/zips.json";
import { LOTS } from "../data";
import { campusDay } from "../metrics/usage";
import type { Campus, DriveTime, LatLng } from "../types";
import type { ZipRow } from "../zips";

const ZIPS = new Map((zipsJson.zips as unknown as ZipRow[]).map((z) => [z[0], z]));

/** TomTom's free plan is 20,000 requests a month; 600 a day can't reach it. */
export const MAX_CALLS_PER_DAY = 600;
/** Parking sooner than this: use the roads as they are now. Later: TomTom's forecast for that time. */
const LIVE_WINDOW_MS = 90 * 60_000;
const LIVE_TTL_MS = 5 * 60_000;
const FORECAST_TTL_MS = 60 * 60_000;
const FORECAST_STEP_MS = 15 * 60_000;
/** A slow lookup must not hold up the plan. */
const TIMEOUT_MS = 2500;
/** After an error (bad key, over quota, outage), stop asking for a while. */
const PAUSE_MS = 5 * 60_000;
const MAX_CACHE = 2000;

/** Middle of each campus's lots: close enough for a drive that starts towns away. */
const CAMPUS_CENTER = (campus: Campus): LatLng => {
  const lots = LOTS.filter((l) => l.campus === campus);
  const mean = (f: (c: LatLng) => number) => lots.reduce((sum, l) => sum + f(l.center), 0) / lots.length;
  return { lat: mean((c) => c.lat), lng: mean((c) => c.lng) };
};

const cache = new Map<string, { until: number; value: Promise<DriveTime> }>();
let calls = { day: "", count: 0 };
let pausedUntil = 0;

async function lookUp(url: string, live: boolean): Promise<DriveTime> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  // The URL holds the key, so errors only ever mention the status.
  if (!res.ok) throw new Error(`TomTom answered ${res.status}`);
  const data = (await res.json()) as { routes?: { summary?: { travelTimeInSeconds?: number; noTrafficTravelTimeInSeconds?: number } }[] };
  const s = data.routes?.[0]?.summary;
  if (!s || !(Number(s.travelTimeInSeconds) > 0)) throw new Error("TomTom sent no travel time");
  const min = Math.max(1, Math.round(s.travelTimeInSeconds! / 60));
  const clear = Number(s.noTrafficTravelTimeInSeconds);
  return { min, trafficMin: clear > 0 ? Math.max(0, min - Math.round(clear / 60)) : 0, live };
}

/**
 * Drive time to each campus, or null if any can't be had: comparing lots needs all of them.
 * `parkAt` is when the student should be parked.
 */
export async function driveTimes(zip: string, campuses: Campus[], parkAt: Date, now = new Date()): Promise<Map<Campus, DriveTime> | null> {
  const key = process.env.TOMTOM_API_KEY;
  const from = ZIPS.get(zip);
  if (!key || !from || !campuses.length || now.getTime() < pausedUntil) return null;

  const live = parkAt.getTime() - now.getTime() < LIVE_WINDOW_MS;
  const arriveAt = new Date(Math.floor(parkAt.getTime() / FORECAST_STEP_MS) * FORECAST_STEP_MS).toISOString();
  const get = (campus: Campus): Promise<DriveTime> => {
    const id = `${zip}:${campus}:${live ? "now" : arriveAt}`;
    const hit = cache.get(id);
    if (hit && hit.until > now.getTime()) return hit.value;

    const today = campusDay(now);
    if (calls.day !== today) calls = { day: today, count: 0 };
    if (calls.count >= MAX_CALLS_PER_DAY) return Promise.reject(new Error("daily traffic limit reached"));
    calls.count++;

    const to = CAMPUS_CENTER(campus);
    const params = new URLSearchParams({ key, traffic: "true", computeTravelTimeFor: "all", routeRepresentation: "summaryOnly" });
    if (!live) params.set("arriveAt", arriveAt);
    const url = `https://api.tomtom.com/routing/1/calculateRoute/${from[3]},${from[4]}:${to.lat.toFixed(5)},${to.lng.toFixed(5)}/json?${params}`;
    const value = lookUp(url, live);
    if (cache.size >= MAX_CACHE) cache.clear();
    cache.set(id, { until: now.getTime() + (live ? LIVE_TTL_MS : FORECAST_TTL_MS), value });
    value.catch(() => {
      cache.delete(id);
      pausedUntil = now.getTime() + PAUSE_MS;
    });
    return value;
  };

  try {
    const times = await Promise.all(campuses.map(get));
    return new Map(campuses.map((c, i) => [c, times[i]]));
  } catch (e) {
    console.warn("[traffic] using typed drive times:", (e as Error).message);
    return null;
  }
}
