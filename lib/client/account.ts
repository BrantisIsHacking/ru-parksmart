"use client";
// Google sign-in. The student's anonymous account is linked to Google, so it keeps the
// same id (their reports and trips stay theirs) and their profile can be saved to it.
// The name and email shown on the Profile screen come from Firebase on this device only.
import {
  GoogleAuthProvider,
  linkWithPopup,
  linkWithRedirect,
  onIdTokenChanged,
  signInAnonymously,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from "firebase/auth";
import { useEffect, useState } from "react";
import { firebaseAuth, firebaseEnabled } from "./identity";

export type Account =
  | { status: "unavailable" } // Firebase isn't configured (local dev): no sign-in
  | { status: "signedOut" }
  | { status: "signedIn"; name: string | null; email: string | null; photoURL: string | null };

function accountOf(user: User | null): Account {
  const google = user?.providerData.find((p) => p.providerId === "google.com");
  if (!user || user.isAnonymous || !google) return { status: "signedOut" };
  return { status: "signedIn", name: google.displayName ?? user.displayName, email: google.email ?? user.email, photoURL: google.photoURL ?? user.photoURL };
}

let current: Account | null = firebaseEnabled ? null : { status: "unavailable" };
const listeners = new Set<(a: Account) => void>();
let watching = false;

function publish(a: Account) {
  current = a;
  for (const fn of listeners) fn(a);
}

function watch() {
  if (watching || !firebaseEnabled) return;
  watching = true;
  // onIdTokenChanged (not onAuthStateChanged): linking Google keeps the same user, so only a token refresh reports it.
  firebaseAuth().then(
    (auth) => onIdTokenChanged(auth, (user) => publish(accountOf(user))),
    // Firebase unreachable or misconfigured: carry on signed out (this visit only) rather than load forever.
    () => publish({ status: "signedOut" }),
  );
}

/** The current account, or null until Firebase has loaded. */
export function useAccount(): Account | null {
  const [account, setAccount] = useState<Account | null>(current);
  useEffect(() => {
    listeners.add(setAccount);
    watch();
    if (current) setAccount(current);
    return () => {
      listeners.delete(setAccount);
    };
  }, []);
  return account;
}

/** Resolves once the sign-in state is known. */
export function accountReady(): Promise<Account> {
  if (current) return Promise.resolve(current);
  return new Promise((resolve) => {
    const once = (a: Account) => {
      listeners.delete(once);
      resolve(a);
    };
    listeners.add(once);
    watch();
  });
}

/** Friendly text for a failed sign-in, or null when the student just closed the window. */
export function signInErrorMessage(e: unknown): string | null {
  const code = (e as { code?: string }).code ?? "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/user-cancelled") return null;
  if (code === "auth/unauthorized-domain" || code === "auth/operation-not-allowed") return "Google sign-in isn't set up for this site yet.";
  if (code === "auth/network-request-failed") return "No connection. Check your internet and try again.";
  return "Google sign-in didn't work. Try again.";
}

/**
 * Sign in with Google. Tries a popup; if the browser blocks it, falls back to a full-page
 * redirect (the page reloads and lib/client/identity.ts finishes the sign-in).
 */
export async function signInWithGoogle(): Promise<void> {
  const auth = await firebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const user = auth.currentUser;
  try {
    if (user?.isAnonymous) await linkWithPopup(user, provider);
    else await signInWithPopup(auth, provider);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "auth/credential-already-in-use") {
      // This Google account already has a ParkSmart profile (another phone): switch to it.
      const cred = GoogleAuthProvider.credentialFromError(e as never);
      if (!cred) throw e;
      await signInWithCredential(auth, cred);
    } else if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
      if (user?.isAnonymous) await linkWithRedirect(user, provider);
      else await signInWithRedirect(auth, provider);
      return;
    } else {
      throw e;
    }
  }
  // Refresh the token so the server sees the Google link and listeners update.
  await auth.currentUser?.getIdToken(true);
}

/** Sign out and start a fresh anonymous session (nothing of the account stays on this device). */
export async function signOutOfAccount(): Promise<void> {
  const auth = await firebaseAuth();
  await signOut(auth);
  await signInAnonymously(auth);
}
