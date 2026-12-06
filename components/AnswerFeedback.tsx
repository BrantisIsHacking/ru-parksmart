"use client";
import { useState } from "react";
import { track } from "@/lib/client/identity";

/**
 * Thumbs up/down under one Ask answer. One vote per answer; the vote is logged
 * as an `answer_feedback` event for the pilot dashboard and never blocks the UI.
 */
export function AnswerFeedback({ usedRules }: { usedRules: boolean }) {
  const [vote, setVote] = useState<boolean | null>(null);

  const choose = (helpful: boolean) => {
    if (vote !== null) return;
    setVote(helpful);
    track("answer_feedback", { helpful, usedRules });
  };

  if (vote !== null) {
    return (
      <p className="text-[13px] font-semibold text-muted" role="status">
        {vote ? "Thanks! Glad that helped." : "Thanks. We'll use this to improve answers."}
      </p>
    );
  }

  return (
    <div className="flex items-center gap-1 text-[13px] text-muted">
      <span className="mr-1 font-semibold">Was this helpful?</span>
      <button type="button" className="btn btn-quiet !min-h-9 !px-2.5 !py-1" onClick={() => choose(true)} aria-label="Yes, this answer helped">
        <Thumb />
      </button>
      <button type="button" className="btn btn-quiet !min-h-9 !px-2.5 !py-1" onClick={() => choose(false)} aria-label="No, this answer didn't help">
        <Thumb down />
      </button>
    </div>
  );
}

function Thumb({ down = false }: { down?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`h-4 w-4 ${down ? "rotate-180" : ""}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M7 10v11H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h3zm0 0 4-8a3 3 0 0 1 3 3v4h5.5a2 2 0 0 1 2 2.3l-1.3 8A2 2 0 0 1 18.2 21H7" />
    </svg>
  );
}
