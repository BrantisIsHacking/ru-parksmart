// Validation for profiles saved to a student's account. The server stores only what
// passes here, so a modified client can't write junk or oversized data.
import zipsJson from "@/data/zips.json";
import { ACTIVE_RULES, lotById } from "./data";
import type { Campus, ClassEntry, ClassReviewField, Profile } from "./types";

export const MAX_CLASSES = 20;
const MAX_TEXT = 120;
const CAMPUSES: Campus[] = ["livingston", "busch", "college_ave", "cook_douglass"];
const REVIEW_FIELDS: ClassReviewField[] = ["course", "building", "room", "days", "time"];
const PERMIT_IDS = new Set(ACTIVE_RULES.permits.map((p) => p.id));
const ZIPS = new Set(zipsJson.zips.map((z) => z[0]));
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export { EMPTY_PROFILE } from "./profileDefaults";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.slice(0, MAX_TEXT) : undefined);

function sanitizeClass(raw: unknown): ClassEntry | null {
  if (!isObject(raw)) return null;
  const building = text(raw.building);
  const start = typeof raw.start === "string" && HHMM.test(raw.start) ? raw.start : null;
  const days = Array.isArray(raw.days) ? [...new Set(raw.days)].filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  if (!building || !start || !days.length || days.length !== (raw.days as unknown[]).length) return null;
  const c: ClassEntry = { building, days, start };
  const course = text(raw.course);
  if (course) c.course = course;
  const courseNumber = text(raw.courseNumber);
  if (courseNumber) c.courseNumber = courseNumber;
  const section = text(raw.section);
  if (section) c.section = section;
  if ("buildingId" in raw) c.buildingId = text(raw.buildingId) ?? null;
  if ("buildingCode" in raw) c.buildingCode = text(raw.buildingCode) ?? null;
  if ("room" in raw) c.room = text(raw.room) ?? null;
  if ("campus" in raw) c.campus = CAMPUSES.includes(raw.campus as Campus) ? (raw.campus as Campus) : null;
  if ("end" in raw) c.end = typeof raw.end === "string" && HHMM.test(raw.end) ? raw.end : null;
  if (Array.isArray(raw.needsReview)) c.needsReview = raw.needsReview.filter((f): f is ClassReviewField => REVIEW_FIELDS.includes(f as ClassReviewField));
  return c;
}

/** A clean copy of a profile, or null when it can't be one (not an object, unknown permit). */
export function sanitizeProfile(raw: unknown): Profile | null {
  if (!isObject(raw)) return null;
  let permitId: string | null = null;
  if (raw.permitId !== null && raw.permitId !== undefined) {
    if (typeof raw.permitId !== "string") return null;
    const parts = raw.permitId.split("+");
    if (parts.length > 2 || !parts.every((p) => PERMIT_IDS.has(p))) return null;
    permitId = raw.permitId;
  }
  const commute = raw.commuteMin;
  const commuteMin = typeof commute === "number" && Number.isFinite(commute) && commute >= 1 && commute <= 180 ? Math.round(commute) : null;
  const classes = (Array.isArray(raw.classes) ? raw.classes : [])
    .map(sanitizeClass)
    .filter((c): c is ClassEntry => c !== null)
    .slice(0, MAX_CLASSES);
  const lastLotId = typeof raw.lastLotId === "string" && lotById(raw.lastLotId) ? raw.lastLotId : null;
  const decisions = typeof raw.decisions === "number" && Number.isInteger(raw.decisions) && raw.decisions >= 0 ? Math.min(raw.decisions, 1_000_000) : 0;
  const homeZip = typeof raw.homeZip === "string" && ZIPS.has(raw.homeZip) ? raw.homeZip : null;
  return { permitId, commuteMin, homeZip, classes, lastLotId, decisions, ratedSatisfaction: raw.ratedSatisfaction === true };
}
