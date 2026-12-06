// Member counts per country / region / town for the Analytics map.
// Counts only, never per-person points. Only linked locations (countryId…)
// count: the text `country` column defaults to "Ghana", so it isn't evidence.

export type GeoMember = {
  country: { id: string; code: string; name: string } | null;
  region: { id: string; name: string } | null;
  city: { id: string; name: string; lat: number; lng: number } | null;
};

export type GeoCount = { id: string; name: string; count: number };
export type CountryCount = GeoCount & { code: string };
export type RegionCount = GeoCount & { countryCode: string };
export type CityCount = GeoCount & { countryCode: string; lat: number; lng: number };

export type GeographyReport = {
  total: number;
  /** No country picked. */
  unknown: number;
  countries: CountryCount[];
  regions: RegionCount[];
  cities: CityCount[];
};

function bump<T extends { count: number }>(map: Map<string, T>, id: string, make: () => Omit<T, "count">) {
  const row = map.get(id) ?? ({ ...make(), count: 0 } as T);
  row.count += 1;
  map.set(id, row);
}

const byCount = <T extends GeoCount>(rows: Iterable<T>) =>
  [...rows].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

export function geographyOf(members: GeoMember[]): GeographyReport {
  const countries = new Map<string, CountryCount>();
  const regions = new Map<string, RegionCount>();
  const cities = new Map<string, CityCount>();
  let unknown = 0;
  for (const m of members) {
    const c = m.country;
    if (!c) {
      unknown += 1;
      continue;
    }
    bump(countries, c.id, () => ({ id: c.id, code: c.code, name: c.name }));
    const r = m.region;
    if (r) bump(regions, r.id, () => ({ id: r.id, name: r.name, countryCode: c.code }));
    const t = m.city;
    if (t) bump(cities, t.id, () => ({ id: t.id, name: t.name, countryCode: c.code, lat: t.lat, lng: t.lng }));
  }
  return {
    total: members.length,
    unknown,
    countries: byCount(countries.values()),
    regions: byCount(regions.values()),
    cities: byCount(cities.values()),
  };
}

/** Words that only say what kind of area it is ("Western Cape Province"). */
const AREA_WORDS = /\b(region|province|state|county|district|governorate|prefecture|department|oblast|territory)\b/g;

/**
 * Matching key for region names from different datasets:
 * "Greater Accra Region" → "greater accra", "Québec" → "quebec".
 */
export const regionKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .replace(AREA_WORDS, "")
    .replace(/\s+/g, " ")
    .trim();

/** 🇬🇭 from "GH". */
export const flag = (code: string) =>
  /^[A-Z]{2}$/i.test(code)
    ? String.fromCodePoint(...[...code.toUpperCase()].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65))
    : "";
