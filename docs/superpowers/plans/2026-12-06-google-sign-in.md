# Google sign-in Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Google sign-in that saves the student's profile to their account; signed-out profiles last one visit.

**Architecture:** Link Google to the anonymous Firebase user; `/api/profile` (Google-linked tokens only) reads/writes Firestore `profiles/{hashedId}`; the client picks session, local or account storage by sign-in state.

**Tech Stack:** Next.js 16, firebase 13 (client), firebase-admin 14, Vitest.

**Spec:** docs/superpowers/specs/2026-12-06-google-sign-in-design.md

## Global Constraints

- No Google name/email stored server-side. All database access through the server.
- `useProfile()` keeps its `[profile | null, update]` shape; `update` now returns `Promise<void>`.
- The owner commits; no commits by the implementer.

## Review Focus

- A profile POST from an anonymous (not Google-linked) token must be rejected (401), not saved.
- Malformed profile bodies (unknown permit, 500 classes, huge strings, wrong types) must be rejected or trimmed, never stored as-is.
- "Save and see my plan" navigates away immediately: the server save must finish first.
- Home redirects to onboarding when there's no permit: it must not do so while a signed-in profile is still loading.
- Sign out on a shared phone must leave no profile behind.

---

### Task 1: Profile validation (shared)
**Files:** Create `lib/profileSchema.ts`, `lib/profileSchema.test.ts`; move `Profile` to `lib/types.ts`.
- **Produces:** `sanitizeProfile(raw: unknown): Profile | null`, `EMPTY_PROFILE`.
- [ ] Tests: valid profile round-trips; unknown permit → null; combined `a+b` permit accepted when both parts exist; commute outside 0–180 → null commute; > 20 classes trimmed to 20; bad class (no building / bad time / days outside 0–6) dropped; strings capped; non-object → null.

### Task 2: Server: account identity, store, route
**Files:** `lib/server/identity.ts` (`accountFrom(req): Promise<string>`), `lib/store/{types,firestore,memory}.ts` (`getProfile`, `putProfile`, `deleteProfile`), `lib/server/store.ts` (bump STORE_VERSION), create `app/api/profile/route.ts` (GET → `{ profile }`; POST `{ profile }` saves, `{ profile: null }` deletes).
- [ ] `accountFrom`: 503 without Firebase Admin; 401 unless `decoded.firebase.identities["google.com"]`.
- [ ] Rate-limit writes (30/min per account); 400 when `sanitizeProfile` rejects.

### Task 3: Client account + profile storage
**Files:** `lib/client/identity.ts` (export `firebaseAuth`, `firebaseEnabled`; finish redirect sign-ins), create `lib/client/account.ts` (`useAccount`, `signInWithGoogle`, `signOutOfAccount`), rewrite `lib/client/profile.ts` storage.
- [ ] Popup → redirect fallback; `credential-already-in-use` → sign in with that credential; token refresh so listeners update.

### Task 4: UI, proxy, docs
**Files:** create `components/AccountCard.tsx`; `app/onboarding/page.tsx` (card at top, await save, erase also deletes account profile); `next.config.ts` rewrites; `apphosting.yaml` authDomain; `app/privacy/page.tsx`; `README.md`.
- [ ] Verify in the browser with Firebase off (sign-in hidden, profile persists as before) and with a mocked signed-out state; `npm test`, typecheck, build.
