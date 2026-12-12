"use client";
import { useEffect, useState } from "react";
import { searchZips, zipLabel, type ZipRow } from "@/lib/zips";

let loading: Promise<ZipRow[]> | null = null;
const loadZips = () =>
  (loading ??= import("@/data/zips.json").then(
    (m) => m.default.zips as unknown as ZipRow[],
    (e) => {
      loading = null; // offline: try again on the next keystroke
      throw e;
    },
  ));

/** Pick a town or ZIP. Only the ZIP is kept; typing alone selects nothing, except a full ZIP. */
export function TownPicker({ zip, onChange }: { zip: string | null; onChange: (zip: string | null) => void }) {
  const [rows, setRows] = useState<ZipRow[]>([]);
  const [text, setText] = useState("");

  useEffect(() => {
    if ((zip || text) && !rows.length) loadZips().then(setRows, () => {});
  }, [zip, text, rows.length]);

  if (zip) {
    const row = rows.find((r) => r[0] === zip);
    return (
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-[16px] font-semibold">{row ? zipLabel(row) : zip}</p>
        <button
          type="button"
          className="btn btn-quiet !min-h-11 flex-none !px-3 !py-2 text-[15px]"
          onClick={() => {
            onChange(null);
            setText("");
          }}
        >
          Remove
        </button>
      </div>
    );
  }

  const matches = searchZips(rows, text);
  const type = (value: string) => {
    setText(value);
    const full = /^\d{5}$/.test(value.trim()) && rows.find((r) => r[0] === value.trim());
    if (full) onChange(full[0]);
  };
  return (
    <div>
      <label htmlFor="home-town" className="block text-[15px] font-semibold">
        What town do you drive from?
      </label>
      <input
        id="home-town"
        className="field mt-2"
        value={text}
        onChange={(e) => type(e.target.value)}
        placeholder="Town or ZIP code"
        autoComplete="off"
        aria-describedby="town-hint"
      />
      {matches.length > 0 && (
        <ul className="panel mt-1.5 overflow-hidden" aria-label="Matching towns">
          {matches.map((r) => (
            <li key={r[0]} className="border-t border-line first:border-t-0">
              <button type="button" className="min-h-11 w-full px-4 py-2 text-left text-[16px]" onClick={() => onChange(r[0])}>
                {zipLabel(r)}
              </button>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && text.trim().length >= 3 && !matches.length && (
        <p className="mt-1.5 text-[14px] text-muted">No match within about 75 miles of campus. Enter your drive time below instead.</p>
      )}
    </div>
  );
}
