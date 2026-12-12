"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/identity";
import { describeClasses, useProfile } from "@/lib/client/profile";
import type { ChatResult, ChatTurn, ToolTrace } from "@/lib/gemini/chat";
import { chatSuggestions } from "@/lib/chatSuggestions";
import { AnswerBody } from "@/components/AnswerBody";
import { AnswerFeedback } from "@/components/AnswerFeedback";
import { shouldAskFeedback } from "@/lib/chatFeedback";

interface Message extends ChatTurn {
  tools?: ToolTrace[];
  places?: ChatResult["places"];
  /** This answer shows the "Was this helpful?" question (decided once, when it arrives). */
  askFeedback?: boolean;
}

const TOOL_LABEL: Record<string, string> = {
  check_permit: "Checked the permit rules",
  plan_park_or_ride: "Planned lots and buses",
  get_lot_status: "Estimated how full lots are",
  list_lots: "Looked up pilot lots",
  find_building: "Found the building",
  ask_maps: "Asked Google Maps",
};

/** Tools that answer from the official permit rules, not from Gemini's own knowledge. */
const RULE_TOOLS = new Set(["check_permit", "plan_park_or_ride"]);

export default function Chat() {
  const [profile] = useProfile();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const suggestions = chatSuggestions(profile?.classes ?? [], new Date(), !!profile?.permitId);

  // Braces matter: newer Chrome returns a Promise from scrollIntoView, and an
  // effect must return nothing or a cleanup function.
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy, failed]);

  // Grow the question box with its text, up to a few lines.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  const request = async (history: Message[]) => {
    setBusy(true);
    setFailed(null);
    try {
      const res = await api<ChatResult>("/api/chat", {
        messages: history.map(({ role, text }) => ({ role, text })),
        profile: {
          permitId: profile?.permitId,
          commuteMin: profile?.commuteMin,
          // For traffic lookups on our server; the AI isn't told it.
          homeZip: profile?.homeZip,
          classes: profile?.classes.length ? describeClasses(profile.classes) : null,
        },
      });
      const askFeedback = shouldAskFeedback(history.some((m) => m.askFeedback), Math.random());
      setMessages([...history, { role: "model", text: res.reply, tools: res.tools, places: res.places, askFeedback }]);
    } catch (e) {
      setFailed((e as Error).message || "The assistant didn't respond.");
    } finally {
      setBusy(false);
    }
  };

  const send = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    // A question that failed is replaced, not kept in the history.
    const base = failed ? messages.slice(0, -1) : messages;
    const next = [...base, { role: "user" as const, text: t }];
    setMessages(next);
    setInput("");
    void request(next);
  };

  const reset = () => {
    setMessages([]);
    setFailed(null);
    setInput("");
    box.current?.focus();
  };

  const empty = messages.length === 0;

  return (
    <div className="flex min-h-[calc(100dvh-11rem)] flex-col">
      <div className="flex items-end justify-between gap-3 pb-4">
        <div>
          <h1 className="text-[27px] font-extrabold leading-tight">Ask about parking</h1>
          {empty && (
            <p className="mt-1 max-w-prose text-muted">
              Ask in your own words. Gemini writes the answer, but whether your permit allows a lot always comes from the official
              rules.
            </p>
          )}
        </div>
        {!empty && (
          <button type="button" className="btn btn-quiet !min-h-10 !px-3 !py-2 text-[15px]" onClick={reset} disabled={busy}>
            New question
          </button>
        )}
      </div>

      <div className="flex-1 space-y-6" aria-live="polite">
        {empty && (
          <ul className="panel overflow-hidden" aria-label="Suggested questions">
            {suggestions.map((s) => (
              <li key={s} className="border-t border-line first:border-t-0">
                <button className="suggestion" onClick={() => send(s)}>
                  <svg viewBox="0 0 24 24" className="h-5 w-5 flex-none text-muted" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" aria-hidden>
                    <path d="M4 5h16v11H9l-5 4z" />
                  </svg>
                  <span>{s}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="flex justify-end">
              <p className="max-w-[85%] whitespace-pre-wrap rounded-[14px] rounded-br-[4px] bg-asphalt px-4 py-2.5 text-on-sign">{m.text}</p>
            </div>
          ) : (
            <article key={i} className="settle space-y-3">
              <AnswerBody text={m.text} />
              {!!m.places?.length && (
                <ul className="space-y-0.5 text-[15px]">
                  {m.places.map((p) => (
                    <li key={p.uri}>
                      <a href={p.uri} target="_blank" rel="noreferrer" className="link">
                        {p.title}
                      </a>
                      <span className="text-[13px] text-muted"> on Google Maps</span>
                    </li>
                  ))}
                </ul>
              )}
              {!!m.tools?.length && (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t border-dashed border-line pt-2.5 text-[13px] font-semibold text-muted">
                  {[...new Set(m.tools.map((t) => t.name))].map((name) => (
                    <li key={name} className="flex items-center gap-1">
                      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-go" fill="none" stroke="currentColor" strokeWidth={2.4} aria-hidden>
                        <path d="M3 8.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                      {TOOL_LABEL[name] ?? "Checked campus data"}
                    </li>
                  ))}
                </ul>
              )}
              <AnswerFeedback usedRules={!!m.tools?.some((t) => RULE_TOOLS.has(t.name))} ask={!!m.askFeedback} />
            </article>
          ),
        )}

        {busy && (
          <div className="space-y-2" role="status">
            <div className="stall-line-marching" aria-hidden />
            <p className="text-[15px] text-muted">Checking the rules and lots…</p>
          </div>
        )}

        {failed && !busy && (
          <div className="panel panel-pad flex flex-wrap items-center justify-between gap-3 border-scarlet/40" role="alert">
            <p className="text-[15px]">
              <span className="font-bold">No answer came back.</span> <span className="text-muted">{failed}</span>
            </p>
            <button type="button" className="btn btn-quiet !min-h-10 !px-3 !py-2 text-[15px]" onClick={() => request(messages)}>
              Try again
            </button>
          </div>
        )}
        <div ref={bottom} />
      </div>

      <form
        className="sticky bottom-[calc(var(--nav-h)+0.5rem)] mt-6 bg-concrete pt-2 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <div className="composer">
          <textarea
            ref={box}
            rows={1}
            className="composer-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder={empty ? "Where should I park for my 11:00?" : "Ask a follow-up"}
            maxLength={2000}
            aria-label="Your question"
          />
          <button className="composer-send" disabled={busy || !input.trim()} aria-label="Ask">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 19V5M6 11l6-6 6 6" />
            </svg>
          </button>
        </div>
      </form>
      {!profile?.permitId && (
        <p className="text-[13px] text-muted">
          <a href="/onboarding" className="link">
            Save your permit
          </a>{" "}
          so you don&apos;t have to mention it every time.
        </p>
      )}
    </div>
  );
}
