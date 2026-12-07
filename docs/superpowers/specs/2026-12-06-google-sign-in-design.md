# Google sign-in that saves the profile: design

Short design. Approved 2026-12-06.

## Intent

Requested by the team lead: students sign in with Google to keep their profile (permit, drive time, classes) and edit it later, on any device. Signed-out students can still enter a permit and schedule, but it is not kept for their next visit.

## Approaches

| Approach | Trade-off | Outcome |
|---|---|---|
| **Link Google to the existing anonymous Firebase account; profile stored server-side** (`/api/profile` → Firestore `profiles/{hashedId}`) | Same uid, so the hashed reporter id and pilot history carry over; keeps "only the server touches the database" | **Chosen** |
| Browser writes Firestore directly with owner-only security rules | Breaks the server-only database rule; new rules to get right | Rejected |
| Google-only accounts (drop anonymous auth) | Signed-out students could no longer report or plan | Rejected |

## Decisions

- Signed out: profile in `sessionStorage` (survives reloads in the tab, gone next visit). A profile saved on the phone by the old version is moved there once, with a prompt to sign in to keep it.
- Signed in: server is the source of truth, cached in `localStorage` for a fast start. Every edit is saved to the server; a failed save marks the cache dirty and is retried on the next load.
- First sign-in: if the account has no saved profile, what the student entered this visit is saved to it; otherwise the saved profile wins.
- The Google account already belongs to another ParkSmart id (second device): sign in to that account instead.
- Server accepts a profile only from a token whose `firebase.identities` include `google.com`, and validates it (known permit ids, 0–180 min drive, ≤ 20 classes, bounded strings).
- We never store the Google name or email; the Profile screen shows them from the Firebase client.
- Sign out: Firebase sign-out, then a fresh anonymous session; local profile copies are cleared. "Erase my data" also deletes the saved profile and signs out.
- Sign-in uses a popup, falling back to redirect when popups are blocked. For iPhone/Safari, `/__/auth/*` and `/__/firebase/*` are proxied to `<project>.firebaseapp.com` via Next.js rewrites, and the deployed `authDomain` is the site's own domain (Firebase "redirect best practices", option 3).
- Without Firebase configured (local dev), sign-in is hidden and the profile stays in `localStorage` as before.
- Privacy page and README updated.

## Left to verify on a real phone

- Popup and redirect sign-in on iOS Safari and the home-screen app.
