import { isCity, metrics, weatherRefreshMs, type AreaMetric, type CityId, type Metric, type ModelPoint } from "@/lib/city-map";
import sampleSites from "@/lib/city-sample-sites.json";

type ProviderPoint = {
  latitude: number;
  longitude: number;
  hourly?: Record<string, unknown[]>;
  minutely_15?: Record<string, unknown[]>;
  current?: Record<string, unknown>;
};
type Group = "air" | "weather";
type SampleSite = Pick<ModelPoint, "id" | "latitude" | "longitude">;
type ProviderSnapshot = Awaited<ReturnType<typeof provider>>;
type CacheEntry = {
  expires: number;
  request: Promise<ProviderSnapshot | undefined>;
  lastGood?: ProviderSnapshot;
};
const cache = new Map<string, CacheEntry>();
const areaMetrics: AreaMetric[] = ["temperature_2m", "precipitation"];

async function provider(points: SampleSite[], group: Group, extended: boolean) {
  const air = group === "air";
  const keys = (Object.keys(metrics) as Metric[]).filter((key) => metrics[key].air === air);
  const params = new URLSearchParams({
    latitude: points.map((point) => point.latitude.toFixed(4)).join(","),
    longitude: points.map((point) => point.longitude.toFixed(4)).join(","),
    hourly: keys.join(","),
    timeformat: "unixtime",
    timezone: "GMT",
    forecast_hours: "25",
  });
  if (!air) {
    params.set("current", areaMetrics.join(","));
    params.set("temperature_unit", "celsius");
    params.set("wind_speed_unit", "kmh");
    params.set("precipitation_unit", "mm");
    params.set("cell_selection", "land");
    if (extended) {
      params.set("minutely_15", areaMetrics.join(","));
      params.set("forecast_minutely_15", "12");
    }
  }
  const host = air ? "air-quality-api.open-meteo.com/v1/air-quality" : "api.open-meteo.com/v1/forecast";
  const result = await fetch(`https://${host}?${params}`, { cache: "no-store", signal: AbortSignal.timeout(12000) });
  if (!result.ok) throw new Error(`Open-Meteo status ${result.status}`);
  const data = await result.json();
  const records: ProviderPoint[] = Array.isArray(data) ? data : [data];
  if (records.length !== points.length) throw new Error("Unexpected grid result");
  return { records, keys, group, points, checkedAt: new Date().toISOString() };
}

function cachedProvider(city: CityId, points: SampleSite[], group: Group, extended = false) {
  const key = `${city}:${group}:${extended}`;
  const now = Date.now();
  const previous = cache.get(key);
  if (previous && now < previous.expires) return previous;

  const entry: CacheEntry = {
    expires: now + (group === "weather" ? (extended ? 2 * 3600_000 : weatherRefreshMs) : (extended ? 4 : 1) * 3600_000),
    lastGood: previous?.lastGood,
    request: provider(points, group, extended).then((snapshot) => {
      entry.lastGood = snapshot;
      return snapshot;
    }, (error: unknown) => {
      console.warn(`City model refresh failed (${city}/${group}):`, error instanceof Error ? error.message : error);
      entry.expires = Date.now() + (extended ? 10 : 1) * 60_000;
      return entry.lastGood;
    }),
  };
  cache.set(key, entry);
  return entry;
}

async function loadCity(city: CityId) {
  const mainCount = sampleSites[city].length;
  const points = [...sampleSites[city], ...(city === "danang" ? sampleSites.danangOuter : [])].map(([longitude, latitude], id): ModelPoint => ({
    id,
    longitude,
    latitude,
    hourly: {},
    current: {},
    cells: {},
  }));
  const main = points.slice(0, mainCount);
  const entries = [cachedProvider(city, main, "weather"), cachedProvider(city, main, "air")];
  if (city === "danang") {
    const outer = points.slice(mainCount);
    entries.push(cachedProvider(city, outer, "weather", true), cachedProvider(city, outer, "air", true));
  }
  const responses = await Promise.all(entries.map(entry => entry.request));
  const checkedAt: Partial<Record<Group, string>> = {};
  for (const response of responses) {
    if (!response) continue;
    const { records, keys, group } = response;
    if (!checkedAt[group] || response.checkedAt > checkedAt[group]) checkedAt[group] = response.checkedAt;
    records.forEach((record, index) => {
      const point = points[response.points[index].id];
      if (Number.isFinite(record.longitude) && Number.isFinite(record.latitude)) {
        point.cells[group] = [record.longitude, record.latitude];
      }
      const current = record.current;
      if (group === "weather" && current && typeof current.time === "number" && Number.isFinite(current.time)) {
        for (const key of areaMetrics) {
          const value = current[key];
          if (typeof value !== "number" || !Number.isFinite(value)) continue;
          if (key === "precipitation" && (current.interval !== 900 || value < 0)) continue;
          point.current[key] = { time: current.time, value };
        }
      }
      const now = Date.now() / 1000;
      const times = record.minutely_15?.time;
      const latest = times?.findLastIndex(time => typeof time === "number" && time <= now) ?? -1;
      const time = times?.[latest];
      if (typeof time === "number" && Number.isFinite(time)) {
        for (const key of areaMetrics) {
          const value = record.minutely_15?.[key]?.[latest];
          if (typeof value === "number" && Number.isFinite(value) && (key !== "precipitation" || value >= 0)) {
            point.current[key] = { time, value };
          }
        }
      }
      for (const key of keys) {
        const values = record.hourly?.[key];
        const times = record.hourly?.time;
        if (!Array.isArray(values) || !Array.isArray(times)) continue;
        point.hourly[key] = times.flatMap((time, i) => {
          const value = values[i];
          return typeof time === "number" && Number.isFinite(time) && typeof value === "number" && Number.isFinite(value)
            ? [{ time, value }]
            : [];
        });
      }
    });
  }
  return {
    city,
    checkedAt: checkedAt.weather ?? checkedAt.air ?? null,
    checkedByGroup: checkedAt,
    points,
    refreshInMs: Math.max(1000, Math.min(...entries.map(entry => entry.expires)) - Date.now()),
  };
}

export async function GET(request: Request) {
  const city = new URL(request.url).searchParams.get("city");
  if (!isCity(city)) return Response.json({ error: "Thành phố không hợp lệ" }, { status: 400 });
  return Response.json(await loadCity(city), { headers: { "Cache-Control": "no-store" } });
}
