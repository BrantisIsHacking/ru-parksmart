"use client";
// Class list editor for imported and hand-entered classes. The building box autocompletes
// from the Rutgers campus map so every class points at a real building (and campus).
// Anything the schedule reader wasn't sure about is outlined and the student is asked to check it.
import { useState } from "react";
import { classTimeProblems, hasTimeProblem, resolveClassBuilding, splitLocation, suggestBuildings, suggestRooms } from "@/lib/classes";
import { CAMPUS_LABEL } from "@/lib/campus";
import { rankBuildings } from "@/lib/search";
import type { Building, ClassEntry, ClassReviewField } from "@/lib/types";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// Mon–Sat: Rutgers has a few Saturday sections.
const WEEKDAYS = [1, 2, 3, 4, 5, 6];

export const EMPTY_CLASS: ClassEntry = { building: "", buildingId: null, days: [], start: "" };

const FIELD_LABEL: Record<ClassReviewField, string> = {
  course: "course name",
  building: "building",
  room: "room",
  days: "days",
  time: "time",
};

/** Classes the student still needs to check: flagged by the reader, or a building that didn't match. */
export const needsCheck = (c: ClassEntry) => !!c.needsReview?.length || (!!c.building.trim() && !c.buildingId);

function joinAnd(parts: string[]) {
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}


const isFlagged = (c: ClassEntry, f: ClassReviewField) => !!c.needsReview?.includes(f);
/** Curb outline on a field the student should check; the label also says "Check". */
const flagged = (c: ClassEntry, f: ClassReviewField) => (isFlagged(c, f) ? "profile-flagged" : "");

/** "TIL on Busch" */
const placeLine = (b: Building) => [b.code, CAMPUS_LABEL[b.campus]].filter(Boolean).join(" on ");

function WarnIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 4l9 16H3zM12 10v4M12 17.5v.01" />
    </svg>
  );
}

/** A field label that says "Check" when the reader wasn't sure, so the outline isn't the only signal. */
function FieldLabel({ text, flag }: { text: string; flag?: boolean }) {
  return (
    <span className="profile-label">
      {text}
      {flag && (
        <span className="profile-flag">
          <WarnIcon className="h-3 w-3" />
          Check
        </span>
      )}
    </span>
  );
}

export function ClassEditor({
  classes,
  onChange,
  buildings,
}: {
  classes: ClassEntry[];
  onChange: (next: ClassEntry[]) => void;
  buildings: Building[];
}) {
  /** Apply an edit; editing a flagged field counts as checking it. */
  const set = (i: number, patch: Partial<ClassEntry>, checked: ClassReviewField[] = []) =>
    onChange(
      classes.map((c, j) => {
        if (j !== i) return c;
        const review = (c.needsReview ?? []).filter((f) => !checked.includes(f));
        return { ...c, ...patch, needsReview: review.length ? review : undefined };
      }),
    );
  const remove = (i: number) => onChange(classes.filter((_, j) => j !== i));

  const problems = classTimeProblems(classes);
  const nameOf = (i: number) => classes[i].course?.trim() || `Class ${i + 1}`;

  if (!classes.length) return null;
  return (
    <ul className="space-y-3" aria-label="Your classes">
      {classes.map((c, i) => {
        const review = c.needsReview ?? [];
        const check = needsCheck(c);
        const name = nameOf(i);
        const problem = problems[i];
        const badTime = hasTimeProblem(problem);
        const timeField = `field tabular-nums ${flagged(c, "time")}`;
        const describedBy = badTime ? `time-problem-${i}` : undefined;
        return (
          <li key={i} id={`class-${i}`} className={`panel profile-class scroll-mt-4 space-y-3 ${check ? "profile-class-check" : ""}`}>
            <div className="profile-class-head">
              <h3 className="min-w-0 truncate text-[17px] font-bold">{name}</h3>
              <button type="button" className="profile-remove" onClick={() => remove(i)} aria-label={`Remove ${name}`}>
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />
                </svg>
                Remove
              </button>
            </div>

            {check && (
              <div className="curb-note flex items-start gap-2 text-[14px]">
                <WarnIcon className="mt-0.5 h-4 w-4 flex-none" />
                <div className="space-y-2">
                  <p>
                    <span className="font-extrabold">Check this class.</span>{" "}
                    {review.length
                      ? `We couldn't read the ${joinAnd(review.map((f) => FIELD_LABEL[f]))} clearly. Fix anything that's wrong.`
                      : "We couldn't find that building. Pick it below."}
                  </p>
                  {review.length > 0 && c.buildingId && (
                    <button type="button" className="min-h-11 rounded-[6px] bg-[#2a2e33] px-4 text-[14px] font-bold text-white" onClick={() => set(i, {}, review)}>
                      Looks right
                    </button>
                  )}
                </div>
              </div>
            )}

            <label className="block space-y-1">
              <FieldLabel text="Course (optional)" flag={isFlagged(c, "course")} />
              <input
                className={`field ${flagged(c, "course")}`}
                placeholder="e.g. Linear Optimization"
                value={c.course ?? ""}
                onChange={(e) => set(i, { course: e.target.value }, ["course"])}
              />
            </label>

            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <BuildingPicker entry={c} buildings={buildings} onPick={(patch) => set(i, patch, patch.buildingId ? ["building"] : [])} />
              <label className="block space-y-1">
                <FieldLabel text="Room" flag={isFlagged(c, "room")} />
                <input
                  className={`field ${flagged(c, "room")}`}
                  placeholder="254"
                  value={c.room ?? ""}
                  onChange={(e) => set(i, { room: e.target.value.toUpperCase() || null }, ["room"])}
                />
              </label>
            </div>
            <RoomSuggestions entry={c} onPick={(room) => set(i, { room }, ["room"])} />

            <div role="group" aria-labelledby={`days-${i}`} className="space-y-1">
              <span id={`days-${i}`}>
                <FieldLabel text="Days" flag={isFlagged(c, "days")} />
              </span>
              <div className={`profile-days ${isFlagged(c, "days") ? "ring-2 ring-curb ring-offset-2 ring-offset-slab" : ""}`}>
                {WEEKDAYS.map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={c.days.includes(n)}
                    className="profile-day"
                    onClick={() => set(i, { days: c.days.includes(n) ? c.days.filter((x) => x !== n) : [...c.days, n].sort() }, ["days"])}
                  >
                    {DAYS[n]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <FieldLabel text="Starts" flag={isFlagged(c, "time")} />
                <input className={`${timeField} ${problem.conflicts.length ? "profile-invalid" : ""}`} type="time" aria-invalid={badTime} aria-describedby={describedBy} value={c.start} onChange={(e) => set(i, { start: e.target.value }, ["time"])} />
              </label>
              <label className="block space-y-1">
                <FieldLabel text="Ends (optional)" />
                <input className={`${timeField} ${badTime ? "profile-invalid" : ""}`} type="time" aria-invalid={badTime} aria-describedby={describedBy} value={c.end ?? ""} onChange={(e) => set(i, { end: e.target.value || null }, ["time"])} />
              </label>
            </div>

            {badTime && (
              <div id={`time-problem-${i}`} role="status" className="profile-error flex items-start gap-1.5 text-[14px] font-semibold">
                <WarnIcon className="mt-0.5 h-4 w-4 flex-none" />
                <div>
                  {problem.endsTooEarly && <p>A class has to end after it starts. Change the end time, or clear it.</p>}
                  {problem.conflicts.map((x) => (
                    <p key={x.index}>
                      Overlaps with {nameOf(x.index)} on {joinAnd(x.days.map((d) => DAYS[d]))}. Change the days or times, or remove one.
                    </p>
                  ))}
                </div>
              </div>
            )}

            {(!c.start || !c.days.length) && (
              <p className="text-[13px] text-muted">Add the days and start time so the plan screen knows when you need to be there.</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** "Room B209 isn't a class room in LSH. Did you mean B269?", from the Schedule of Classes room list. */
function RoomSuggestions({ entry, onPick }: { entry: ClassEntry; onPick: (room: string) => void }) {
  // Only while the room is still flagged: once the student confirms or retypes it, trust them.
  const rooms = entry.needsReview?.includes("room") ? suggestRooms(entry) : [];
  if (!rooms.length) return null;
  return (
    <div className="space-y-1.5">
      <p className="profile-error text-[13px] font-semibold">
        No classes meet in room {entry.room} of {entry.buildingCode}.
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[13px] font-semibold">Did you mean room</span>
        {rooms.map((r) => (
          <button key={r} type="button" className="profile-chip" onClick={() => onPick(r)}>
            {r}
          </button>
        ))}
      </div>
      <p className="text-[12px] text-muted">If your room really is {entry.room}, keep it: some labs and offices aren&apos;t in the course listings.</p>
    </div>
  );
}

function BuildingPicker({
  entry,
  buildings,
  onPick,
}: {
  entry: ClassEntry;
  buildings: Building[];
  onPick: (patch: Partial<ClassEntry>) => void;
}) {
  const [open, setOpen] = useState(false);
  const text = entry.building;
  const resolved = entry.buildingId ? buildings.find((b) => b.id === entry.buildingId) : undefined;
  const query = splitLocation(text).code ?? text;
  const matches = open && text.trim().length >= 2 && !resolved ? rankBuildings(buildings, query, 6) : [];
  // One-letter misreads ("LWH" for "LSH") on the same campus.
  const suggestions = !resolved && !open ? suggestBuildings(entry, buildings) : [];
  const readCode = entry.buildingCode || splitLocation(text).code;
  const unsure = !!entry.needsReview?.includes("building") || (!resolved && !!text.trim());

  const pick = (b: Building) => {
    onPick({ building: b.name, buildingId: b.id, buildingCode: b.code ?? null, campus: b.campus });
    setOpen(false);
  };

  return (
    <div className="relative min-w-0 space-y-1">
      <label className="block space-y-1">
        <FieldLabel text="Building" flag={unsure} />
        <input
          className={`field ${unsure ? "profile-flagged" : ""}`}
          placeholder="Name or code, e.g. Tillett or TIL"
          value={text}
          onChange={(e) => {
            // Typing un-picks the building until a match is chosen.
            onPick({ building: e.target.value, buildingId: null, buildingCode: null });
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            // Give a tap on a suggestion time to land, then auto-resolve exact codes like "TIL-254".
            window.setTimeout(() => setOpen(false), 150);
            if (!entry.buildingId && splitLocation(text).code && buildings.length) {
              const r = resolveClassBuilding(entry, buildings);
              if (r.buildingId && r.buildingCode === splitLocation(text).code) onPick(r);
            }
          }}
          role="combobox"
          aria-expanded={matches.length > 0}
          aria-autocomplete="list"
        />
      </label>
      {matches.length > 0 && (
        <ul className="panel absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto shadow-lg" role="listbox">
          {matches.map((b) => (
            <li key={b.id} className="border-t border-line first:border-t-0">
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="suggestion !block !py-2.5 !px-3"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(b)}
              >
                <span className="block font-semibold">{b.name}</span>
                <span className="block text-[13px] font-normal text-muted">{placeLine(b)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {resolved ? (
        <p className="flex items-center gap-1 text-[13px] font-semibold text-go">
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 flex-none" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M3 8.5l3 3 7-7" />
          </svg>
          <span className="sr-only">Found:</span>
          {placeLine(resolved)}
        </p>
      ) : (
        text.trim() &&
        !open && (
          <div className="space-y-1.5">
            <p className="profile-error text-[13px] font-semibold">
              {readCode ? `No Rutgers building has the code “${readCode}”.` : "Pick the building from the list so we can find parking near it."}
            </p>
            {suggestions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[13px] font-semibold">Did you mean</span>
                {suggestions.map((b) => (
                  <button key={b.id} type="button" className="profile-chip" onClick={() => pick(b)}>
                    {b.name} ({b.code})
                  </button>
                ))}
              </div>
            )}
            {!suggestions.length && readCode && <p className="text-[13px] text-muted">Type the building&apos;s name above and pick it from the list.</p>}
          </div>
        )
      )}
    </div>
  );
}
