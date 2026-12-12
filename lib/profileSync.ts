import { EMPTY_PROFILE } from "./profileDefaults";
import type { Profile } from "./types";

/** The device's copy of a signed-in profile; dirty = the last save didn't reach the server. */
export interface ProfileCache {
  profile: Profile;
  dirty: boolean;
}

const hasContent = (p: Profile | null): p is Profile => !!p && (!!p.permitId || p.classes.length > 0 || p.commuteMin !== null || !!p.homeZip);

/**
 * Which profile a student sees after signing in (or loading signed in), and whether it
 * must be saved to their account:
 * 1. an unsent local edit wins, and is sent;
 * 2. else the account's saved profile;
 * 3. else what they entered this visit before signing in, saved to the new account;
 * 4. else an empty profile.
 */
export function profileAfterSignIn(s: { remote: Profile | null; cache: ProfileCache | null; visit: Profile | null }): { profile: Profile; upload: boolean } {
  if (s.cache?.dirty) return { profile: s.cache.profile, upload: true };
  if (s.remote) return { profile: s.remote, upload: false };
  if (hasContent(s.visit)) return { profile: s.visit, upload: true };
  return { profile: EMPTY_PROFILE, upload: false };
}
