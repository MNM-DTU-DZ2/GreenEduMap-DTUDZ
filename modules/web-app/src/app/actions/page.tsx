/*
 * GreenEduMap-DTUDZ - Open Data Platform for Green Urban Development
 * Copyright (C) 2025 DTU-DZ2 Team
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

"use client";

import { useState } from "react";
import PublicHeader from "@/components/common/PublicHeader";
import CityDataMap from "@/components/map/CityDataMap";
import { useMobileEmbed } from "@/hooks/useMobileEmbed";
import { CitySelector, MetricSelector, ReportCards, ReportSources, reportCard } from "@/components/map/CityReportUI";
import { useCityData } from "@/hooks/useCityData";
import { cities, metrics, type CityId, type Metric } from "@/lib/city-map";
import { average, cityLocations, display, modelTime, nearestCell, readingAt, uniqueCells } from "@/lib/city-summary";

export default function ActionsPage() {
  const mobileEmbed = useMobileEmbed();
  const [city,setCity] = useState<CityId>("danang");
  const [metric,setMetric] = useState<Metric>("us_aqi");
  const [selected,setSelected] = useState<string>();
  const data = useCityData(city);
  const now = Date.now() / 1000;
  const rows = cityLocations(data.wards, data.places, "ward").flatMap(({ id, name, coordinates }) => {
    const read = (key: Metric) => {
      const point = nearestCell(data.points, key, ...coordinates);
      return point && readingAt(point, key, now);
    };
    const reading = read(metric);
    if (!reading) return [];
    const aqi = read("us_aqi")?.value;
    const heat = read("temperature_2m")?.value;
    const rain = read("precipitation")?.value;
    const actions = [
      aqi !== undefined && aqi >= 101 ? "Theo dõi AQI trước khi tổ chức hoạt động ngoài trời." : null,
      heat !== undefined && heat >= 35 ? "Ưu tiên khung giờ mát hoặc khu vực có bóng râm." : null,
      rain !== undefined && rain >= 2 ? "Kiểm tra dự báo mưa trước khi di chuyển hoặc tổ chức sự kiện." : null,
    ].filter((action): action is string => action !== null);
    return [{id, name, reading, aqi, heat, rain, actions, coordinates}];
  }).sort((a,b) => b.reading.value - a.reading.value);
  const detail = rows.find(row => row.id === selected);
  const unit = metric === "precipitation" ? "mm/15 phút" : metrics[metric].unit;
  const sampleMean = average(uniqueCells(data.points, metric).flatMap(point => {
    const reading = readingAt(point, metric, now);
    return reading ? [reading.value] : [];
  }));
  const status = data.loading ? "Đang tải dữ liệu…" : "Chưa có dữ liệu phù hợp.";
  return <main className={`min-h-screen bg-gray-50 dark:bg-gray-900 ${mobileEmbed ? "" : "pt-24"}`}>
    <PublicHeader />
    <div className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="mb-2 text-3xl font-bold">Hành động xanh theo khu vực</h1>
      <p className="mb-4">Gợi ý theo ngưỡng từ dữ liệu mô hình ở {cities[city].label}.</p>
      <ReportSources />
      <ReportCards columns="lg:grid-cols-4" items={[
        ["Khu vực có dữ liệu", data.loading ? "—" : String(rows.length)],
        ["Trung bình điểm mô hình", display(sampleMean, unit)],
        ["Giá trị cao nhất", display(rows[0]?.reading.value, unit)],
        ["Khu vực có gợi ý", data.loading ? "—" : String(rows.filter(row => row.actions.length).length)],
      ]} />
      <section className={`${reportCard} mb-6 grid gap-4 sm:grid-cols-2`}>
        <CitySelector city={city} onChange={value => { setCity(value); setSelected(undefined); }} />
        <MetricSelector metric={metric} onChange={value => { setMetric(value); setSelected(undefined); }} />
      </section>
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <section className={`${reportCard} lg:col-span-2`}>
          <h2 className="mb-3 text-xl font-semibold">Bản đồ theo chỉ số</h2>
          <div className="h-[500px] overflow-hidden rounded-lg"><CityDataMap embedded={{city,metric,data}} /></div>
        </section>
        <section className={`${reportCard} max-h-[570px] overflow-auto`}>
          <h2 className="mb-3 text-lg font-semibold">Khu vực và gợi ý</h2>
          {rows.length ? rows.map(row => <button type="button" key={row.id} onClick={() => setSelected(row.id)} className="block w-full border-b border-gray-200 py-3 text-left hover:underline dark:border-gray-700">
            <strong>{row.name} · {display(row.reading.value,unit)}</strong>
            <p className="mt-1 text-sm">{row.actions[0] ?? "Chưa có gợi ý theo ngưỡng."}</p>
          </button>) : <p role="status">{status}</p>}
        </section>
      </div>
      <section className={reportCard}>
        <h2 className="mb-4 text-lg font-semibold">Chi tiết dữ liệu theo khu vực</h2>
        <div className="overflow-auto"><table className="w-full text-left text-sm">
          <thead><tr>{["Phường/xã","Điểm đại diện (kinh độ, vĩ độ)","AQI","Nhiệt độ","Mưa","Mốc mô hình","Gợi ý"].map(label => <th className="px-2 py-3" key={label}>{label}</th>)}</tr></thead>
          <tbody>{rows.map(row => <tr className="border-t border-gray-200 dark:border-gray-700" key={row.id}>
            <td className="p-2"><button type="button" className="underline" onClick={() => setSelected(row.id)}>{row.name}</button></td>
            <td className="p-2">{row.coordinates.map(value => value.toFixed(3)).join(", ")}</td>
            <td className="p-2">{display(row.aqi)}</td><td className="p-2">{display(row.heat,"°C")}</td>
            <td className="p-2">{display(row.rain,"mm/15 phút")}</td><td className="p-2">{modelTime.format(row.reading.time*1000)}</td>
            <td className="p-2">{row.actions.join(" ") || "—"}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
      {detail && <div className="fixed inset-0 z-[99999] grid place-items-center bg-black/40 p-4">
        <section role="dialog" aria-modal="true" aria-label={detail.name} className={`${reportCard} w-full max-w-lg`}>
          <button type="button" className="float-right underline" onClick={() => setSelected(undefined)}>Đóng</button>
          <h2 className="mb-3 text-xl font-semibold">{detail.name}</h2>
          <p className="mb-3">{metrics[metric].label} · {display(detail.reading.value,unit)} · {modelTime.format(detail.reading.time*1000)}</p>
          {detail.actions.length ? <ul className="list-disc space-y-2 pl-5">{detail.actions.map(action => <li key={action}>{action}</li>)}</ul> : <p>Chưa có gợi ý theo ngưỡng.</p>}
        </section>
      </div>}
    </div>
  </main>;
}
