# Deploy on Firebase App Hosting: design

Short design (small change). Approved 2026-12-05.

## Intent

Host RU ParkSmart on Firebase App Hosting (all-Google stack for the Gemini case study, due Dec 7), deployed on every push to GitHub. Hard requirement from the owner: it must never charge them. Google has no hard spending cap, so the goal is to stay inside every free allowance by construction and get alerted immediately if not.

## Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| Cloudflare Workers (OpenNext) | Free, never charges; but `firebase-admin` likely fails on Workers, so Firestore and token checks need a rewrite two days before the deadline | Rejected |
| Vercel Hobby | No card, never charges, zero code changes | Recommended for the no-charge rule; owner chose App Hosting instead |
| **Firebase App Hosting** | Node runtime, `firebase-admin` works as-is, GitHub push-to-deploy; needs the Blaze plan (card) and has no hard cap | **Chosen** |

## Decisions

- `apphosting.yaml` in the repo: `minInstances: 0`, `maxInstances: 1` (caps compute if traffic spikes; the in-memory rate limiter also stays accurate with one instance).
- Public values (`NEXT_PUBLIC_*`, `GEMINI_MODEL`, `ENABLE_MAPS_GROUNDING`, `VAPID_SUBJECT`) are plain values in the file; only five secrets go to Secret Manager: `GEMINI_API_KEY`, `PILOT_ADMIN_TOKEN`, `ID_HASH_SALT`, `VAPID_PRIVATE_KEY`, `CRON_SECRET`.
- No `FIREBASE_SERVICE_ACCOUNT` on App Hosting: the server uses Application Default Credentials (`initializeApp()` with no arguments) when it runs on Google infrastructure. Locally the JSON still works; with neither, the in-memory store remains.
- Check-in cron stays on cron-job.org (no extra billed Google service).
- `VAPID_SUBJECT` loses its hard-coded vercel.app fallback; push counts as unconfigured without it.
- README deploy section rewritten for App Hosting, including the cost guards: Gemini key in a separate project **without** billing, a $1 budget alert, optional billing kill switch.

## Unverified, left to the first deploy

- App Hosting support for Next.js 16.4.
- Secret Manager's free allowance (believed to be 6 active secret versions).
- Whether the App Hosting compute service account can read/write Firestore and verify ID tokens without extra IAM roles.
