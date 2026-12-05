# Firebase App Hosting deploy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the repo deploy on Firebase App Hosting from GitHub, inside the free allowances.

**Architecture:** An `apphosting.yaml` holds run limits, public env values and Secret Manager references. The Admin SDK picks its credentials from the environment: service-account JSON, else Google default credentials on Google infrastructure, else none (in-memory store).

**Tech Stack:** Next.js 16, firebase-admin 14, Vitest.

**Spec:** docs/superpowers/specs/2026-12-05-firebase-app-hosting-design.md

## Global Constraints

- `maxInstances: 1`, `minInstances: 0`.
- Exactly five secrets: `GEMINI_API_KEY`, `PILOT_ADMIN_TOKEN`, `ID_HASH_SALT`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`.
- The owner commits; no commits by the implementer.

## Review Focus

- Local dev with no Firebase env at all must still use the in-memory store (not try default credentials and crash).
- A malformed `FIREBASE_SERVICE_ACCOUNT` must still fail loudly, not silently fall back.
- On App Hosting, both `K_SERVICE` and `FIREBASE_CONFIG` may be set; either alone must select default credentials.

---

### Task 1: Credential selection

**Files:**
- Create: `lib/server/adminCredentials.ts`, `lib/server/adminCredentials.test.ts`
- Modify: `lib/server/firebaseAdmin.ts`, `lib/server/store.ts`, `app/pilot/page.tsx:97`

**Interfaces:**
- Produces: `adminCredentialMode(env: Record<string, string | undefined>): "service-account" | "google-default" | "none"`

- [ ] Test: JSON set → `"service-account"` (even when `K_SERVICE` is set); `K_SERVICE` or `FIREBASE_CONFIG` set → `"google-default"`; empty env → `"none"`; empty-string JSON counts as unset.
- [ ] Implement; `adminApp()` uses `cert(JSON)` / `initializeApp()` / `null` by mode.
- [ ] Update the in-memory warning texts to name both options.
- [ ] `npm test`, `npm run typecheck` pass.

### Task 2: Push subject

**Files:** Modify `lib/server/push.ts`

- [ ] `configurePush()` throws "VAPID keys are not configured" when `VAPID_SUBJECT` is also missing; no vercel.app fallback.

### Task 3: apphosting.yaml + docs

**Files:** Create `apphosting.yaml`; modify `README.md`, `.env.example`

- [ ] `apphosting.yaml` with runConfig limits, plain values (placeholders the owner fills for `NEXT_PUBLIC_FIREBASE_*`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`) and the five secrets at `RUNTIME`.
- [ ] README: replace Vercel deploy steps with App Hosting steps and cost guards.
- [ ] `npm run build` passes.
