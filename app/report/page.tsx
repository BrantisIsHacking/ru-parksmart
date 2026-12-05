"use client";
import { useEffect, useState } from "react";
import { Evidence } from "@/components/Evidence";
import { LotMapPicker } from "@/components/LotMapPicker";
import { LotPicker, lotParts, type PickerRow } from "@/components/LotPicker";
import { api } from "@/lib/client/identity";
import { getPending } from "@/lib/client/checkin";
import { STATUS_LABEL } from "@/lib/client/format";
import { useProfile } from "@/lib/client/profile";
import lotsData from "@/data/lots.json";
import { CAMPUS_LABEL } from "@/lib/campus";
import type { Campus, Lot, LotEstimate, ReportValue } from "@/lib/types";

const LOTS = lotsData.lots as Lot[];

function CheckIcon({ size = 20, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}

export default function Report() {
  const [profile] = useProfile();
  const [lotId, setLotId] = useState<string | null>(null);
  /** Show the picker instead of the chosen-lot card. */
  const [picking, setPicking] = useState(false);
  const [rows, setRows] = useState<PickerRow[]>(() => LOTS.map((lot) => ({ lot })));
  /** List of tiles or the campus map; remembered on this phone. */
  const [pickMode, setPickMode] = useState<"list" | "map">("list");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LotEstimate | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The value last tapped: shows which button is sending, and lets "Try again" resend it. */
  const [lastValue, setLastValue] = useState<ReportValue | null>(null);

  // Start from the lot the student just chose (link from the plan, or their current trip), else their last lot.
  useEffect(() => {
    if (!profile) return;
    const fromUrl = new URLSearchParams(window.location.search).get("lot");
    const start = [fromUrl, getPending()?.lotId, profile.lastLotId].find((id) => id && LOTS.some((l) => l.id === id)) ?? null;
    setLotId(start);
    setPicking(!start);
  }, [profile]);

  // Current status for every lot, and which ones the student's permit allows now.
  useEffect(() => {
    if (!profile) return;
    const q = profile.permitId ? `?permit=${encodeURIComponent(profile.permitId)}` : "";
    fetch(`/api/status${q}`)
      .then((r) => r.json() as Promise<{ lots: PickerRow[] }>)
      .then((d) => d.lots?.length && setRows(d.lots))
      .catch(() => {
        /* tiles still work without status */
      });
  }, [profile]);

  useEffect(() => {
    try {
      if (localStorage.getItem("rups.reportPicker") === "map") setPickMode("map");
    } catch {
      /* default: list */
    }
  }, []);
  const choosePickMode = (m: "list" | "map") => {
    setPickMode(m);
    try {
      localStorage.setItem("rups.reportPicker", m);
    } catch {
      /* ignore */
    }
  };

  const send = async (value: ReportValue) => {
    if (!lotId) return;
    setLastValue(value);
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ estimate: LotEstimate }>("/api/reports", { lotId, value });
      setResult(res.estimate);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const pick = (id: string) => {
    setLotId(id);
    setPicking(false);
    setResult(null);
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const row = rows.find((r) => r.lot.id === lotId);
  const lot = row?.lot;
  // Open the campus tab of the current lot, or of the first lot the permit allows.
  const initialCampus: Campus = lot?.campus ?? rows.find((r) => r.allowed)?.lot.campus ?? "college_ave";
  const sending = (v: ReportValue) => busy && lastValue === v;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[27px] font-extrabold leading-tight">How full is the lot?</h1>
        <p className="text-muted">Tap once after you park. Reports are anonymous and update the lot for the next driver.</p>
      </div>

      {lot && !picking ? (
        <section className="sign" aria-label="Lot you're reporting">
          {/* On narrow phones "Change" wraps under the lot name instead of squeezing it. */}
          <div className="sign-face flex flex-wrap items-center gap-x-4 gap-y-3">
            <span className="report-plate report-plate-sign" aria-hidden>
              {lotParts(lot.name).number}
            </span>
            <span className="min-w-[7rem] flex-1">
              <span className="block text-[13px] font-semibold text-on-sign-muted">Reporting for</span>
              <span className="block text-[19px] font-extrabold leading-tight">{lot.name}</span>
              <span className="block text-[13px] text-on-sign-muted">{CAMPUS_LABEL[lot.campus]}</span>
            </span>
            {!result && (
              <button
                type="button"
                className="btn btn-on-sign !min-h-11 ml-auto flex-none !px-3 !py-2 text-[15px]"
                aria-label="Change lot"
                disabled={busy}
                onClick={() => setPicking(true)}
              >
                Change
              </button>
            )}
          </div>
        </section>
      ) : (
        <section className="space-y-3" aria-labelledby="report-pick">
          <div className="flex items-center justify-between gap-3">
            <h2 id="report-pick" className="text-[19px] font-bold leading-tight">
              Which lot did you park in?
            </h2>
            {lot && (
              <button type="button" className="btn btn-quiet !min-h-11 flex-none !px-3 !py-2 text-[15px]" onClick={() => setPicking(false)}>
                Cancel
              </button>
            )}
          </div>
          <div className="report-seg grid-cols-2" role="group" aria-label="Choose a lot from">
            {(["list", "map"] as const).map((m) => (
              <button key={m} type="button" className="report-seg-btn" aria-pressed={pickMode === m} onClick={() => choosePickMode(m)}>
                {m === "list" ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                    <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden>
                    <path d="m3 6 6-2.5 6 2.5 6-2.5v14.5l-6 2.5-6-2.5-6 2.5zM9 3.5V18M15 6v14.5" />
                  </svg>
                )}
                {m === "list" ? "List" : "Map"}
              </button>
            ))}
          </div>
          {pickMode === "list" ? (
            <LotPicker rows={rows} selectedId={lotId} initialCampus={initialCampus} onPick={pick} />
          ) : (
            <LotMapPicker rows={rows} selectedId={lotId} initialCampus={initialCampus} onPick={pick} />
          )}
        </section>
      )}

      {lot && !picking && !result && (
        <div className="grid grid-cols-2 gap-3" role="group" aria-label={`How full is ${lot.name}?`}>
          {/* Stall paint, as in the status swatches: red hatched for crowded, solid green for open. */}
          <button
            type="button"
            className="report-stall report-stall-crowded"
            disabled={busy}
            data-sending={sending("crowded")}
            aria-busy={sending("crowded")}
            onClick={() => send("crowded")}
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="text-scarlet" aria-hidden>
              <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
              <path d="m8.5 8.5 7 7M15.5 8.5l-7 7" />
            </svg>
            <span className="block space-y-1">
              <span className="report-stall-title block">Crowded</span>
              <span className="report-stall-sub block">{sending("crowded") ? "Sending" : "Hard to find a space"}</span>
              {sending("crowded") && <span className="report-stall-busy block" aria-hidden />}
            </span>
          </button>
          <button
            type="button"
            className="report-stall report-stall-open"
            disabled={busy}
            data-sending={sending("spaces_open")}
            aria-busy={sending("spaces_open")}
            onClick={() => send("spaces_open")}
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
              <path d="m8 12.5 3 3 5-6.5" />
            </svg>
            <span className="block space-y-1">
              <span className="report-stall-title block">Spaces open</span>
              <span className="report-stall-sub block">{sending("spaces_open") ? "Sending" : "Easy to find one"}</span>
              {sending("spaces_open") && <span className="report-stall-busy block" aria-hidden />}
            </span>
          </button>
          <p className="sr-only" role="status">
            {busy ? `Sending your report for ${lot.name}` : ""}
          </p>
        </div>
      )}

      {error && !busy && (
        <div className="panel panel-pad flex flex-wrap items-center justify-between gap-3 border-scarlet/40" role="alert">
          <p className="text-[15px]">
            <span className="font-bold">Your report didn&apos;t send.</span>{" "}
            {/* Server errors are written as sentences; raw network failures ("Failed to fetch") are not. */}
            <span className="text-muted">{/[.!?]$/.test(error) ? error : "Check your connection and try again."}</span>
          </p>
          {lastValue && (
            <button type="button" className="btn btn-quiet !min-h-11 !px-3 !py-2 text-[15px]" onClick={() => send(lastValue)}>
              Try again
            </button>
          )}
        </div>
      )}

      {result && lot && (
        <section className="settle panel panel-pad report-result space-y-4" role="status" aria-labelledby="report-done">
          <p id="report-done" className="flex items-center gap-2 text-[15px] font-bold">
            <CheckIcon className="flex-none text-go" />
            Report sent. Thanks for helping the next driver.
          </p>
          <div className="space-y-2 border-t border-line pt-4">
            <p className="text-[15px] text-muted">{lot.name} now shows</p>
            <p className="flex items-center gap-3 text-[26px] font-extrabold leading-tight">
              <span className={`swatch swatch-${result.status} report-swatch-lg`} aria-hidden />
              {STATUS_LABEL[result.status]}
            </p>
            <Evidence estimate={result} />
          </div>
          <div className="grid gap-2 min-[400px]:grid-cols-2">
            <a href="/" className="btn btn-primary">
              Back to your plan
            </a>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                setResult(null);
                setPicking(true);
              }}
            >
              Report another lot
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
