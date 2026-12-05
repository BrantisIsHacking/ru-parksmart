export type AdminCredentialMode = "service-account" | "google-default" | "none";

/**
 * How the Firebase Admin SDK should authenticate:
 * - "service-account": FIREBASE_SERVICE_ACCOUNT holds the key JSON (local dev, non-Google hosts).
 * - "google-default": running on Google infrastructure (Firebase App Hosting / Cloud Run set
 *   K_SERVICE; App Hosting also sets FIREBASE_CONFIG), which provides credentials automatically.
 * - "none": no Firebase configured; the server falls back to the in-memory store.
 */
export function adminCredentialMode(env: Record<string, string | undefined>): AdminCredentialMode {
  if (env.FIREBASE_SERVICE_ACCOUNT) return "service-account";
  if (env.K_SERVICE || env.FIREBASE_CONFIG) return "google-default";
  return "none";
}
