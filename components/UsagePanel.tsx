"use client";
import { useState } from "react";
import type { UsageSummary } from "@/lib/metrics/usage";

const FEATURE_LABEL: Record<UsageSummary["features"][number]["key"], string> = {
  plan: "Chose a lot",
  ask: "Asked a question",
  report: "Reported a lot",
  import: "Imported a schedule",
};

const dayLabel = (date: string, weekday = false) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(weekday ? { weekday: "short" } : {}) });

/** Round axis top that splits into two whole-number steps. */
function axisTop(max: number): number {
  for (let mag = 1; ; mag *= 10) for (const m of [2, 4, 10]) if (m * mag >= max) return m * mag;
}

/** /pilot: how many people use the app, how often, and for what. */
export function UsagePanel({ usage, savedProfiles }: { usage: UsageSummary; savedProfiles: number }) {
  const { totalUsers } = usage;
  const share = (n: number) => (totalUsers ? `${Math.round((n / totalUsers) * 100)}% of users` : undefined);
  return (
    <section className="space-y-3" aria-labelledby="usage-head">
      <h2 id="usage-head" className="text-[17px] font-bold">Users</h2>
      <div className="grid grid-cols-2 gap-3">
        <Tile label="Total users" value={totalUsers} sub="Since the pilot began" />
        <Tile label="Active today" value={usage.activeToday} />
        <Tile label="Active, last 7 days" value={usage.active7} />
        <Tile label="Active, last 30 days" value={usage.active30} />
        <Tile label="Came back another day" value={usage.returning} sub={share(usage.returning)} />
        <Tile label="Saved Google profiles" value={savedProfiles} />
      </div>
      <DailyChart daily={usage.daily} />
      <div className="panel panel-pad">
        <h3 className="text-[15px] font-bold">What people have used</h3>
        <ul className="mt-1 text-[15px]">
          {usage.features.map((f) => (
            <li key={f.key} className="flex justify-between gap-3 border-t border-line py-1.5 first:border-0">
              <span>{FEATURE_LABEL[f.key]}</span>
              <span className="tabular-nums">
                <strong>{f.users}</strong> {f.users === 1 ? "user" : "users"}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-[13px] text-muted">
        A user is one browser or one Google account, so someone on two devices without signing in counts twice. Your team&apos;s own use counts too.
      </p>
    </section>
  );
}

function DailyChart({ daily }: { daily: UsageSummary["daily"] }) {
  const [active, setActive] = useState<number | null>(null);
  const top = axisTop(Math.max(...daily.map((d) => d.users)));
  const shown = active === null ? null : daily[active];
  return (
    <div className="panel panel-pad">
      <h3 className="text-[15px] font-bold">Active users per day</h3>
      {/* Readout for the hovered, tapped or focused day; the line is always there so nothing jumps. */}
      <p className="min-h-5 text-[13px] text-muted" aria-live="polite">
        {shown ? (
          <>
            <strong className="text-ink">
              {shown.users} {shown.users === 1 ? "user" : "users"}
            </strong>
            , {shown.newUsers} new · {dayLabel(shown.date, true)}
          </>
        ) : (
          "Last 14 days. Tap a day for details."
        )}
      </p>
      <div className="mt-3 flex gap-2">
        <div className="relative h-36 w-7 flex-none text-right text-[12px] tabular-nums text-muted" aria-hidden>
          {[top, top / 2, 0].map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(t / top) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative h-36 min-w-0 flex-1">
          {[1, 0.5, 0].map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${t * 100}%` }} aria-hidden />
          ))}
          <div className="absolute inset-0 flex" onPointerLeave={() => setActive(null)}>
            {daily.map((d, i) => (
              <button
                key={d.date}
                type="button"
                className="flex h-full min-w-0 flex-1 items-end justify-center px-px"
                aria-label={`${dayLabel(d.date, true)}: ${d.users} active, ${d.newUsers} new`}
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(i)}
              >
                <span
                  className={`block w-full max-w-6 rounded-t-[4px] bg-[#257de0] dark:bg-[#338ced] ${active === null || active === i ? "" : "opacity-50"}`}
                  style={{ height: `${(d.users / top) * 100}%` }}
                />
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-2 flex justify-between pl-9 text-[12px] text-muted" aria-hidden>
        <span>{dayLabel(daily[0].date)}</span>
        <span>Today</span>
      </div>
      <details className="mt-2 text-[13px]">
        <summary className="cursor-pointer py-1 font-semibold">Show as a table</summary>
        <table className="mt-1 w-full text-right tabular-nums">
          <thead>
            <tr className="text-muted">
              <th className="text-left font-medium">Day</th>
              <th className="font-medium">Active</th>
              <th className="font-medium">New</th>
            </tr>
          </thead>
          <tbody>
            {[...daily].reverse().map((d) => (
              <tr key={d.date} className="border-t border-line">
                <td className="py-1 text-left">{dayLabel(d.date, true)}</td>
                <td>{d.users}</td>
                <td>{d.newUsers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="panel panel-pad">
      <p className="text-[13px] text-muted">{label}</p>
      <p className="text-[27px] font-extrabold">{value.toLocaleString("en-US")}</p>
      {sub && <p className="text-[13px] text-muted">{sub}</p>}
    </div>
  );
}
