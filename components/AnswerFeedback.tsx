"use client";
import { useState } from "react";
import { track } from "@/lib/client/identity";

/**
 * Thumbs up/down under one Ask answer. Every answer has the quiet icons; only some
 * (`ask`, see lib/chatFeedback.ts) also show the "Was this helpful?" question.
 * One vote per answer, logged as an `answer_feedback` event (with whether it was asked)
 * for the pilot dashboard. It never blocks the UI.
 */
export function AnswerFeedback({ usedRules, ask }: { usedRules: boolean; ask: boolean }) {
  const [vote, setVote] = useState<boolean | null>(null);

  const choose = (helpful: boolean) => {
    if (vote !== null) return;
    setVote(helpful);
    track("answer_feedback", { helpful, usedRules, asked: ask });
  };

  if (vote !== null) {
    return (
      <p className="text-[13px] font-semibold text-muted" role="status">
        {vote ? "Thanks! Glad that helped." : "Thanks. We'll use this to improve answers."}
      </p>
    );
  }

  // Asked: framed buttons next to the question. Not asked: plain icons, like Claude's.
  const btn = ask
    ? "btn btn-quiet !min-h-9 !px-2.5 !py-1"
    : "grid h-9 w-9 place-items-center rounded-[8px] text-muted hover:bg-slab hover:text-ink";

  return (
    <div className={`flex items-center text-[13px] text-muted ${ask ? "gap-1" : "-ml-2 gap-0"}`}>
      {ask && <span className="mr-1 font-semibold">Was this helpful?</span>}
      <button type="button" className={btn} onClick={() => choose(true)} aria-label="Yes, this answer helped">
        <Thumb />
      </button>
      <button type="button" className={btn} onClick={() => choose(false)} aria-label="No, this answer didn't help">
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
