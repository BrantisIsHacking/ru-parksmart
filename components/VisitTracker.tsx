"use client";
import { useEffect } from "react";
import { track } from "@/lib/client/identity";

const KEY = "rups.visitDay";
let lastDay: string | null = null;

/** Counts a visit once per day per open tab, on any student screen, so /pilot can show how many people use the app. */
export function VisitTracker() {
  useEffect(() => {
    const visit = () => {
      // /pilot is the team's dashboard: opening it isn't a student visit.
      if (document.visibilityState !== "visible" || window.location.pathname.startsWith("/pilot")) return;
      const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
      try {
        lastDay ??= sessionStorage.getItem(KEY);
      } catch {}
      if (lastDay === today) return;
      lastDay = today;
      try {
        sessionStorage.setItem(KEY, today);
      } catch {}
      track("visit");
    };
    visit();
    // An installed app can stay open for days: count again when it's reopened on a new day.
    document.addEventListener("visibilitychange", visit);
    return () => document.removeEventListener("visibilitychange", visit);
  }, []);
  return null;
}
