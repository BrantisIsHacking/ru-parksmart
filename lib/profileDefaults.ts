import type { Profile } from "./types";

// Kept apart from profileSchema.ts, which loads the campus data: browser code imports
// this file, and must not pull the permit rules and lot lists into every page.
export const EMPTY_PROFILE: Profile = {
  permitId: null,
  commuteMin: null,
  homeZip: null,
  classes: [],
  lastLotId: null,
  decisions: 0,
  ratedSatisfaction: false,
};
