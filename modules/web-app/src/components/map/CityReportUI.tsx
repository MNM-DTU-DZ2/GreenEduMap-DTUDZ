import { cities, metrics, type CityId, type Metric } from "@/lib/city-map";

export const reportCard = "min-w-0 rounded-xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm dark:border-gray-700 dark:bg-gray-800";
export const reportSelect = "mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 dark:bg-gray-900";

export function CitySelector({city, onChange}: {city: CityId; onChange: (city: CityId) => void}) {
  return <label className="block text-sm font-semibold">Thành phố
    <select className={reportSelect} value={city} onChange={event => onChange(event.target.value as CityId)}>
      {Object.entries(cities).map(([id, entry]) => <option key={id} value={id}>{entry.label}</option>)}
    </select>
  </label>;
}

export function MetricSelector({metric, onChange}: {metric: Metric; onChange: (metric: Metric) => void}) {
  return <label className="block text-sm font-semibold">Chỉ số hiển thị
    <select className={reportSelect} value={metric} onChange={event => onChange(event.target.value as Metric)}>
      {Object.entries(metrics).map(([id, entry]) => <option key={id} value={id}>{id==="precipitation"?"Lượng mưa (15 phút)":entry.label}</option>)}
    </select>
  </label>;
}

export function ReportCards({items, columns}: {items: [string, string][]; columns: "lg:grid-cols-4" | "lg:grid-cols-5"}) {
  return <div className={`mb-6 grid grid-cols-2 gap-3 ${columns}`}>
    {items.map(([label,value]) => <div key={label} className={reportCard}>
      <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">{label}</p>
      <p className="mt-2 break-words text-2xl font-bold">{value}</p>
    </div>)}
  </div>;
}

export function ReportSources() {
  return <p className="mb-5 text-sm text-gray-600 dark:text-gray-300">
    Giá trị môi trường từ mô hình. <a className="underline" href="https://open-meteo.com/en/docs">Open-Meteo</a>
    {" · "}<a className="underline" href="https://open-meteo.com/en/docs/air-quality-api">Copernicus CAMS</a>
    {" · "}<a className="underline" href="https://www.openstreetmap.org/copyright">Địa điểm OpenStreetMap</a>
  </p>;
}
