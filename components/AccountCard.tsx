"use client";
import { useState } from "react";
import { signInErrorMessage, signInWithGoogle, useAccount } from "@/lib/client/account";
import { carriedOverProfile, signOutAndForget } from "@/lib/client/profile";

/**
 * Top of the Profile screen: sign in with Google to keep the profile, or who you're signed in as.
 * `beforeSignIn` lets the screen store what's typed so far, so signing in doesn't lose it.
 */
export function AccountCard({ beforeSignIn }: { beforeSignIn?: () => Promise<void> | void }) {
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Local dev without Firebase has no sign-in; while loading, show nothing rather than flash the wrong state.
  if (!account || account.status === "unavailable") return null;

  if (account.status === "signedIn") {
    const who = account.name ?? account.email ?? "your Google account";
    return (
      <section className="panel panel-pad flex items-center gap-3" aria-label="Your account">
        {account.photoURL ? (
          // eslint-disable-next-line @next/next/no-img-element -- a Google avatar URL, not a local asset
          <img src={account.photoURL} alt="" referrerPolicy="no-referrer" className="h-10 w-10 flex-none rounded-full" />
        ) : (
          <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-asphalt text-[17px] font-bold text-white" aria-hidden>
            {who.charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{who}</p>
          <p className="text-[13px] text-muted">
            {account.email && account.name ? <span className="block truncate">{account.email}</span> : null}
            Your profile is saved to your account.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-quiet !min-h-11 flex-none !px-3 !py-2 text-[15px]"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await signOutAndForget();
            } finally {
              setBusy(false);
            }
          }}
        >
          Sign out
        </button>
      </section>
    );
  }

  const carried = carriedOverProfile();
  return (
    <section className="panel panel-pad space-y-3" aria-labelledby="account-head">
      <div className="space-y-1">
        <h2 id="account-head" className="text-[17px] font-bold">
          {carried ? "Sign in to keep your profile" : "Save your profile"}
        </h2>
        <p className="text-[15px] text-muted">
          {carried
            ? "Your permit and classes from before are here for this visit only. Sign in with Google to keep them on any device."
            : "Sign in with Google to keep your permit and classes on any device. Without signing in, they're kept only until you close ParkSmart."}
        </p>
      </div>
      <button
        type="button"
        className="btn btn-quiet w-full gap-2.5 !min-h-12 text-[16px]"
        disabled={busy}
        aria-busy={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await beforeSignIn?.();
            await signInWithGoogle();
          } catch (e) {
            setError(signInErrorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <GoogleG />
        {busy ? "Signing in…" : "Sign in with Google"}
      </button>
      {error && (
        <p className="profile-error text-[14px] font-semibold" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Google's "G" mark, per Google's sign-in branding guidelines. */
function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5 flex-none" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}
