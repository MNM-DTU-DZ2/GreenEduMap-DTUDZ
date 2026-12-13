export const cities = {
  danang: { label: "Đà Nẵng", center: [108.206, 16.064] as [number, number] },
  hanoi: { label: "Hà Nội", center: [105.835, 21.026] as [number, number] },
  hcm: { label: "TP. Hồ Chí Minh", center: [106.700, 10.780] as [number, number] },
};

export const wardSource = "https://www.tinhthanhpho.com/en/api-docs#open-data";

export type CityId = keyof typeof cities;

export const metrics = {
  us_aqi: { label: "AQI (thang Mỹ)", unit: "AQI", max: 200, air: true },
  pm2_5: { label: "Bụi PM₂.₅", unit: "µg/m³", max: 75, air: true },
  pm10: { label: "Bụi PM₁₀", unit: "µg/m³", max: 150, air: true },
  temperature_2m: { label: "Nhiệt độ", unit: "°C", max: 45, air: false },
  precipitation: { label: "Lượng mưa mỗi giờ", unit: "mm", max: 20, air: false },
  relative_humidity_2m: { label: "Độ ẩm", unit: "%", max: 100, air: false },
  wind_speed_10m: { label: "Tốc độ gió", unit: "km/h", max: 55, air: false },
};

export type Metric = keyof typeof metrics;
export type AreaMetric = "precipitation" | "temperature_2m";
export type ModelReading = { time: number; value: number };
export type Hourly = Partial<Record<Metric, ModelReading[]>>;
export type ModelPoint = {
  id: number;
  longitude: number;
  latitude: number;
  hourly: Hourly;
  current: Partial<Record<AreaMetric, ModelReading>>;
  cells: Partial<Record<"air" | "weather", [number, number]>>;
};

export const weatherRefreshMs = 5 * 60_000 - 1_000;
export const temperatureDomain: [number, number] = [-8, 45];
export const temperatureTicks = [-8, 0, 10, 20, 30, 40, 45];

export const weatherAreaScales = {
  precipitation: {
    unit: "mm/15 phút",
    stops: [[0, "#bce9f8"], [0.5, "#74c9ee"], [2, "#3598d1"], [5, "#235eb0"], [10, "#22286c"]],
  },
  temperature_2m: {
    unit: "°C",
    stops: [[temperatureDomain[0], "#354d9c"], [0, "#6696d6"], [10, "#b7def1"], [20, "#f9eab0"], [30, "#f39a4c"], [40, "#bd3430"], [temperatureDomain[1], "#6d1336"]],
  },
} satisfies Record<AreaMetric, { unit: string; stops: [number, string][] }>;

export const placeLayers = {
  university: { label: "Đại học và cao đẳng", color: "#6443aa" },
  green: { label: "Công viên và vườn", color: "#167e56" },
  recycling: { label: "Điểm tái chế", color: "#007e8a" },
  transit: { label: "Ga đường sắt và metro", color: "#b85018" },
  flood: { label: "Nguy cơ ngập đã công bố", color: "#2459ae" },
};

export function isCity(value: unknown): value is CityId {
  return typeof value === "string" && Object.hasOwn(cities, value);
}
