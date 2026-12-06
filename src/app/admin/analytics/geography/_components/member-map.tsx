"use client";

// World choropleth of members per country; click a country to zoom in.
// Countries zoom to their first-level regions (geoBoundaries); members whose
// region has no shape, and countries without shapes, show town bubbles.
// Shapes: public/geo (scripts/build-geo.ts). Counts only, never people.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { geoEqualEarth, geoPath, type GeoPermissibleObjects } from "d3-geo";
import { ArrowRight, ChevronRight, Maximize2, Minus, Plus } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Card, CardContent } from "@/app/components/ui/card";
import { cn } from "@/lib/utils";
import { flag, regionKey, type GeographyReport, type GeoCount } from "@/lib/geo-analytics";

type Shape = {
  type: "Feature";
  id: string;
  /** `regions`: world.json only, a regions/<id>.json file exists. */
  properties: { name: string; regions?: boolean };
  geometry: GeoPermissibleObjects;
};
type Shapes = { type: "FeatureCollection"; features: Shape[]; credit?: string };

const W = 960;
const H = 500;
const MAX_ZOOM = 80;

type View = { k: number; x: number; y: number; animate: boolean };

const shapeCache = new Map<string, Promise<Shapes>>();
function loadShapes(url: string) {
  if (!shapeCache.has(url)) {
    shapeCache.set(
      url,
      fetch(url).then((r) => {
        if (!r.ok) throw new Error(`${url}: ${r.status}`);
        return r.json() as Promise<Shapes>;
      }),
    );
  }
  return shapeCache.get(url)!;
}

function useShapes(url: string | null) {
  const [shapes, setShapes] = useState<Shapes | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    loadShapes(url)
      .then((s) => live && setShapes(s))
      .catch((err) => console.error(err));
    return () => {
      live = false;
    };
  }, [url]);
  return url ? shapes : null;
}

/** Land with no members: a solid grey (in light and dark) so white borders stand out. */
const LAND = "color-mix(in oklch, var(--muted-foreground) 30%, var(--card))";
/** Borders: the card colour, i.e. the gaps between countries. */
const BORDER = "var(--card)";

/** More members, stronger colour; log steps so one big country doesn't wash out the rest. */
function fill(count: number, max: number) {
  if (!count) return LAND;
  const t = Math.log1p(count) / Math.log1p(max || 1);
  return `color-mix(in oklch, var(--chart-1) ${Math.round(35 + 65 * t)}%, ${LAND})`;
}

const membersHref = (params: Record<string, string>) => `/admin/members?${new URLSearchParams(params)}`;
const plural = (n: number) => `${n.toLocaleString()} member${n === 1 ? "" : "s"}`;

type Hover = { title: string; count: number; hint?: string; x: number; y: number };

export function MemberMap({ report, canSeeMembers }: { report: GeographyReport; canSeeMembers: boolean }) {
  const router = useRouter();
  const world = useShapes("/geo/world.json");
  const [focus, setFocus] = useState<string | null>(null); // ISO alpha-2
  const hasRegions = Boolean(focus && world?.features.find((f) => f.id === focus)?.properties.regions);
  const regionShapes = useShapes(hasRegions ? `/geo/regions/${focus}.json` : null);
  const [hover, setHover] = useState<Hover | null>(null);

  const byCode = useMemo(() => new Map(report.countries.map((c) => [c.code, c])), [report.countries]);
  const maxCountry = report.countries[0]?.count ?? 0;
  const country = focus ? byCode.get(focus) : undefined;
  const regions = useMemo(() => report.regions.filter((r) => r.countryCode === focus), [report.regions, focus]);
  const cities = useMemo(() => report.cities.filter((c) => c.countryCode === focus), [report.cities, focus]);
  const regionByKey = useMemo(() => new Map(regions.map((r) => [regionKey(r.name), r])), [regions]);
  // Our region names come from another dataset than the shapes; some don't line up.
  const unmatched = useMemo(() => {
    if (!regionShapes) return [];
    const keys = new Set(regionShapes.features.map((f) => regionKey(f.properties.name)));
    return regions.filter((r) => !keys.has(regionKey(r.name)));
  }, [regionShapes, regions]);
  const showTowns = Boolean(focus) && (!hasRegions || unmatched.length > 0);
  const maxRegion = regions[0]?.count ?? 0;
  const maxCity = cities[0]?.count ?? 0;

  const { projection, path } = useMemo(() => {
    const projection = geoEqualEarth();
    if (world) projection.fitExtent([[8, 8], [W - 8, H - 8]], world as GeoPermissibleObjects);
    return { projection, path: geoPath(projection) };
  }, [world]);

  // Clicking a country fits the view to its bounds (animated)…
  const fit = useMemo(() => {
    const shape = focus && world?.features.find((f) => f.id === focus);
    if (!shape) return { k: 1, x: 0, y: 0 };
    const [[x0, y0], [x1, y1]] = path.bounds(shape.geometry);
    const k = Math.min(40, 0.85 / Math.max((x1 - x0) / W, (y1 - y0) / H));
    return { k, x: W / 2 - (k * (x0 + x1)) / 2, y: H / 2 - (k * (y0 + y1)) / 2 };
  }, [focus, world, path]);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0, animate: true });
  // A new focus moves the view to its fit (state adjusted during render, not in an effect).
  const [fitted, setFitted] = useState(fit);
  if (fitted !== fit) {
    setFitted(fit);
    setView({ ...fit, animate: true });
  }

  // …and pinch / ⌘-scroll / the buttons zoom around a point, dragging pans.
  const svgRef = useRef<SVGSVGElement>(null);
  const toSvg = (clientX: number, clientY: number) => {
    const box = svgRef.current!.getBoundingClientRect();
    return [((clientX - box.left) * W) / box.width, ((clientY - box.top) * H) / box.height] as const;
  };
  const zoomAt = (factor: number, cx: number, cy: number, animate: boolean) =>
    setView((v) => {
      const k = Math.min(MAX_ZOOM, Math.max(1, v.k * factor));
      return { k, x: cx - ((cx - v.x) * k) / v.k, y: cy - ((cy - v.y) * k) / v.k, animate };
    });
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    // Plain scrolling keeps scrolling the page; trackpad pinch arrives as ctrl+wheel.
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const [cx, cy] = toSvg(e.clientX, e.clientY);
      zoomAt(Math.exp(-e.deltaY * 0.01), cx, cy, false);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [world]);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
    if (!d.moved) {
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setHover(null);
    }
    const scale = W / e.currentTarget.getBoundingClientRect().width;
    setView((v) => ({ ...v, x: d.vx + (e.clientX - d.x) * scale, y: d.vy + (e.clientY - d.y) * scale, animate: false }));
  };
  const endDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drag.current?.moved) e.currentTarget.releasePointerCapture(e.pointerId);
    // Keep `moved` until the click that follows a drag has been swallowed.
    setTimeout(() => (drag.current = null));
  };
  const resetView = () => {
    setFocus(null);
    setView({ k: 1, x: 0, y: 0, animate: true });
  };

  const point = (e: React.MouseEvent) => {
    const box = e.currentTarget.closest("[data-map]")!.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  const listRows: (GeoCount & { onClick?: () => void; href?: string; code?: string })[] = country
    ? [
        ...regions.map((r) => ({ ...r, href: canSeeMembers ? membersHref({ regionId: r.id }) : undefined })),
        ...(country.count > regions.reduce((s, r) => s + r.count, 0)
          ? [{ id: "none", name: "Region not recorded", count: country.count - regions.reduce((s, r) => s + r.count, 0) }]
          : []),
      ]
    : report.countries.map((c) => ({ ...c, onClick: () => setFocus(c.code) }));
  const listMax = Math.max(1, ...listRows.map((r) => r.count));

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <Card className="min-w-0 gap-3 py-4">
        <CardContent className="space-y-3 px-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <nav className="flex items-center gap-1 text-sm" aria-label="Map level">
              <button
                type="button"
                onClick={resetView}
                className={cn("rounded px-1.5 py-0.5", focus ? "text-muted-foreground hover:text-foreground" : "font-medium")}
              >
                World
              </button>
              {country && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="px-1.5 font-medium">
                    {flag(country.code)} {country.name}
                  </span>
                </>
              )}
            </nav>
            {country && canSeeMembers && (
              <Button asChild variant="ghost" size="sm">
                <Link href={membersHref({ countryId: country.id })}>
                  View {plural(country.count)} <ArrowRight className="ml-1 h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
          </div>

          <div data-map className="relative" onMouseLeave={() => setHover(null)}>
            <svg
              ref={svgRef}
              viewBox={`0 0 ${W} ${H}`}
              className="h-auto w-full cursor-grab select-none active:cursor-grabbing"
              role="img"
              aria-label="Members by country"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              // A drag ends in a click; don't let it zoom into whatever is under the pointer.
              onClickCapture={(e) => drag.current?.moved && e.stopPropagation()}
            >
              <rect width={W} height={H} fill="transparent" onClick={resetView} />
              <g
                style={{
                  transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
                  transition: view.animate ? "transform 600ms cubic-bezier(0.22, 1, 0.36, 1)" : undefined,
                }}
              >
                {world?.features.map((f) => {
                  const c = byCode.get(f.id);
                  const count = c?.count ?? 0;
                  const dim = focus && f.id !== focus;
                  return (
                    <path
                      key={f.id + f.properties.name}
                      d={path(f.geometry) ?? undefined}
                      // Once its regions are drawn, the coarse country outline would peek out underneath.
                      fill={f.id === focus && regionShapes ? "none" : fill(count, maxCountry)}
                      stroke={BORDER}
                      strokeWidth={0.9}
                      vectorEffect="non-scaling-stroke"
                      className={cn("transition-opacity", count && !focus && "cursor-pointer hover:opacity-80")}
                      opacity={dim ? 0.35 : 1}
                      onMouseMove={(e) =>
                        !focus &&
                        setHover({
                          title: `${flag(f.id)} ${c?.name ?? f.properties.name}`,
                          count,
                          hint: count ? "Click to zoom in" : undefined,
                          ...point(e),
                        })
                      }
                      onClick={() => count && setFocus(f.id)}
                    />
                  );
                })}

                {regionShapes?.features.map((f) => {
                  const r = regionByKey.get(regionKey(f.properties.name));
                  const count = r?.count ?? 0;
                  const href = r && canSeeMembers ? membersHref({ regionId: r.id }) : undefined;
                  return (
                    <path
                      key={f.id}
                      d={path(f.geometry) ?? undefined}
                      fill={fill(count, maxRegion)}
                      stroke={BORDER}
                      strokeWidth={1.1}
                      vectorEffect="non-scaling-stroke"
                      className={cn(href && "cursor-pointer hover:opacity-80")}
                      onMouseMove={(e) =>
                        setHover({ title: r?.name ?? f.properties.name, count, hint: href && "Click to view members", ...point(e) })
                      }
                      onClick={() => href && router.push(href)}
                    />
                  );
                })}

                {showTowns &&
                  cities.map((c) => {
                    const xy = projection([c.lng, c.lat]);
                    if (!xy) return null;
                    return (
                      <circle
                        key={c.id}
                        cx={xy[0]}
                        cy={xy[1]}
                        r={(3 + 9 * Math.sqrt(c.count / (maxCity || 1))) / view.k}
                        fill="var(--chart-3)"
                        fillOpacity={0.7}
                        stroke="var(--card)"
                        strokeWidth={1}
                        vectorEffect="non-scaling-stroke"
                        onMouseMove={(e) => setHover({ title: c.name, count: c.count, ...point(e) })}
                      />
                    );
                  })}
              </g>
            </svg>

            <div className="absolute right-2 top-2 flex flex-col overflow-hidden rounded-md border bg-card shadow-sm">
              {[
                { label: "Zoom in", icon: Plus, run: () => zoomAt(1.6, W / 2, H / 2, true) },
                { label: "Zoom out", icon: Minus, run: () => zoomAt(1 / 1.6, W / 2, H / 2, true) },
                { label: "Reset map", icon: Maximize2, run: resetView },
              ].map(({ label, icon: Icon, run }) => (
                <button
                  key={label}
                  type="button"
                  onClick={run}
                  aria-label={label}
                  title={label}
                  className="grid h-7 w-7 place-items-center border-b text-muted-foreground last:border-b-0 hover:bg-accent hover:text-foreground"
                >
                  <Icon className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
            <p className="pointer-events-none absolute bottom-1 left-2 text-[11px] text-muted-foreground">
              Pinch or ⌘/Ctrl + scroll to zoom · drag to move
            </p>

            {!world && (
              <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Loading map…</div>
            )}

            {hover && (
              <div
                className="pointer-events-none absolute z-10 w-56 -translate-x-1/2 rounded-lg border bg-popover text-popover-foreground shadow-md"
                style={{ left: hover.x, top: hover.y + 16 }}
              >
                <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="truncate font-medium">{hover.title}</span>
                  <span className="font-mono tabular-nums">{hover.count.toLocaleString()}</span>
                </div>
                {hover.hint && <div className="border-t px-3 py-1.5 text-xs text-muted-foreground">{hover.hint}</div>}
              </div>
            )}
          </div>

          {showTowns && (
            <p className="text-xs text-muted-foreground">
              Bubbles are towns members picked; {plural(country ? country.count - cities.reduce((s, c) => s + c.count, 0) : 0)}{" "}
              here didn&apos;t pick a town.
              {unmatched.length > 0 &&
                ` No map shape for ${unmatched.map((r) => r.name).join(", ")}: listed on the right only.`}
            </p>
          )}
          {regionShapes?.credit && (
            <p className="text-xs text-muted-foreground">Region boundaries: {regionShapes.credit}.</p>
          )}
        </CardContent>
      </Card>

      <Card className="min-w-0 gap-3 py-4">
        <CardContent className="space-y-3 px-4">
          <p className="text-sm font-medium">{country ? `Regions in ${country.name}` : "Countries"}</p>
          {listRows.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No locations recorded yet.</p>
          ) : (
            <ul className="max-h-[420px] space-y-1 overflow-y-auto pr-1">
              {listRows.map((row) => {
                const body = (
                  <>
                    <span
                      className={cn(
                        "absolute inset-y-0 left-0 rounded-md",
                        row.id === "none" ? "bg-muted" : "bg-[color-mix(in_oklch,var(--chart-1)_16%,transparent)]",
                      )}
                      style={{ width: `${(row.count / listMax) * 100}%` }}
                    />
                    <span className="relative truncate">
                      {row.code && `${flag(row.code)} `}
                      {row.name}
                    </span>
                    <span className="relative font-mono tabular-nums">{row.count.toLocaleString()}</span>
                  </>
                );
                const cls =
                  "relative flex w-full items-center justify-between gap-2 overflow-hidden rounded-md px-2 py-1.5 text-left text-sm";
                return (
                  <li key={row.id}>
                    {row.onClick ? (
                      <button type="button" onClick={row.onClick} className={cn(cls, "hover:bg-accent")}>
                        {body}
                      </button>
                    ) : row.href ? (
                      <Link href={row.href} className={cn(cls, "hover:bg-accent")}>
                        {body}
                      </Link>
                    ) : (
                      <div className={cls}>{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {country && cities.length > 0 && (
            <div className="space-y-1 border-t pt-3">
              <p className="text-xs font-medium text-muted-foreground">Top towns</p>
              <ul className="space-y-0.5 text-sm">
                {cities.slice(0, 5).map((c) => (
                  <li key={c.id} className="flex justify-between gap-2 px-2">
                    <span className="truncate">{c.name}</span>
                    <span className="font-mono tabular-nums">{c.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
