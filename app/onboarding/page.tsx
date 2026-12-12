"use client";
import { useEffect, useState } from "react";
import { ClassEditor, EMPTY_CLASS, needsCheck } from "@/components/ClassEditor";
import { TownPicker } from "@/components/TownPicker";
import { useBuildings } from "@/lib/client/buildings";
import { classTimeProblems, hasTimeProblem, resolveClassBuilding } from "@/lib/classes";
import { api } from "@/lib/client/identity";
import { AccountCard } from "@/components/AccountCard";
import { eraseProfile, useProfile } from "@/lib/client/profile";
import rules from "@/data/rules.v2026-fall.json";
import type { ClassEntry } from "@/lib/types";

/** Asking for a town is pointless unless the server can look up traffic (README Step 3). */
const TRAFFIC = process.env.NEXT_PUBLIC_ENABLE_TRAFFIC === "1";

type PermitRow = { id: string; label: string; kind?: string };
const PERMITS = rules.permits as PermitRow[];
/** "2026-fall" → "Fall 2026", printed on the hang tag. */
const TERM = rules.version.replace(/^(\d{4})-(\w)(\w*)$/, (_, y: string, a: string, b: string) => `${a.toUpperCase()}${b} ${y}`);
/**
 * Residents whose assigned lot depends on a second choice: College Ave residents buy a
 * Livingston or Busch option; Cook/Douglass residents are assigned by residence hall.
 */
const RESIDENT_CHOICES = [
  {
    key: "choose:college-ave",
    label: "College Ave resident",
    question: "Which parking option did you buy?",
    items: [
      { id: "resident-college-ave-livingston", label: "Livingston option" },
      { id: "resident-college-ave-busch", label: "Busch option" },
    ],
  },
  {
    key: "choose:cook-douglass",
    label: "Cook/Douglass resident",
    question: "Which residence hall do you live in?",
    items: PERMITS.filter((p) => /^resident-(cook|douglass)-/.test(p.id)).map((p) => ({ id: p.id, label: p.label.split(": ")[1] ?? p.label })),
  },
];
const choiceFor = (permit: string) => RESIDENT_CHOICES.find((c) => c.items.some((i) => i.id === permit));
const PRIMARY_GROUPS = [
  { label: "Commuter", items: PERMITS.filter((p) => p.id.startsWith("commuter-")) },
  {
    label: "Resident",
    items: [
      ...PERMITS.filter((p) => p.id === "resident-livingston" || p.id === "resident-busch"),
      ...RESIDENT_CHOICES.map((c) => ({ id: c.key, label: c.label })),
    ],
  },
  { label: "Other", items: PERMITS.filter((p) => p.kind === "other") },
];
/** Drive-time planning and secondary permits apply to commuter permits. */
const drivesIn = (primary: string) => primary.startsWith("commuter-");
const SECONDARIES = PERMITS.filter((p) => p.kind === "secondary");
/** "commuter-busch" ↔ "secondary-busch": you can't add a secondary for your own campus. */
const campusOf = (id: string) => id.replace(/^(commuter|secondary|resident)-/, "");
/** Secondary permits go with a commuter primary (DOTS sells them as an add-on). */
const takesSecondary = (primary: string) => primary.startsWith("commuter-");

function AnimatedPresence({ show, children }: { show: boolean; children: React.ReactNode }) {
  const [rendered, setRendered] = useState(show);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (show) {
      setRendered(true);
      setLeaving(false);
    } else if (rendered) {
      setLeaving(true);
    }
  }, [show, rendered]);

  if (!rendered) return null;

  return (
    <div
      className={`form-presence${leaving ? " is-leaving" : ""}`}
      onAnimationEnd={(event) => {
        if (!show && event.target === event.currentTarget) setRendered(false);
      }}
    >
      <div>{children}</div>
    </div>
  );
}

type ImportResult = { tone: "ok" | "check" | "fail"; title: string; detail: string };

/** Split a permit name the way a hang tag prints it: the campus big, the kind on a band below. */
function tagParts(label: string): { name: string; kind: string } {
  const m = label.match(/^(.+) (commuter|resident|secondary)$/i) ?? label.match(/^(.+) permit \((.+)\)$/) ?? label.match(/^(.+) \/ (.+)$/);
  if (!m) return { name: label, kind: "" };
  return { name: m[1], kind: m[2][0].toUpperCase() + m[2].slice(1) };
}

function Icon({ d, className = "h-4 w-4" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
const ICON = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  warn: "M12 4l9 16H3zM12 10v4M12 17.5v.01",
  error: "M12 3a9 9 0 100 18 9 9 0 000-18zM9 9l6 6M15 9l-6 6",
  upload: "M12 16V4M7 9l5-5 5 5M4 15v4a1 1 0 001 1h14a1 1 0 001-1v-4",
  plus: "M12 5v14M5 12h14",
};

/** A section's heading with how far along it is, in words and an icon. */
function SectionHead({ id, title, done, status }: { id: string; title: string; done: boolean; status: React.ReactNode }) {
  return (
    <div className="profile-section-head">
      <h2 id={id} className="text-[21px] font-bold leading-tight">
        {title}
      </h2>
      <span className={`profile-status ${done ? "profile-status-done" : ""}`}>
        {done && <Icon d={ICON.check} />}
        {status}
      </span>
    </div>
  );
}

/** Downscale to keep uploads small; output JPEG base64 without the data: prefix. */
async function toJpegBase64(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
}

export default function Onboarding() {
  const [profile, update] = useProfile();
  /** What the permit menu shows: a permit id, or a RESIDENT_CHOICES key that needs a second pick. */
  const [choice, setChoice] = useState("");
  const [resident, setResident] = useState("");
  const pending = RESIDENT_CHOICES.find((c) => c.key === choice);
  const primary = pending ? resident : choice;
  const [secondary, setSecondary] = useState("");
  const permitId = primary && secondary && takesSecondary(primary) ? `${primary}+${secondary}` : primary;
  const [commute, setCommute] = useState("");
  const [homeZip, setHomeZip] = useState<string | null>(null);
  const [classes, setClasses] = useState<ClassEntry[]>([]);
  const [importing, setImporting] = useState(false);
  const [msg, setMsg] = useState<ImportResult | null>(null);
  const [confirmErase, setConfirmErase] = useState(false);
  const { buildings } = useBuildings();

  // Classes saved before buildings were resolved (or typed as a name) get matched once the list loads.
  useEffect(() => {
    if (!buildings.length) return;
    setClasses((cs) => (cs.some((c) => !c.buildingId && c.building.trim()) ? cs.map((c) => (c.buildingId || !c.building.trim() ? c : resolveClassBuilding(c, buildings))) : cs));
  }, [buildings]);

  useEffect(() => {
    if (!profile) return;
    const [p = "", sec = ""] = (profile.permitId ?? "").split("+");
    const group = choiceFor(p);
    setChoice(group ? group.key : p);
    setResident(group ? p : "");
    setSecondary(sec);
    setCommute(profile.commuteMin ? String(profile.commuteMin) : "");
    setHomeZip(profile.homeZip);
    setClasses(profile.classes);
  }, [profile]);

  const importSchedule = async (file: File) => {
    setImporting(true);
    setMsg(null);
    try {
      const imageBase64 = await toJpegBase64(file);
      const res = await api<{ classes: ClassEntry[]; unreadable: boolean }>("/api/schedule", { imageBase64, mimeType: "image/jpeg" });
      if (res.unreadable || !res.classes.length) {
        setMsg({ tone: "fail", title: "That image isn't a class schedule.", detail: "Try a sharper screenshot of your schedule, or add your classes by hand below." });
      } else {
        setClasses(res.classes);
        const toCheck = res.classes.filter(needsCheck).length;
        const found = `Found ${res.classes.length} class${res.classes.length === 1 ? "" : "es"}.`;
        setMsg(
          toCheck
            ? {
                tone: "check",
                title: `${found} ${toCheck} need${toCheck === 1 ? "s" : ""} a check.`,
                detail: `We weren't sure about part of ${toCheck === 1 ? "it" : "them"}, so ${toCheck === 1 ? "it's" : "they're"} marked "Check this class" below.`,
              }
            : classTimeProblems(res.classes).some(hasTimeProblem)
              ? { tone: "check", title: `${found} Some times don't work.`, detail: "Fix the times marked in red below." }
              : { tone: "ok", title: found, detail: "Give the rooms and times a quick look below." },
        );
      }
    } catch (e) {
      setMsg({ tone: "fail", title: "Your schedule didn't come through.", detail: `${(e as Error).message.replace(/\.$/, "")}. Try again, or add your classes by hand below.` });
    } finally {
      setImporting(false);
    }
  };

  // Class times that can't be right (ends before it starts, or two classes at once) block saving.
  const badTimes = classTimeProblems(classes).map(hasTimeProblem);
  const firstBadTime = badTimes.indexOf(true);
  const timesOk = firstBadTime === -1;

  // What the form holds, as profile fields.
  const formFields = () => ({
    permitId: permitId || null,
    // A resident's leftover drive time would otherwise show a "Leave by" time they don't need.
    commuteMin: drivesIn(primary) ? Number(commute) || null : null,
    homeZip: drivesIn(primary) ? homeZip : null,
    classes: classes.filter((c) => c.building.trim() && c.days.length && /^\d{2}:\d{2}$/.test(c.start)),
  });

  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!timesOk || saving) return;
    setSaving(true);
    // Signed in, this waits for the server; if it fails, the device copy is retried on the next visit.
    await update(formFields()).catch(() => {});
    window.location.href = "/";
  };

  // Before Google sign-in: keep what's typed so far for this visit, so it can be saved to the new account.
  const keepFormForSignIn = () => {
    const f = formFields();
    if (f.permitId || f.classes.length) return update(f);
  };

  // The hang tag is small: show "Cook/Douglass resident", not the residence hall.
  const primaryLabel = pending ? pending.label : (PERMITS.find((p) => p.id === primary)?.label ?? "");
  const secondaryLabel = takesSecondary(primary) && secondary ? (PERMITS.find((p) => p.id === secondary)?.label ?? "") : "";
  const tag = tagParts(primaryLabel);
  const tagSize = tag.name.length > 10 ? "profile-tag-name-l" : tag.name.length > 6 ? "profile-tag-name-m" : "";
  const toCheck = classes.filter(needsCheck).length;
  const hasClasses = formFields().classes.length > 0;
  const minutes = Number(commute);

  return (
    <div className="profile space-y-6">
      <div className="space-y-1">
        <h1 className="text-[27px] font-extrabold leading-tight">Your commute</h1>
        <p className="text-muted">Fill these in once, top to bottom. The plan screen does the rest.</p>
      </div>

      <AccountCard beforeSignIn={keepFormForSignIn} />

      <section className="profile-section" aria-labelledby="permit-head">
        <SectionHead id="permit-head" title="Permit" done={!!permitId} status={permitId ? "Set" : pending ? "One more choice" : "Needed for a plan"} />
        <div className="flex items-start gap-4">
          {/* The hang tag re-hangs whenever the permit changes. */}
          {primaryLabel ? (
            <div key={`${primaryLabel}|${secondaryLabel}`} className="profile-tag permit-tag" aria-hidden>
              <div className="profile-tag-face">
                <span className="profile-tag-org">Rutgers</span>
                <span className="profile-tag-term">{TERM}</span>
                <span className={`profile-tag-name ${tagSize}`}>{tag.name.replace("/", "/​")}</span>
                {secondaryLabel && <span className="profile-tag-extra">and {secondaryLabel}</span>}
                {tag.kind && <span className="profile-tag-kind">{tag.kind}</span>}
              </div>
            </div>
          ) : (
            <div className="profile-tag profile-tag-empty" aria-hidden>
              <div className="profile-tag-face">No permit yet</div>
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-4">
            <label className="block space-y-1.5">
              <span className="text-[15px] font-semibold">Which permit do you have?</span>
              <select
                className="field"
                value={choice}
                onChange={(e) => {
                  setChoice(e.target.value);
                  setResident("");
                  if (campusOf(e.target.value) === campusOf(secondary)) setSecondary("");
                }}
              >
                <option value="" disabled>Choose your permit</option>
                {PRIMARY_GROUPS.map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.items.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {pending && (
              <label className="block space-y-1.5">
                <span className="text-[15px] font-semibold">{pending.question}</span>
                <select className="field" value={resident} onChange={(e) => setResident(e.target.value)} aria-describedby="resident-hint">
                  <option value="" disabled>Choose one</option>
                  {pending.items.map((i) => (
                    <option key={i.id} value={i.id}>{i.label}</option>
                  ))}
                </select>
                <span id="resident-hint" className="profile-hint">
                  Your assigned lot is yours any time. From 5 PM to 12 AM on weekdays, and 6 AM to 12 AM on weekends, you can also use any student commuter lot.
                </span>
              </label>
            )}
            <AnimatedPresence show={takesSecondary(primary)}>
              <label className="block space-y-1.5">
                <span className="text-[15px] font-semibold">Secondary permit (optional)</span>
                <select className="field" value={secondary} onChange={(e) => setSecondary(e.target.value)} aria-describedby="secondary-hint">
                  <option value="">None</option>
                  {SECONDARIES.filter((p) => campusOf(p.id) !== campusOf(primary)).map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
                <span id="secondary-hint" className="profile-hint">
                  A secondary lets you park on another campus from 10 AM to 12 AM on weekdays. College Ave has no secondary.
                </span>
              </label>
            </AnimatedPresence>
          </div>
        </div>
      </section>

      <AnimatedPresence show={drivesIn(primary)}>
        <section className="profile-section" aria-labelledby="drive-head">
          <SectionHead id="drive-head" title="Drive to campus" done={minutes > 0 || !!homeZip} status={homeZip ? "Set" : minutes > 0 ? `${minutes} min` : "Optional"} />
          {TRAFFIC && (
            <div className="mb-4">
              <TownPicker zip={homeZip} onChange={setHomeZip} />
              <p id="town-hint" className="profile-hint mt-2">
                The plan then checks traffic to each campus, so it can tell you when to leave and which campus is quicker to reach. We keep only the ZIP code.
              </p>
            </div>
          )}
          <label htmlFor="commute-min" className="block text-[15px] font-semibold">
            How long is your usual drive to campus?
          </label>
          <div className="mt-2 flex items-center gap-2.5">
            <input
              id="commute-min"
              className="field max-w-28 tabular-nums"
              inputMode="numeric"
              value={commute}
              onChange={(e) => setCommute(e.target.value.replace(/\D/g, ""))}
              placeholder="25"
              aria-describedby="commute-hint"
            />
            <span className="font-semibold text-muted">minutes</span>
          </div>
          <p id="commute-hint" className="profile-hint mt-2">
            {TRAFFIC ? "Used for when to leave if you skip your town, or if traffic can't be checked." : "With it, the plan screen tells you when to leave home."}
          </p>
        </section>
      </AnimatedPresence>

      <section className="profile-section space-y-3" aria-labelledby="classes-head">
        <div>
          <SectionHead
            id="classes-head"
            title="Classes"
            done={classes.length > 0 && !toCheck && timesOk}
            status={
              !timesOk ? (
                <>
                  <Icon d={ICON.warn} />
                  Fix class times
                </>
              ) : toCheck ? (
                <>
                  <Icon d={ICON.warn} />
                  {toCheck} to check
                </>
              ) : classes.length ? (
                `${classes.length} class${classes.length === 1 ? "" : "es"}`
              ) : (
                "Optional"
              )
            }
          />
          <p className="-mt-1 max-w-prose text-[15px] text-muted">
            Upload a screenshot of your schedule and Gemini reads each class&apos;s room, campus and times, so the plan screen finds parking near the right
            building. The image isn&apos;t saved, and your classes stay on this phone.
          </p>
        </div>
        <label className="profile-upload btn btn-quiet" data-busy={importing || undefined}>
          <Icon d={ICON.upload} className="h-5 w-5" />
          {importing ? "Reading your schedule…" : "Upload a schedule screenshot"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={importing}
            onChange={(e) => e.target.files?.[0] && importSchedule(e.target.files[0])}
          />
        </label>
        {importing && (
          <div role="status" className="space-y-1.5">
            <div className="stall-line-marching" aria-hidden />
            <p className="text-[14px] text-muted">Gemini is reading the rooms and times. This takes a few seconds.</p>
          </div>
        )}
        {msg && !importing && (
          <div className={`profile-result profile-result-${msg.tone}`} role={msg.tone === "fail" ? "alert" : "status"}>
            <Icon d={msg.tone === "ok" ? ICON.check : msg.tone === "check" ? ICON.warn : ICON.error} className="h-5 w-5" />
            <p>
              <span className="font-bold">{msg.title}</span> <span className={msg.tone === "check" ? "" : "text-muted"}>{msg.detail}</span>
            </p>
          </div>
        )}

        <ClassEditor classes={classes} onChange={setClasses} buildings={buildings} />
        <button type="button" className="btn btn-quiet w-full" onClick={() => setClasses((cs) => [...cs, { ...EMPTY_CLASS }])}>
          <Icon d={ICON.plus} className="h-5 w-5" />
          Add a class by hand
        </button>
      </section>

      <div className="profile-save space-y-1.5">
        <button className="btn btn-primary w-full" disabled={!(permitId || hasClasses) || !timesOk || saving} aria-busy={saving} onClick={save}>
          {saving ? "Saving…" : permitId ? "Save and see my plan" : "Save my classes"}
        </button>
        {!permitId && !hasClasses ? (
          <p className="text-center text-[13px] text-muted">Choose your permit or add a class to save.</p>
        ) : !timesOk ? (
          <p className="text-center text-[13px] font-semibold">
            Some class times don&apos;t work.{" "}
            <a href={`#class-${firstBadTime}`} className="link">
              Fix them to save
            </a>
          </p>
        ) : (
          toCheck > 0 && (
            <p className="flex items-start justify-center gap-1.5 text-center text-[13px] font-semibold">
              <Icon d={ICON.warn} className="mt-0.5 h-4 w-4 flex-none" />
              <span>
                {toCheck} class{toCheck === 1 ? " still needs" : "es still need"} a check. You can save now, but the plan may pick the wrong building.
              </span>
            </p>
          )
        )}
      </div>

      <div className="space-y-1 border-t border-line pt-4">
        <p className="text-[13px] text-muted">
          ParkSmart doesn&apos;t track your location or ask for your name or student ID.{" "}
          <a href="/privacy" className="link">
            How your data is handled
          </a>
        </p>
        {confirmErase ? (
          <div className="space-y-2 pt-1" role="group" aria-labelledby="erase-q">
            <p id="erase-q" className="text-[15px]">
              <span className="font-bold">Erase your data?</span>{" "}
              <span className="text-muted">
                This clears your permit, drive time, classes, anonymous ID and check-in settings on this phone. If you&apos;re signed in, it also deletes the
                profile saved to your account and signs you out. It can&apos;t be undone.
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="profile-danger"
                onClick={async () => {
                  await eraseProfile().catch(() => {});
                  window.location.reload();
                }}
              >
                Yes, erase
              </button>
              <button type="button" className="btn btn-quiet !min-h-11 !py-2 text-[15px]" autoFocus onClick={() => setConfirmErase(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="profile-quiet-btn" onClick={() => setConfirmErase(true)}>
            Erase my data
          </button>
        )}
      </div>
    </div>
  );
}
