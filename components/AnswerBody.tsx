import { parseAnswer, type Line, type SourceTag, type Span } from "@/lib/answerFormat";

// Plain-language names for where a claim came from. The chip style mirrors how
// firm the source is: official rules are solid, estimates are dashed.
const SOURCE: Record<SourceTag, { label: string; title: string; className: string }> = {
  rule: { label: "Permit rules", title: "From the official permit rules, not the AI", className: "src-chip src-rule" },
  prediction: { label: "Estimate", title: "A prediction of how full the lot will be", className: "src-chip src-estimate" },
  reports: { label: "Student reports", title: "Based on recent reports from other students", className: "src-chip" },
  schedule: { label: "Bus schedule", title: "Scheduled bus times, not live tracking", className: "src-chip" },
  traffic: { label: "Traffic", title: "Drive time with traffic, from TomTom", className: "src-chip" },
  maps: { label: "Google Maps", title: "Place information from Google Maps", className: "src-chip" },
};

// Lines that answer "where do I park?" get the guide-sign treatment.
const SIGN_LABEL = /^(recommendation|recommended|park at|where to park|best (lot|option)|plan)$/i;

function Spans({ spans }: { spans: Span[] }) {
  return (
    <>
      {spans.map((s, i) => {
        const content = s.bold ? <strong className="font-extrabold">{s.text}</strong> : s.text;
        return s.href ? (
          <a key={i} href={s.href} target="_blank" rel="noreferrer" className="link">
            {content}
          </a>
        ) : (
          <span key={i}>{content}</span>
        );
      })}
    </>
  );
}

function Sources({ sources }: { sources: SourceTag[] }) {
  if (!sources.length) return null;
  return (
    <span className="ml-1.5 inline-flex flex-wrap gap-1 align-[1px]">
      {sources.map((s) => (
        <span key={s} className={SOURCE[s].className} title={SOURCE[s].title}>
          <span className="sr-only">Source: </span>
          {SOURCE[s].label}
        </span>
      ))}
    </span>
  );
}

function SignLine({ line }: { line: Line }) {
  return (
    <div className="sign settle">
      <div className="sign-face !px-4 !py-3">
        <p className="text-[13px] font-semibold text-on-sign-muted">{line.label}</p>
        <p className="text-[19px] font-extrabold leading-snug">
          <Spans spans={line.spans} />
        </p>
        {!!line.sources.length && (
          <p className="mt-1.5 flex flex-wrap gap-1">
            {line.sources.map((s) => (
              <span key={s} className="src-chip src-on-sign" title={SOURCE[s].title}>
                <span className="sr-only">Source: </span>
                {SOURCE[s].label}
              </span>
            ))}
          </p>
        )}
      </div>
    </div>
  );
}

/** Renders a model reply: light markdown becomes real formatting, source tags become chips. */
export function AnswerBody({ text }: { text: string }) {
  const blocks = parseAnswer(text);
  return (
    <div className="space-y-3">
      {blocks.map((b, i) => {
        if (b.kind === "note") {
          return (
            <p key={i} className="border-l-[3px] border-curb pl-2.5 text-[13px] leading-snug text-muted">
              These permit rules are a pilot draft.{" "}
              <a href="https://rudots.rutgers.edu" target="_blank" rel="noreferrer" className="link font-semibold">
                Confirm on rudots.rutgers.edu
              </a>
            </p>
          );
        }
        if (b.kind === "para") {
          if (b.line.label && SIGN_LABEL.test(b.line.label)) return <SignLine key={i} line={b.line} />;
          return (
            <p key={i} className={`leading-relaxed ${i === 0 ? "text-[18px]" : "text-[16px]"}`}>
              {b.line.label && <span className="font-bold">{b.line.label}: </span>}
              <Spans spans={b.line.spans} />
              <Sources sources={b.line.sources} />
            </p>
          );
        }
        const signItems = b.items.filter((it) => it.label && SIGN_LABEL.test(it.label));
        const rest = b.items.filter((it) => !signItems.includes(it));
        return (
          <div key={i} className="space-y-3">
            {signItems.map((it, j) => (
              <SignLine key={j} line={it} />
            ))}
            {!!rest.length && (
              <ul className="answer-rows">
                {rest.map((it, j) => (
                  <li key={j} className={it.label ? "answer-row" : "answer-row answer-row-plain"}>
                    {it.label && <span className="answer-label">{it.label}</span>}
                    <span className="leading-relaxed">
                      <Spans spans={it.spans} />
                      <Sources sources={it.sources} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
