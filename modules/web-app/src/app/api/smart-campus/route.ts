import { floodAreas, floodSource, weatherSource } from "@/lib/smart-campus";
import { weatherRefreshMs } from "@/lib/city-map";

const hour = 3_600_000;
const rainThreshold = 20; // Project monitoring threshold, mm in one hour.
const endpoint = "https://api.open-meteo.com/v1/forecast?latitude=16.06&longitude=108.20&hourly=precipitation&forecast_hours=5&timeformat=unixtime&timezone=GMT";

async function fetchRain() {
  const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error("Weather provider unavailable");
  const { hourly, hourly_units: units } = await response.json();
  if (units?.precipitation !== "mm" || !Array.isArray(hourly?.time) ||
      !Array.isArray(hourly?.precipitation) || hourly.time.length !== hourly.precipitation.length) {
    throw new Error("Invalid weather payload");
  }
  const now = Date.now();
  const timestamps: unknown[] = hourly.time;
  const periods = timestamps.flatMap((timestamp, index) => {
    if (typeof timestamp !== "number") return [];
    const end = timestamp * 1000;
    const amount = hourly.precipitation[index];
    if (!Number.isFinite(end) || end <= now || end > now + 4 * hour ||
        !Number.isFinite(amount) || amount < 0) return [];
    return [{ from: new Date(end - hour).toISOString(), until: new Date(end).toISOString(), millimeters: Number(amount) }];
  });
  if (!periods.length) throw new Error("No current forecast periods");
  return { checkedAt: new Date(now).toISOString(), periods };
}

let rainCache: ReturnType<typeof fetchRain> | undefined;
let nextRefresh = 0;

export async function GET() {
  if (!rainCache || Date.now() >= nextRefresh) {
    nextRefresh = Date.now() + weatherRefreshMs;
    rainCache = fetchRain();
  }
  const rain = await rainCache.catch(() => null);
  const periods = rain?.periods.filter((period) => Date.parse(period.until) > Date.now()) ?? [];
  const alerts = periods.filter((period) => period.millimeters >= rainThreshold).map((period) => ({
    ...period,
    kind: "rain_risk",
    confidence: "regional_model",
    advice: "Theo dõi cảnh báo của thành phố và tình trạng tuyến đường trước khi di chuyển.",
  }));

  return Response.json({
    scope: "Thanh Khê, Đà Nẵng",
    weather: { source: weatherSource, kind: "forecast", checkedAt: rain?.checkedAt ?? null, periods, alerts, rainThreshold },
    flood: { source: floodSource, kind: "baseline_risk", areas: floodAreas },
  }, { headers: { "Cache-Control": "no-store" } });
}
