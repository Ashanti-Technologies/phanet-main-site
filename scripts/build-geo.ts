/**
 * Regenerates the map shapes in public/geo/ (run once; output is committed):
 *   pnpm tsx scripts/build-geo.ts
 *
 * - world.json: Natural Earth 110m countries (public domain), feature id = ISO alpha-2,
 *   so it joins straight onto Country.code. Antarctica dropped.
 * - gh-regions.json: geoBoundaries gbOpen GHA ADM1, the 16 regions (CC BY-SA 2.0, © OpenStreetMap),
 *   feature name = region name without " Region", matching the Region table.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { geoArea } from "d3-geo";

const WORLD =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson";
const GHANA_API = "https://www.geoboundaries.org/api/current/gbOpen/GHA/ADM1/";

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

function ring(r: Pt[], tolerance: number, digits: number): Pt[] {
  const f = 10 ** digits;
  const out = simplify(r, tolerance)
    .map(([x, y]) => [Math.round(x * f) / f, Math.round(y * f) / f] as Pt)
    .filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  return out.length >= 4 ? out : r.slice(0, 4); // never drop a ring entirely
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

function shrink(g: Geometry, tolerance: number, digits: number): Geometry {
  const poly = (p: Pt[][]) => d3Winding(p.map((r) => ring(r, tolerance, digits)));
  return g.type === "Polygon"
    ? { type: "Polygon", coordinates: poly(g.coordinates) }
    : { type: "MultiPolygon", coordinates: g.coordinates.map(poly) };
}

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json() as Promise<T>;
}

async function main() {
  mkdirSync("public/geo", { recursive: true });

  const world = await json<{ features: Feature[] }>(WORLD);
  const countries = world.features
    .filter((f) => f.properties.ISO_A2_EH !== "AQ")
    .map((f) => ({
      type: "Feature",
      id: String(f.properties.ISO_A2_EH),
      properties: { name: String(f.properties.NAME) },
      geometry: shrink(f.geometry, 0.05, 2),
    }));
  writeFileSync("public/geo/world.json", JSON.stringify({ type: "FeatureCollection", features: countries }));

  const meta = await json<{ simplifiedGeometryGeoJSON: string }>(GHANA_API);
  const gh = await json<{ features: Feature[] }>(meta.simplifiedGeometryGeoJSON);
  const regions = gh.features.map((f) => ({
    type: "Feature",
    id: String(f.properties.shapeISO),
    properties: { name: String(f.properties.shapeName).replace(/ Region$/, "") },
    geometry: shrink(f.geometry, 0.004, 3),
  }));
  if (regions.length !== 16) throw new Error(`Expected 16 Ghana regions, got ${regions.length}`);
  writeFileSync("public/geo/gh-regions.json", JSON.stringify({ type: "FeatureCollection", features: regions }));

  console.log(`world.json: ${countries.length} countries; gh-regions.json: ${regions.length} regions`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
