// Builds data/zips.json: ZIP codes within a commute of New Brunswick, with town names and
// center points. Students pick one so the plan can look up traffic without an address.
//
// Source: GeoNames postal codes (https://download.geonames.org/export/zip/US.zip, CC BY 4.0).
// Download and unzip it, then: node scripts/import-zips.mjs path/to/US.txt
import { readFile, writeFile } from "node:fs/promises";

const CAMPUS = { lat: 40.5005, lng: -74.4495 };
const MAX_KM = 120;
const STATES = new Set(["NJ", "NY", "PA"]);

const km = (lat, lng) => {
  const rad = Math.PI / 180;
  const h = Math.sin(((lat - CAMPUS.lat) * rad) / 2) ** 2 + Math.cos(CAMPUS.lat * rad) * Math.cos(lat * rad) * Math.sin(((lng - CAMPUS.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};

const rows = new Map();
for (const line of (await readFile(process.argv[2], "utf8")).split(/\r?\n/)) {
  const [, zip, town, , state, , , , , latS, lngS] = line.split("\t");
  const lat = Number(latS);
  const lng = Number(lngS);
  if (!STATES.has(state) || !/^\d{5}$/.test(zip) || !lat || !lng || km(lat, lng) > MAX_KM || rows.has(zip)) continue;
  rows.set(zip, [zip, town, state, Number(lat.toFixed(4)), Number(lng.toFixed(4))]);
}
const zips = [...rows.values()].sort((a, b) => a[0].localeCompare(b[0]));
const body = zips.map((z) => "    " + JSON.stringify(z)).join(",\n");
await writeFile(
  "data/zips.json",
  `{\n  "_note": "[zip, town, state, lat, lng] within ${MAX_KM} km of New Brunswick. GeoNames postal codes, CC BY 4.0, by scripts/import-zips.mjs.",\n  "zips": [\n${body}\n  ]\n}\n`,
);
console.log(`${zips.length} ZIP codes`);
