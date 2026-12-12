// Where a student drives from, as a ZIP code. No data import here, so the Profile screen
// can load data/zips.json only when someone types in the town box.

/** [zip, town, state, lat, lng], as in data/zips.json. */
export type ZipRow = [string, string, string, number, number];

export const zipLabel = ([zip, town, state]: ZipRow) => `${town}, ${state} ${zip}`;

/** Matches for a ZIP prefix ("088") or a town name ("edison", "Edison, NJ"). Names that start with the text come first. */
export function searchZips(rows: ZipRow[], query: string, limit = 6): ZipRow[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  if (/^\d+$/.test(q)) return rows.filter((r) => r[0].startsWith(q)).slice(0, limit);
  const label = (r: ZipRow) => zipLabel(r).toLowerCase();
  const starts = rows.filter((r) => label(r).startsWith(q));
  const contains = rows.filter((r) => !label(r).startsWith(q) && label(r).includes(q));
  // New Jersey first: that's where nearly every commuter drives from.
  const njFirst = (list: ZipRow[]) => [...list.filter((r) => r[2] === "NJ"), ...list.filter((r) => r[2] !== "NJ")];
  return [...njFirst(starts), ...njFirst(contains)].slice(0, limit);
}
