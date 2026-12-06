/**
 * Self-check for the Analytics map: pnpm tsx scripts/geo-analytics-check.ts
 * Pure logic plus the committed Ghana shapes; no database.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { geoArea, type GeoPermissibleObjects } from "d3-geo";
import { flag, geographyOf, regionKey } from "../src/lib/geo-analytics";

const gh = { id: "c-gh", code: "GH", name: "Ghana" };
const us = { id: "c-us", code: "US", name: "United States" };
const accra = { id: "r-acc", name: "Greater Accra" };
const kumasi = { id: "t-kum", name: "Kumasi", lat: 6.69, lng: -1.62 };

const report = geographyOf([
  { country: gh, region: accra, city: null },
  { country: gh, region: accra, city: kumasi },
  { country: gh, region: null, city: null },
  { country: us, region: null, city: null },
  { country: null, region: null, city: null },
]);
assert.equal(report.total, 5);
assert.equal(report.unknown, 1);
assert.deepEqual(report.countries.map((c) => [c.code, c.count]), [["GH", 3], ["US", 1]]);
assert.deepEqual(report.regions, [{ id: "r-acc", name: "Greater Accra", countryCode: "GH", count: 2 }]);
assert.deepEqual(report.cities.map((c) => [c.name, c.countryCode, c.count]), [["Kumasi", "GH", 1]]);

assert.equal(regionKey("Greater Accra Region"), regionKey("greater accra"));
assert.equal(regionKey("Bono-East"), regionKey("Bono East"));
assert.equal(regionKey("Québec"), regionKey("Quebec"));
assert.equal(regionKey("Western Cape Province"), regionKey("Western Cape"));
assert.equal(flag("GH"), "🇬🇭");
assert.equal(flag("-99"), "");

// Every Ghana region in the Region table (regions_rows.csv) has a shape.
const GHANA_ID = "20ff46c3-5b02-40f2-ab4d-e7fd2909b281";
const dbRegions = readFileSync("regions_rows.csv", "utf8")
  .split("\n")
  .filter((line) => line.split(",")[1] === GHANA_ID)
  .map((line) => line.split(",")[2]);
const shapes = new Set(
  (JSON.parse(readFileSync("public/geo/regions/GH.json", "utf8")) as { features: { properties: { name: string } }[] })
    .features.map((f) => regionKey(f.properties.name)),
);
assert.equal(dbRegions.length, 16);
for (const name of dbRegions) assert.ok(shapes.has(regionKey(name)), `No shape for Ghana region "${name}"`);

// Every shape is wound the way d3-geo expects (else it fills the whole globe).
const regionFiles = readdirSync("public/geo/regions").map((f) => `public/geo/regions/${f}`);
assert.ok(regionFiles.length > 150, `only ${regionFiles.length} region files`);
for (const file of [...regionFiles, "public/geo/world.json"]) {
  const { features } = JSON.parse(readFileSync(file, "utf8")) as { features: { id: string; geometry: GeoPermissibleObjects }[] };
  for (const f of features) assert.ok(geoArea(f.geometry) < 2 * Math.PI, `${file}: ${f.id} is wound inside-out`);
}

// World shapes join on ISO alpha-2 codes.
const world = JSON.parse(readFileSync("public/geo/world.json", "utf8")) as { features: { id: string }[] };
assert.ok(world.features.some((f) => f.id === "GH"), "world.json has no GH");
assert.ok(world.features.every((f) => /^[A-Z]{2}$|^-99$/.test(f.id)), "world.json ids must be ISO alpha-2");

const withRegions = (JSON.parse(readFileSync("public/geo/world.json", "utf8")) as { features: { id: string; properties: { regions?: boolean } }[] })
  .features.filter((f) => f.properties.regions);
for (const f of withRegions) assert.ok(regionFiles.includes(`public/geo/regions/${f.id}.json`), `${f.id}: flagged but no file`);

console.log("geo-analytics-check: ok");
