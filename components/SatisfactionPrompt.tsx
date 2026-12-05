"use client";
import { useState } from "react";
import { track } from "@/lib/client/identity";

export function SatisfactionPrompt({ onDone }: { onDone: () => void }) {
  const [sent, setSent] = useState(false);
  return (
    <section className="panel panel-pad space-y-3">
      {sent ? (
        <p className="settle font-bold" role="status">
          Thanks. This helps us judge the pilot.
        </p>
      ) : (
        <div role="group" aria-labelledby="sat-q" className="space-y-3">
          <p id="sat-q" className="text-[17px] font-bold leading-snug">
            How useful has ParkSmart been so far?
          </p>
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                className="btn btn-quiet px-0 tabular-nums"
                aria-label={`${n} out of 5${n === 1 ? ", not useful" : n === 5 ? ", very useful" : ""}`}
                onClick={() => {
                  track("satisfaction", { rating: n });
                  setSent(true);
                  onDone();
                }}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="flex justify-between text-[14px] text-muted" aria-hidden>
            <span>Not useful</span>
            <span>Very useful</span>
          </div>
        </div>
      )}
    </section>
  );
}
