"use client";
// Where the student's profile lives:
// - Signed in with Google: saved to their account (server, Firestore), with a copy on this
//   device so the app starts fast. Every edit is sent to the server.
// - Signed out: this visit only (sessionStorage). It survives reloads but not closing the app.
// - Local dev without Firebase: this device (localStorage), as before sign-in existed.
import { useEffect, useRef, useState } from "react";
import { EMPTY_PROFILE } from "../profileDefaults";
import { profileAfterSignIn, type ProfileCache } from "../profileSync";
import type { ClassEntry, Profile } from "../types";
import { accountReady, signOutOfAccount, useAccount, type Account } from "./account";
import { clearCheckinData } from "./checkin";
import { api, firebaseEnabled } from "./identity";

export type { Profile } from "../types";
export { EMPTY_PROFILE } from "../profileDefaults";

/** sessionStorage when signed out; localStorage in dev and in versions before sign-in. */
const KEY = "rups.profile.v1";
/** localStorage: the signed-in profile's device copy (ProfileCache). */
const ACCOUNT_KEY = "rups.profile.account.v1";
/** sessionStorage: this visit's profile came from the old on-device storage. */
const CARRIED_KEY = "rups.profile.carried";

function read<T>(store: Storage | undefined, key: string): T | null {
  try {
    const raw = store?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(store: Storage | undefined, key: string, value: unknown) {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode or full: the profile lasts while the page is open */
  }
}
function remove(store: Storage | undefined, key: string) {
  try {
    store?.removeItem(key);
  } catch {}
}
const session = () => (typeof window === "undefined" ? undefined : window.sessionStorage);
const local = () => (typeof window === "undefined" ? undefined : window.localStorage);
const withDefaults = (p: Partial<Profile> | null): Profile | null => (p ? { ...EMPTY_PROFILE, ...p } : null);

/**
 * Profiles saved on the device by the version before sign-in move to this visit only,
 * so the student isn't left with nothing; the Profile screen asks them to sign in to keep it.
 */
function carryOverDeviceProfile() {
  if (!firebaseEnabled) return;
  const old = read<Profile>(local(), KEY);
  if (!old) return;
  if (!read(session(), KEY)) {
    write(session(), KEY, old);
    write(session(), CARRIED_KEY, true);
  }
  remove(local(), KEY);
}

/** True when this visit's profile was carried over from the old on-device storage. */
export function carriedOverProfile(): boolean {
  return !!read<boolean>(session(), CARRIED_KEY);
}

// Server saves run one at a time, in order, so an older save can't land after a newer one.
let saving: Promise<unknown> = Promise.resolve();
function saveToAccount(p: Profile): Promise<void> {
  write(local(), ACCOUNT_KEY, { profile: p, dirty: true } satisfies ProfileCache);
  const run = saving.then(async () => {
    await api("/api/profile", { profile: p });
    // Only clear "dirty" if nothing newer was written meanwhile.
    const cache = read<ProfileCache>(local(), ACCOUNT_KEY);
    if (cache && JSON.stringify(cache.profile) === JSON.stringify(p)) write(local(), ACCOUNT_KEY, { profile: p, dirty: false });
  });
  saving = run.catch(() => {});
  return run;
}

/** Load the profile for the signed-in account (see profileAfterSignIn). */
async function loadAccountProfile(): Promise<Profile> {
  const cache = read<ProfileCache>(local(), ACCOUNT_KEY);
  const visit = withDefaults(read<Profile>(session(), KEY));
  let remote: Profile | null;
  try {
    remote = withDefaults((await api<{ profile: Profile | null }>("/api/profile")).profile);
  } catch {
    // Offline or server trouble: keep using the device copy.
    return withDefaults(cache?.profile ?? null) ?? visit ?? EMPTY_PROFILE;
  }
  const { profile, upload } = profileAfterSignIn({ remote, cache, visit });
  remove(session(), KEY);
  remove(session(), CARRIED_KEY);
  if (upload) await saveToAccount(profile).catch(() => {});
  else write(local(), ACCOUNT_KEY, { profile, dirty: false } satisfies ProfileCache);
  return profile;
}

/** Clear every copy of the profile on this device (not the account's saved copy). */
function clearDeviceProfile() {
  remove(local(), KEY);
  remove(local(), ACCOUNT_KEY);
  remove(session(), KEY);
  remove(session(), CARRIED_KEY);
}

/**
 * "Erase my data": deletes the account's saved profile (if signed in), signs out, and
 * clears this device's profile, anonymous id and check-in settings.
 */
export async function eraseProfile(): Promise<void> {
  const account = firebaseEnabled ? await accountReady() : null;
  if (account?.status === "signedIn") {
    await saving.catch(() => {});
    await api("/api/profile", { profile: null });
    await signOutOfAccount();
  }
  clearDeviceProfile();
  remove(local(), "rups.anonId");
  clearCheckinData();
}

/** Sign out: the profile stays in the account, and leaves this device. */
export async function signOutAndForget(): Promise<void> {
  await saving.catch(() => {});
  await signOutOfAccount();
  clearDeviceProfile();
}

/**
 * [profile | null while loading, update]. `update` resolves once the change is stored
 * (for a signed-in student, once the server has it): await it before leaving the page.
 */
export function useProfile(): [Profile | null, (patch: Partial<Profile>) => Promise<void>] {
  const [profile, setProfile] = useState<Profile | null>(null);
  const current = useRef<Profile | null>(null);
  const account = useAccount();
  const accountNow = useRef<Account | null>(account);
  accountNow.current = account;

  const show = (p: Profile) => {
    current.current = p;
    setProfile(p);
  };

  // Fast start: dev keeps the device copy; a signed-in device shows its copy while the server answers.
  useEffect(() => {
    if (!firebaseEnabled) {
      show(withDefaults(read<Profile>(local(), KEY)) ?? EMPTY_PROFILE);
      return;
    }
    carryOverDeviceProfile();
    const cache = read<ProfileCache>(local(), ACCOUNT_KEY);
    if (cache) show(withDefaults(cache.profile)!);
  }, []);

  const status = account?.status;
  useEffect(() => {
    if (!status || status === "unavailable") return;
    let live = true;
    if (status === "signedOut") {
      remove(local(), ACCOUNT_KEY);
      show(withDefaults(read<Profile>(session(), KEY)) ?? EMPTY_PROFILE);
    } else {
      void loadAccountProfile().then((p) => live && show(p));
    }
    return () => {
      live = false;
    };
  }, [status]);

  const update = async (patch: Partial<Profile>) => {
    const next = { ...(current.current ?? EMPTY_PROFILE), ...patch };
    show(next);
    if (!firebaseEnabled) return write(local(), KEY, next);
    if (accountNow.current?.status === "signedIn") return saveToAccount(next);
    write(session(), KEY, next);
  };
  return [profile, update];
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function describeClasses(classes: ClassEntry[]): string {
  return classes
    .map((c) => {
      const room = c.buildingCode && c.room ? ` (${c.buildingCode}-${c.room})` : "";
      return `${c.course ? c.course + " " : ""}${c.building}${room}${c.campus ? ` [${c.campus}]` : ""} ${c.days.map((d) => DAY[d]).join("/")} ${c.start}`;
    })
    .join("; ");
}
