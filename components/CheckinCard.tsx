"use client";
import { useState } from "react";
import { clearPending, type PendingTrip } from "@/lib/client/checkin";
import { clock } from "@/lib/client/format";
import { ApiError, api } from "@/lib/client/identity";

type Value = "easy" | "circled" | "full";
const ANSWERS: { value: Value; label: string; swatch: string }[] = [
  { value: "easy", label: "Found one easily", swatch: "swatch-green" },
  { value: "circled", label: "Had to circle", swatch: "swatch-yellow" },
  { value: "full", label: "Lot was full", swatch: "swatch-red" },
];

export function CheckinCard({ trip, onDone }: { trip: PendingTrip; onDone: () => void }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const answer = async (value: Value) => {
    setBusy(true);
    setFailed(false);
    try {
      await api("/api/outcomes", { tripId: trip.tripId, value });
      setSent(true);
      clearPending(trip.tripId);
      setTimeout(onDone, 3000); // let the thanks show briefly
    } catch (e) {
      const s = e instanceof ApiError ? e.status : 0;
      if (s === 403 || s === 404 || s === 409 || s === 410) {
        // Not ours, unknown, already answered or too late: never ask again.
        clearPending(trip.tripId);
        onDone();
      } else {
        setBusy(false); // network error: leave the card so they can retry
        setFailed(true);
      }
    }
  };

  const lot = trip.lotName.replace(/\s*\(placeholder\)/, "");

  if (sent) {
    return (
      <section className="panel panel-pad settle" role="status">
        <p className="font-bold">Thanks. Your answer goes into the next prediction for {lot}.</p>
      </section>
    );
  }
  return (
    <section className="panel panel-pad space-y-3" aria-labelledby="checkin-q">
      <p id="checkin-q" className="text-[17px] font-bold leading-snug">
        Did you find a spot at {lot} around {clock(trip.parkBy)}?
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {ANSWERS.map((a) => (
          <button key={a.value} className="btn btn-quiet justify-start sm:justify-center" disabled={busy} onClick={() => answer(a.value)}>
            <span className={`swatch ${a.swatch}`} aria-hidden />
            {a.label}
          </button>
        ))}
      </div>
      {failed && (
        <p className="text-[14px]" role="alert">
          <span className="font-bold">Your answer didn&apos;t send.</span> <span className="text-muted">Check your connection and tap it again.</span>
        </p>
      )}
      <button
        type="button"
        className="link inline-flex min-h-11 items-center text-[15px]"
        onClick={() => {
          clearPending(trip.tripId);
          onDone();
        }}
      >
        I didn&apos;t park there
      </button>
    </section>
  );
}
