import type { ClassEntry } from "./types";

/** Shown when the student hasn't saved any classes yet. */
export const GENERIC_SUGGESTIONS = [
  "I have class in Tillett at 11. Where should I park?",
  "Can I park in the Green Lot at 5:30 PM?",
  "How full will the Yellow Lot be at 10:15?",
];

const DAY_NAME = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEK_MIN = 7 * 24 * 60;

/** "14:05" → 845 (minutes after midnight). */
function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** 845 → "2:05 PM". */
function formatTime(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** Days from today (0 = today, 1 = tomorrow) → "today" / "tomorrow" / "on Monday". */
function dayPhrase(daysAhead: number, weekday: number): string {
  if (daysAhead === 0) return "today";
  if (daysAhead === 1) return "tomorrow";
  return `on ${DAY_NAME[weekday]}`;
}

export interface NextClass {
  cls: ClassEntry;
  /** Minutes from `now` until the class starts. */
  minutesUntil: number;
  daysAhead: number;
  weekday: number;
}

/**
 * The student's next class from `now`, looking up to a week ahead.
 * A class that already started counts as "next" for the following meeting.
 */
export function nextClass(classes: ClassEntry[], now: Date): NextClass | null {
  const nowMin = now.getDay() * 1440 + now.getHours() * 60 + now.getMinutes();
  let best: NextClass | null = null;
  for (const cls of classes) {
    if (!cls.start || !cls.building) continue;
    for (const day of cls.days) {
      const at = day * 1440 + toMinutes(cls.start);
      let until = at - nowMin;
      if (until <= 0) until += WEEK_MIN;
      if (!best || until < best.minutesUntil) {
        const daysAhead = Math.floor((now.getHours() * 60 + now.getMinutes() + until) / 1440);
        best = { cls, minutesUntil: until, daysAhead, weekday: day };
      }
    }
  }
  return best;
}

/**
 * Sample questions for the Ask screen, written around the student's next class.
 * Falls back to the generic questions when there's no schedule.
 */
export function chatSuggestions(classes: ClassEntry[], now: Date, hasPermit: boolean): string[] {
  const next = nextClass(classes, now);
  if (!next) return GENERIC_SUGGESTIONS;

  const { cls, daysAhead, weekday } = next;
  const start = toMinutes(cls.start);
  const when = dayPhrase(daysAhead, weekday);
  const place = cls.building;
  const course = cls.course ? `${cls.course} ` : "";

  return [
    `Where should I park for my ${formatTime(start)} ${course}class in ${place} ${when}?`,
    `How full will the lots near ${place} be ${when} around ${formatTime(start - 15)}?`,
    hasPermit
      ? `Should I park and take the bus to ${place} ${when} instead?`
      : `Which permits let me park near ${place}?`,
  ];
}
