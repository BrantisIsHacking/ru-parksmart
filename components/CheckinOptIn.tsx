"use client";

export function CheckinOptIn({ onChoose }: { onChoose: (on: boolean) => void }) {
  return (
    <section className="panel panel-pad space-y-3" aria-labelledby="optin-q">
      <div className="space-y-1">
        <p id="optin-q" className="text-[17px] font-bold leading-snug">
          Get a one-question check-in after you park?
        </p>
        <p className="text-[15px] text-muted">We&apos;ll ask whether you found a spot. Your answer makes the predictions better for everyone.</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn btn-primary" onClick={() => onChoose(true)}>
          Turn on
        </button>
        <button className="btn btn-quiet" onClick={() => onChoose(false)}>
          Not now
        </button>
      </div>
    </section>
  );
}
