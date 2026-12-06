/**
 * Regenerates the map shapes in public/geo/ (run once; output is committed):
 *   pnpm tsx scripts/build-geo.ts
 *
 * - world.json: Natural Earth 110m countries (public domain). Feature id = ISO
 *   alpha-2 (joins onto Country.code); properties.regions = a region file exists.
 *   Antarctica dropped.
 * - regions/XX.json: geoBoundaries gbOpen ADM1 (first-level regions) per country,
 *   lazy-loaded when the map zooms in. Each file carries its source + licence
 *   for the on-map credit. Region names are matched to the Region table by
 *   regionKey(); the run prints how many of our regions found a shape.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { geoArea, geoBounds } from "d3-geo";
import { regionKey } from "../src/lib/geo-analytics";

const WORLD =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson";
const ADM1_INDEX = "https://www.geoboundaries.org/api/current/gbOpen/ALL/ADM1/";

type Pt = [number, number];
type Geometry = { type: "Polygon"; coordinates: Pt[][] } | { type: "MultiPolygon"; coordinates: Pt[][][] };
type Feature = { type: "Feature"; properties: Record<string, unknown>; geometry: Geometry };

/** Douglas–Peucker on one ring, keeping the ends. */
function simplify(ring: Pt[], tolerance: number): Pt[] {
  if (ring.length < 4) return ring;
  const keep = new Uint8Array(ring.length);
  keep[0] = keep[ring.length - 1] = 1;
  const stack: [number, number][] = [[0, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [x1, y1] = ring[a];
    const [x2, y2] = ring[b];
    const len = Math.hypot(x2 - x1, y2 - y1);
    let max = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = ring[i];
      // Closed rings start and end on the same point: measure from that point instead.
      const d = len ? Math.abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / len : Math.hypot(x - x1, y - y1);
      if (d > max) [max, at] = [d, i];
    }
    if (max > tolerance) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return ring.filter((_, i) => keep[i]);
}

/** Simplified, rounded ring, or null if it collapses (an islet or hole too small to see). */
function ring(r: Pt[], tolerance: number, digits: number): Pt[] | null {
  const f = 10 ** digits;
  const out = simplify(r, tolerance)
    .map(([x, y]) => [Math.round(x * f) / f, Math.round(y * f) / f] as Pt)
    .filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  return out.length >= 4 ? out : null;
}

/**
 * d3-geo wants exterior rings clockwise; RFC 7946 files (geoBoundaries) are
 * counter-clockwise, which d3 reads as "the whole globe minus this shape".
 */
function d3Winding(polygon: Pt[][]): Pt[][] {
  return geoArea({ type: "Polygon", coordinates: polygon }) > 2 * Math.PI
    ? polygon.map((r) => [...r].reverse())
    : polygon;
}

/** Polygon with collapsed holes dropped, or null if its outer ring collapsed. */
function poly(p: Pt[][], tolerance: number, digits: number): Pt[][] | null {
  const [outer, ...holes] = p.map((r) => ring(r, tolerance, digits));
  return outer ? d3Winding([outer, ...holes.filter((h): h is Pt[] => h !== null)]) : null;
}

/** Simplify a shape; tiny islands vanish, but a shape never loses its largest part. */
function shrink(g: Geometry, tolerance: number, digits: number): Geometry {
  const parts = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  const kept = parts.map((p) => poly(p, tolerance, digits)).filter((p): p is Pt[][] => p !== null);
  if (!kept.length) {
    // Every part is tiny (small islands): keep the largest one unsimplified so it stays hoverable.
    const largest = parts.reduce((a, b) => (b[0].length > a[0].length ? b : a));
    kept.push(d3Winding([largest[0]]));
  }
  return { type: "MultiPolygon", coordinates: kept };
}

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json() as Promise<T>;
}

/** First `n` fields of a CSV line (handles quoted fields). */
function csvFields(line: string, n: number) {
  const out: string[] = [];
  let i = 0;
  while (out.length < n && i <= line.length) {
    if (line[i] === '"') {
      let v = "";
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '"' && line[j + 1] === '"') (v += '"'), (j += 2);
        else if (line[j] === '"') break;
        else v += line[j++];
      }
      out.push(v);
      i = j + 2; // closing quote + comma
    } else {
      const next = line.indexOf(",", i);
      out.push(line.slice(i, next < 0 ? undefined : next));
      i = next < 0 ? line.length + 1 : next + 1;
    }
  }
  return out;
}

/** Our Region table names per country code, from the committed seed CSVs. */
function ourRegions() {
  const code = new Map(
    readFileSync("countries_rows.csv", "utf8").split("\n").slice(1).map((l) => csvFields(l, 2) as [string, string]),
  );
  const byCountry = new Map<string, string[]>();
  for (const line of readFileSync("regions_rows.csv", "utf8").split("\n").slice(1)) {
    const [, countryId, name] = csvFields(line, 3);
    const c = code.get(countryId);
    if (c && name) byCountry.set(c, [...(byCountry.get(c) ?? []), name]);
  }
  return byCountry;
}

async function pool<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await run(item);
  }));
}

async function main() {
  const world = await json<{ features: Feature[] }>(WORLD);
  const countries = world.features.filter((f) => f.properties.ISO_A2_EH !== "AQ");
  const alpha2 = new Map(countries.map((f) => [String(f.properties.ISO_A3_EH), String(f.properties.ISO_A2_EH)]));

  rmSync("public/geo/regions", { recursive: true, force: true });
  rmSync("public/geo/gh-regions.json", { force: true });
  mkdirSync("public/geo/regions", { recursive: true });

  const index = await json<
    { boundaryISO: string; boundaryLicense: string; boundarySource: string; simplifiedGeometryGeoJSON: string }[]
  >(ADM1_INDEX);
  const ours = ourRegions();
  const built = new Set<string>();
  const report: string[] = [];

  await pool(index.filter((b) => alpha2.has(b.boundaryISO)), 8, async (b) => {
    const code = alpha2.get(b.boundaryISO)!;
    try {
      const gb = await json<{ features: Feature[] }>(b.simplifiedGeometryGeoJSON);
      // Tolerance scales with the country so small and large ones keep similar detail.
      const [[x0, y0], [x1, y1]] = geoBounds({ type: "FeatureCollection", features: gb.features } as never);
      const span = Math.min(60, Math.max(x1 - x0, y1 - y0));
      const tolerance = span / 2500;
      const digits = tolerance > 0.02 ? 2 : 3;
      const features = gb.features.map((f, i) => ({
        type: "Feature",
        id: String(f.properties.shapeISO || f.properties.shapeID || i),
        properties: { name: String(f.properties.shapeName) },
        geometry: shrink(f.geometry, tolerance, digits),
      }));
      writeFileSync(
        `public/geo/regions/${code}.json`,
        JSON.stringify({
          type: "FeatureCollection",
          credit: `geoBoundaries (${b.boundarySource}; ${b.boundaryLicense})`,
          features,
        }),
      );
      built.add(code);
      const names = ours.get(code) ?? [];
      const shapes = new Set(features.map((f) => regionKey(f.properties.name)));
      const matched = names.filter((n) => shapes.has(regionKey(n))).length;
      report.push(`${code}  ${matched}/${names.length} of our regions have a shape (${features.length} shapes)`);
    } catch (err) {
      report.push(`${code}  FAILED: ${(err as Error).message}`);
    }
  });

  const out = countries.map((f) => {
    const code = String(f.properties.ISO_A2_EH);
    return {
      type: "Feature",
      id: code,
      properties: { name: String(f.properties.NAME), ...(built.has(code) ? { regions: true } : {}) },
      geometry: shrink(f.geometry, 0.05, 2),
    };
  });
  mkdirSync("public/geo", { recursive: true });
  writeFileSync("public/geo/world.json", JSON.stringify({ type: "FeatureCollection", features: out }));

  console.log(report.sort().join("\n"));
  console.log(`world.json: ${out.length} countries; regions/: ${built.size} countries`);
  if (!built.has("GH")) throw new Error("Ghana regions missing");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
