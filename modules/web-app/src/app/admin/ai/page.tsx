"use client";

import { useState } from "react";
import { CloudRain, Thermometer, Wind } from "lucide-react";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminStatsCard from "@/components/admin/AdminStatsCard";
import AdminDataTable from "@/components/admin/AdminDataTable";
import { CitySelect, dateLabel, fieldClass, pageSize, Pagination } from "@/components/admin/AdminLiveData";
import { useCityData } from "@/hooks/useCityData";
import { type CityId, type Metric, type ModelReading } from "@/lib/city-map";
import { cityLocations, display, nearestCell } from "@/lib/city-summary";

const indicators = {
  us_aqi: { label: "AQI (Mỹ)", unit: "AQI", icon: Wind, color: "purple" },
  temperature_2m: { label: "Nhiệt độ", unit: "°C", icon: Thermometer, color: "orange" },
  precipitation: { label: "Mưa trong một giờ", unit: "mm", icon: CloudRain, color: "blue" },
} as const;
type Indicator = keyof typeof indicators;

function forecastPeak(readings: ModelReading[] | undefined, now: number) {
  return readings?.reduce<ModelReading | undefined>((best, reading) => {
    if (reading.time < now || reading.time > now + 6 * 3600) return best;
    return !best || reading.value > best.value ? reading : best;
  }, undefined);
}

function valueLabel(metric: Indicator, reading?: ModelReading) {
  return display(reading?.value, indicators[metric].unit);
}

export default function AdminAIPage() {
  const [city, setCity] = useState<CityId>("danang");
  const [indicator, setIndicator] = useState<Indicator>("us_aqi");
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const { wards, places, points, loading, checks, wardsFailed } = useCityData(city, true, revision);
  const now = Date.now() / 1000;
  const locations = cityLocations(wards, places, "ward");
  function peak(metric: Metric, lon: number, lat: number) {
    return forecastPeak(nearestCell(points, metric, lon, lat)?.hourly[metric], now);
  }
  const rows = locations.map(({ id, name, coordinates: [lon, lat] }) => ({
    id, name, us_aqi: peak("us_aqi", lon, lat),
    temperature_2m: peak("temperature_2m", lon, lat), precipitation: peak("precipitation", lon, lat),
  }));
  const ranked = rows.flatMap(row => {
    const reading = row[indicator];
    return reading ? [{ ...row, peak_time: new Date(reading.time * 1000).toISOString(), peak: reading.value }] : [];
  }).sort((a, b) => b.peak - a.peak);
  const columns = [
    { key: "name", label: "Phường, xã, đặc khu" },
    ...Object.entries(indicators).map(([key, info]) => ({
      key, label: info.label + " cao nhất", render: (reading?: ModelReading) => valueLabel(key as Indicator, reading),
    })),
    { key: "peak_time", label: "Giờ đạt đỉnh · " + indicators[indicator].label, render: dateLabel },
  ];

  return <div className="space-y-5">
    <AdminPageHeader title="AI Insight" description="Phân tích dự báo mô hình môi trường trong 6 giờ tới theo khu vực hành chính."
      actions={[{ label: "Làm mới", onClick: () => setRevision(value => value + 1) }]} />
    <div className="flex flex-wrap gap-3">
      <CitySelect city={city} onChange={value => { setCity(value); setOffset(0); }} />
      <label className="flex items-center gap-2 text-sm font-medium">Xếp theo
        <select className={fieldClass} value={indicator} onChange={event => { setIndicator(event.target.value as Indicator); setOffset(0); }}>
          {Object.entries(indicators).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
        </select>
      </label>
    </div>
    <div className="grid gap-4 lg:grid-cols-3">
      {(Object.keys(indicators) as Indicator[]).map(key => {
        const config = indicators[key];
        const highest = rows.reduce<typeof rows[number] | undefined>((best, row) =>
          row[key] && (!best || row[key].value > best[key]!.value) ? row : best, undefined);
        const reading = highest?.[key];
        return <AdminStatsCard key={key} title={config.label + " cao nhất"} value={valueLabel(key, reading)}
          icon={config.icon} color={config.color} description={highest && reading ? highest.name + " · " + dateLabel(new Date(reading.time * 1000).toISOString()) : undefined} />;
      })}
    </div>
    <p className="text-sm text-gray-600 dark:text-gray-400">
      Nguồn <a href="https://open-meteo.com/" className="underline" target="_blank" rel="noreferrer">Open-Meteo</a>.
      {" "}Dự báo tại điểm mô hình gần tọa độ đại diện của từng đơn vị. Số liệu hiển thị theo giờ Việt Nam.
      {" "}Kiểm tra thời tiết {dateLabel(checks.weather)}, không khí {dateLabel(checks.air)}.
    </p>
    {wardsFailed && <p role="alert" className="text-rose-700 dark:text-rose-400">Chưa tải được danh mục hành chính. Bấm Làm mới để thử lại.</p>}
    {!wardsFailed && <>
      <p className="text-sm">{ranked.length}/{locations.length} đơn vị có dự báo cho chỉ số đang chọn.</p>
      <AdminDataTable columns={columns} data={ranked.slice(offset, offset + pageSize)} isLoading={loading}
        emptyMessage="Chưa có dự báo cho chỉ số và thành phố đã chọn" />
    </>}
    <Pagination offset={offset} hasMore={offset + pageSize < ranked.length} onChange={setOffset} />
  </div>;
}
