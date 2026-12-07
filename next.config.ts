import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // firebase-admin pulls in Node-only modules; keep it out of the bundle.
  serverExternalPackages: ["firebase-admin"],

  // Google sign-in on Safari/iPhone: browsers that block third-party storage can't finish a
  // sign-in through <project>.firebaseapp.com. Serving Firebase's auth pages from this site's
  // own domain fixes that (Firebase "redirect best practices", option 3). The deployed
  // NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN must then be this site's domain (apphosting.yaml).
  async rewrites() {
    const project = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!project) return [];
    return [
      { source: "/__/auth/:path*", destination: `https://${project}.firebaseapp.com/__/auth/:path*` },
    ];
  },
};

export default nextConfig;
