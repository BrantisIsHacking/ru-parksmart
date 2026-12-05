import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

import { adminCredentialMode } from "./adminCredentials";

let app: App | null | undefined;

/** Firebase Admin app, or null when Firebase is not configured (see adminCredentialMode). */
export function adminApp(): App | null {
  if (app !== undefined) return app;
  const mode = adminCredentialMode(process.env);
  if (mode === "none") {
    app = null;
  } else if (mode === "google-default") {
    // Firebase App Hosting: project and credentials come from the environment.
    app = getApps()[0] ?? initializeApp();
  } else {
    const creds = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT!);
    app = getApps()[0] ?? initializeApp({ credential: cert(creds), projectId: creds.project_id });
  }
  return app;
}

export const adminDb = () => {
  const a = adminApp();
  return a ? getFirestore(a) : null;
};

export const adminAuth = () => {
  const a = adminApp();
  return a ? getAuth(a) : null;
};
