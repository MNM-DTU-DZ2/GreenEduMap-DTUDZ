"use client";

import { useState } from "react";
import Link from "next/link";
import { Landmark, MapPin } from "lucide-react";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminStatsCard from "@/components/admin/AdminStatsCard";
import AdminDataTable from "@/components/admin/AdminDataTable";
import { CitySelect, dateLabel, fieldClass, pageSize, Pagination } from "@/components/admin/AdminLiveData";
import { useCityData } from "@/hooks/useCityData";
import { cities, wardSource, type CityId } from "@/lib/city-map";
import { cityLocations, display, nearestCell, readingAt } from "@/lib/city-summary";

const columns = [
  { key: "id", label: "Mã hành chính" },
  { key: "name", label: "Đơn vị hành chính" },
  { key: "type", label: "Loại đơn vị" },
  { key: "coordinates", label: "Tọa độ đại diện", render: ([lng, lat]: [number, number]) => lat.toFixed(4) + ", " + lng.toFixed(4) },
  { key: "temperature", label: "Nhiệt độ", render: (value?: number) => display(value, "°C") },
  { key: "rain", label: "Mưa", render: (value?: number) => display(value, "mm/15 phút") },
  { key: "aqi", label: "AQI (Mỹ)", render: (value?: number) => display(value) },
];

export default function AdminWardsPage() {
  const [city, setCity] = useState<CityId>("danang");
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const { wards, places, points, loading, wardsFailed, checks } = useCityData(city, true, revision);
  const now = Date.now() / 1000;
  const rows = cityLocations(wards, places, "ward").map(location => {
    const [lon, lat] = location.coordinates;
    const read = (metric: "temperature_2m" | "precipitation" | "us_aqi") => {
      const point = nearestCell(points, metric, lon, lat);
      return point ? readingAt(point, metric, now)?.value : undefined;
    };
    return {
      ...location,
      type: ["Phường", "Xã", "Đặc khu"].find(value => location.name.startsWith(value + " ")) ?? "Khác",
      temperature: read("temperature_2m"), rain: read("precipitation"), aqi: read("us_aqi"),
    };
  });
  const filtered = rows.filter(row => (!type || type === row.type) &&
    (row.name.toLocaleLowerCase("vi").includes(q.trim().toLocaleLowerCase("vi")) || row.id.includes(q.trim())));
  const coverage = rows.filter(row => row.temperature !== undefined || row.rain !== undefined || row.aqi !== undefined).length;

  return <div className="space-y-5">
    <AdminPageHeader title="Quản lý phường, xã và đặc khu" description={"Danh mục hành chính đang dùng trên bản đồ " + cities[city].label + "."}
      actions={[{ label: "Làm mới", onClick: () => setRevision(value => value + 1) }]} />
    <div className="grid gap-4 sm:grid-cols-2">
      <AdminStatsCard title="Đơn vị trong danh mục" value={rows.length || "—"} icon={Landmark} color="blue" />
      <AdminStatsCard title="Đơn vị có số liệu mô hình" value={loading ? "—" : coverage} icon={MapPin} color="green" description="Có ít nhất một chỉ số hiện tại" />
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <CitySelect city={city} onChange={value => { setCity(value); setOffset(0); }} />
      <input aria-label="Tìm đơn vị hành chính" className={fieldClass} placeholder="Tên hoặc mã hành chính" value={q} onChange={event => { setQ(event.target.value); setOffset(0); }} />
      <select aria-label="Loại đơn vị" className={fieldClass} value={type} onChange={event => { setType(event.target.value); setOffset(0); }}>
        <option value="">Tất cả loại đơn vị</option><option>Phường</option><option>Xã</option><option>Đặc khu</option>
      </select>
    </div>
    <p className="text-sm text-gray-600 dark:text-gray-400">
      Danh mục và ranh giới từ <a className="underline" href={wards.metadata?.source || wardSource} target="_blank" rel="noreferrer">tinhthanhpho.com</a>
      {wards.metadata?.data_version && " · phiên bản " + wards.metadata.data_version}.
      {" "}Chỉ số lấy tại điểm mô hình gần tọa độ đại diện từ <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>.
      {" "}Kiểm tra thời tiết {dateLabel(checks.weather)}, không khí {dateLabel(checks.air)}.
    </p>
    {wardsFailed && <p role="alert" className="text-rose-700 dark:text-rose-400">Chưa tải được danh mục hành chính. Bấm Làm mới để thử lại.</p>}
    {!loading && rows.length > 0 && coverage === 0 && <p role="status" className="text-sm">Hiện chưa có số liệu mô hình đủ mới cho khu vực này.</p>}
    {!wardsFailed && <AdminDataTable columns={[...columns, { key: "map", label: "Bản đồ", render: (_: unknown, row: typeof rows[number]) => {
      const [lng, lat] = row.coordinates;
      return <Link className="font-medium underline" href={`/map?city=${city}&lat=${lat}&lng=${lng}`} aria-label={`Xem ${row.name} trên bản đồ`}>Mở bản đồ</Link>;
    } }]} data={filtered.slice(offset, offset + pageSize)} isLoading={!rows.length && loading}
      emptyMessage={rows.length ? "Không có đơn vị phù hợp" : "Chưa có danh mục hành chính"} />}
    <Pagination offset={offset} hasMore={offset + pageSize < filtered.length} onChange={setOffset} />
  </div>;
}
