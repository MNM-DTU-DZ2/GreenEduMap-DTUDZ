import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import type { Places } from "@/hooks/useCityData";
import { metrics, type Metric, type ModelPoint, type ModelReading } from "./city-map";

export type Wards = FeatureCollection<Polygon | MultiPolygon, { code: string; name: string; anchor: [number, number] }> & {
  metadata?: { data_version: string; source: string };
};
export type MapScope = "ward" | "school";

export function cityLocations(wards: Wards, places: Places, scope: MapScope) {
  const locations = scope === "ward"
    ? wards.features.map(({ geometry, properties }) => ({ id: properties.code, name: properties.name, coordinates: properties.anchor, geometry }))
    : places.features.filter(({ properties }) => properties.kind === "university").map(({ geometry, properties }) => ({
      id: properties.url, name: properties.name, coordinates: geometry.coordinates as [number, number], geometry: undefined,
    }));
  return locations.sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

export const modelTime = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });

export function readingAt(point: ModelPoint, metric: Metric, now: number): ModelReading | undefined {
  if (metric === "temperature_2m" || metric === "precipitation") {
    const current = point.current[metric];
    return current && Math.abs(current.time - now) <= 2700 ? current : undefined;
  }
  const hourly = point.hourly[metric] ?? [];
  const reading = [...hourly].reverse().find(({ time }) => time <= now);
  return reading && Math.abs(reading.time - now) <= 7200 ? reading : undefined;
}

export function uniqueCells(points: ModelPoint[], metric: Metric) {
  const group = metrics[metric].air ? "air" : "weather";
  const seen = new Set<string>();
  return points.filter(point => {
    const key = group === "weather" ? String(point.id) : point.cells.air?.join(",");
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function nearestCell(points: ModelPoint[], metric: Metric, longitude: number, latitude: number) {
  const air = metrics[metric].air;
  const weight = Math.cos(latitude * Math.PI / 180);
  const limit = air ? 0.075 : 0.05;
  return points.reduce<{ point: ModelPoint; distance: number } | undefined>((best, point) => {
    if (!point.hourly[metric]?.length) return best;
    // The provider downscales weather for the requested site's altitude.
    const distance = Math.hypot((point.longitude - longitude) * weight, point.latitude - latitude);
    return distance <= limit && (!best || distance < best.distance) ? { point, distance } : best;
  }, undefined)?.point;
}

export function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function display(value: number | null | undefined, unit = "") {
  return value == null ? "—" : `${Number(value.toFixed(1))}${unit ? " " + unit : ""}`;
}
