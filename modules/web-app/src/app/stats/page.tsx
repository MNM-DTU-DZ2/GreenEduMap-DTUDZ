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
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import PublicHeader from "@/components/common/PublicHeader";
import CityDataMap from "@/components/map/CityDataMap";
import { CitySelector, MetricSelector, ReportCards, ReportSources, reportCard, reportSelect } from "@/components/map/CityReportUI";
import { useCityData } from "@/hooks/useCityData";
import { cities, metrics, type CityId, type Metric } from "@/lib/city-map";
import { average, cityLocations, display, modelTime, nearestCell, readingAt, uniqueCells, type MapScope } from "@/lib/city-summary";

export default function StatsPage() {
  const [city, setCity] = useState<CityId>("danang");
  const [metric, setMetric] = useState<Metric>("us_aqi");
  const [scope, setScope] = useState<MapScope>("ward");
  const [filter, setFilter] = useState("");
  const data = useCityData(city);
  const now = Date.now() / 1000;
  const schools = data.places.features.filter(feature => feature.properties.kind === "university");
  const choices = cityLocations(data.wards, data.places, scope).map(({ id, name, coordinates }) => ({
    id, label: name, point: nearestCell(data.points, metric, ...coordinates),
  }));
  const visible = choices.filter(choice => !filter || choice.id === filter);
  const bars = visible.flatMap(choice => {
    const reading = choice.point && readingAt(choice.point, metric, now);
    return reading ? [{ label: choice.label, value: reading.value }] : [];
  }).slice(0, 16);
  const times = new Map<number, number[]>();
  for (const point of uniqueCells(visible.flatMap(choice => choice.point ? [choice.point] : []), metric)) {
    for (const {time, value} of point.hourly[metric] ?? []) {
      if (time < now - 3600) continue;
      const values = times.get(time) ?? [];
      values.push(value);
      times.set(time, values);
    }
  }
  const series = [...times].sort(([a], [b]) => a - b).map(([time, values]) => ({
    label: modelTime.format(time * 1000), value: average(values),
  }));
  const cityMean = (key: Metric) => average(uniqueCells(data.points, key).flatMap(point => {
    const reading = readingAt(point, key, now);
    return reading ? [reading.value] : [];
  }));
  const unit = metric === "precipitation" ? "mm/15 phút" : metrics[metric].unit;
  const status = data.loading ? "Đang tải dữ liệu…" : "Chưa có dữ liệu phù hợp.";

  return <main className="min-h-screen bg-gray-50 pt-24 dark:bg-gray-900">
    <PublicHeader />
    <div className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="mb-2 text-3xl font-bold">Thống kê khu vực</h1>
      <p className="mb-4">Tổng hợp theo phường, xã và cơ sở đại học ở {cities[city].label}.</p>
      <ReportSources />
      <ReportCards columns="lg:grid-cols-5" items={[
        ["AQI trung bình ô mẫu", display(cityMean("us_aqi"), "AQI")],
        ["Nhiệt độ trung bình ô mẫu", display(cityMean("temperature_2m"), "°C")],
        ["PM₂.₅ trung bình ô mẫu", display(cityMean("pm2_5"), "µg/m³")],
        ["Đại học, cao đẳng", data.places.snapshot ? String(schools.length) : "—"],
        ["Công viên, vườn", data.places.snapshot ? String(data.places.features.filter(f => f.properties.kind === "green").length) : "—"],
      ]} />
      <section className={`${reportCard} mb-6 grid gap-5 md:grid-cols-4`}>
        <CitySelector city={city} onChange={value => { setCity(value); setFilter(""); }} />
        <label className="block text-sm font-semibold">Loại dữ liệu
          <select className={reportSelect} value={scope} onChange={event => { setScope(event.target.value as typeof scope); setFilter(""); }}>
            <option value="ward">Phường, xã và đặc khu</option><option value="school">Cơ sở đại học</option>
          </select>
        </label>
        <label className="block text-sm font-semibold">Điểm so sánh
          <select className={reportSelect} value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="">Tất cả</option>
            {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
          </select>
        </label>
        <MetricSelector metric={metric} onChange={value => { setMetric(value); setFilter(""); }} />
      </section>
      <p className="mb-4 text-sm text-gray-600 dark:text-gray-300">Chỉ số lấy từ mô hình gần địa điểm trong khoảng có dữ liệu. Nhiều địa điểm có thể dùng chung một mẫu.</p>
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <section className={`${reportCard} lg:col-span-2`}>
          <h2 className="mb-4 text-xl font-semibold">Xu hướng dự báo theo giờ · {metrics[metric].label}</h2>
          {series.length ? <div className="h-[350px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" minTickGap={25} /><YAxis unit={` ${metrics[metric].unit}`} width={68} /><Tooltip /><Line type="linear" dataKey="value" name={metrics[metric].label} stroke="#19805b" dot={false} /></LineChart>
            </ResponsiveContainer>
          </div> : <p role="status">{status}</p>}
        </section>
        <section className={reportCard}>
          <h2 className="mb-4 text-xl font-semibold">Bản đồ khu vực</h2>
          <div className="h-[350px] overflow-hidden rounded-lg">
            <CityDataMap embedded={{city, metric, data, scope, filter, onSelect: setFilter}} />
          </div>
        </section>
      </div>
      <section className={reportCard}>
        <h2 className="mb-4 text-xl font-semibold">So sánh chỉ số theo khu vực · {unit}</h2>
        {bars.length ? <div className="h-[320px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bars}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" tickFormatter={label => label.length > 18 ? label.slice(0, 16) + "…" : label} /><YAxis /><Tooltip /><Bar dataKey="value" name={`${metrics[metric].label} (${unit})`} fill="#19805b" /></BarChart>
          </ResponsiveContainer>
        </div> : <p role="status">{status}</p>}
        {visible.length > 16 && <p className="mt-2 text-sm">Biểu đồ hiển thị tối đa 16 địa điểm có dữ liệu. Chọn một địa điểm để xem riêng.</p>}
      </section>
    </div>
  </main>;
}
