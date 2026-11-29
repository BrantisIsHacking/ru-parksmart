"use client";
// Tap-first lot picker for the report screen: the lots your permit allows right now,
// a campus switch with one row per lot, and a search box for "98A" or "yellow".
import { useMemo, useState } from "react";
import { byLotName, CAMPUS_LABEL, CAMPUS_ORDER } from "@/lib/campus";
import { STATUS_LABEL } from "@/lib/client/format";
import { rankLots } from "@/lib/search";
import type { Campus, Lot, LotEstimate } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

export interface PickerRow {
  lot: Lot;
  estimate?: LotEstimate;
  /** Whether the student's permit allows the lot right now (absent when unknown). */
  allowed?: boolean;
}

/** "Lot 915 (Yellow Lot)" → { number: "915", detail: "Yellow Lot" }; "Douglas Deck" → { number: "Deck", detail: "Douglas Deck" }. */
export function lotParts(name: string): { number: string; detail: string | null } {
  const m = /\bLot\s+(\d+[A-Za-z]?)\b/i.exec(name);
  const paren = /\(([^)]+)\)/.exec(name)?.[1] ?? null;
  // "Gated Lot 16" → "Gated"; "Johnson Apartment Lot 603" → "Johnson Apartment".
  const prefix = name.slice(0, m?.index ?? 0).trim() || null;
  if (m) return { number: m[1].toUpperCase(), detail: paren ?? prefix };
  return { number: /deck/i.test(name) ? "Deck" : name.split(" ")[0], detail: name };
}

export function LotPicker({
  rows,
  selectedId,
  initialCampus,
  onPick,
}: {
  rows: PickerRow[];
  selectedId: string | null;
  initialCampus: Campus;
  onPick: (lotId: string) => void;
}) {
  const [campus, setCampus] = useState<Campus>(initialCampus);
  const [query, setQuery] = useState("");

  const mine = useMemo(() => rows.filter((r) => r.allowed).sort((a, b) => byLotName(a.lot, b.lot)), [rows]);
  const onCampus = useMemo(() => rows.filter((r) => r.lot.campus === campus).sort((a, b) => byLotName(a.lot, b.lot)), [rows, campus]);
  const searching = query.trim().length > 0;
  const found = useMemo(() => {
    if (!searching) return [];
    const ids = rankLots(
      rows.map((r) => r.lot),
      query,
      12,
    ).map((l) => l.id);
    return ids.map((id) => rows.find((r) => r.lot.id === id)!).filter(Boolean);
  }, [rows, query, searching]);

  return (
    <div className="space-y-5">
      <label className="report-search">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="m15.5 15.5 5 5" />
        </svg>
        <input
          type="search"
          placeholder="Lot number or name, like 98A or Yellow"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search lots"
          inputMode="search"
        />
      </label>

      {searching ? (
        <LotList rows={found} selectedId={selectedId} onPick={onPick} showCampus empty="No lot matches that. Try just the number, like 915." />
      ) : (
        <>
          {mine.length > 0 && mine.length <= 8 && (
            <section className="space-y-2" aria-labelledby="report-mine">
              <h3 id="report-mine" className="text-[15px] font-bold">
                Your lots right now
              </h3>
              <LotList rows={mine} selectedId={selectedId} onPick={onPick} showCampus />
            </section>
          )}

          <section className="space-y-2" aria-labelledby="report-campus">
            <h3 id="report-campus" className="text-[15px] font-bold">
              {mine.length > 0 && mine.length <= 8 ? "All lots by campus" : "Lots by campus"}
            </h3>
            <div className="report-seg grid-cols-2 min-[420px]:grid-cols-4" role="group" aria-label="Campus">
              {CAMPUS_ORDER.map((c) => (
                <button key={c} type="button" className="report-seg-btn" aria-pressed={campus === c} onClick={() => setCampus(c)}>
                  {CAMPUS_LABEL[c]}
                </button>
              ))}
            </div>
            <LotList rows={onCampus} selectedId={selectedId} onPick={onPick} />
          </section>
        </>
      )}
    </div>
  );
}

function LotList({
  rows,
  selectedId,
  onPick,
  showCampus = false,
  empty,
}: {
  rows: PickerRow[];
  selectedId: string | null;
  onPick: (lotId: string) => void;
  showCampus?: boolean;
  empty?: string;
}) {
  if (!rows.length) return empty ? <p className="panel panel-pad text-[15px]">{empty}</p> : null;
  return (
    <ul className="panel report-lots">
      {rows.map(({ lot, estimate, allowed }) => {
        const { number, detail } = lotParts(lot.name);
        const status = estimate?.status ?? "gray";
        const on = lot.id === selectedId;
        const permit = allowed === true ? "Your permit" : allowed === false ? "Not on your permit" : null;
        return (
          <li key={lot.id}>
            <button
              type="button"
              className="report-lot"
              aria-pressed={on}
              aria-label={[lot.name, CAMPUS_LABEL[lot.campus], STATUS_LABEL[status], permit].filter(Boolean).join(", ")}
              onClick={() => onPick(lot.id)}
            >
              <span className={`report-plate ${allowed === false ? "report-plate-off" : ""}`} aria-hidden>
                {number}
              </span>
              <span className="min-w-0 flex-1" aria-hidden>
                <span className="block truncate text-[16px] font-bold leading-snug">{detail ?? lot.name}</span>
                {showCampus && <span className="block text-[13px] leading-snug text-muted">{CAMPUS_LABEL[lot.campus]}</span>}
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <StatusBadge status={status} />
                  {permit && (
                    <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-muted">
                      {allowed ? (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m5 12.5 4.5 4.5L19 7.5" />
                        </svg>
                      ) : (
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
                          <circle cx="12" cy="12" r="8.5" />
                          <path d="m6 18 12-12" />
                        </svg>
                      )}
                      {permit}
                    </span>
                  )}
                </span>
              </span>
              {on && (
                <svg className="flex-none" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
