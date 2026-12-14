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
  const choices = cityLocations(data.wards, data.places, scope).map(({ id, name, coordinates }) => ({
    id, label: name, point: nearestCell(data.points, metric, ...coordinates),
  }));
  const visible = choices.filter(choice => !filter || choice.id === filter);
  const ranked = visible.flatMap(choice => {
    const reading = choice.point && readingAt(choice.point, metric, now);
    return reading ? [{ id: choice.id,label: choice.label, value: reading.value,time:reading.time }] : [];
  }).sort((a,b)=>b.value-a.value);
  const bars=ranked.slice(0,16);
  const samples=uniqueCells(visible.flatMap(choice=>choice.point?[choice.point]:[]),metric);
  const latest = ranked.length ? Math.max(...ranked.map(row=>row.time)) : undefined;
  const label=metric==="precipitation"?"Lượng mưa":metrics[metric].label;
  const times = new Map<number, number[]>();
  for (const point of samples) {
    for (const {time, value} of point.hourly[metric] ?? []) {
      if (time < now || time > now+86400) continue;
      const values = times.get(time) ?? [];
      values.push(value);
      times.set(time, values);
    }
  }
  const series = [...times].sort(([a], [b]) => a - b).map(([time, values]) => ({
    label: modelTime.format(time * 1000), value: Number(average(values)?.toFixed(1)),
  }));
  const mean=average(samples.flatMap(point=>{
    const reading=readingAt(point,metric,now);
    return reading?[reading.value]:[];
  }));
  const unit = metric === "precipitation" ? "mm/15 phút" : metrics[metric].unit;
  const status = data.loading ? "Đang tải dữ liệu…" : "Chưa có dữ liệu phù hợp.";

  return <main className="min-h-screen bg-gray-50 pt-24 dark:bg-gray-900">
    <PublicHeader />
    <div className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="mb-2 text-3xl font-bold">Thống kê khu vực</h1>
      <p className="mb-4">Tổng hợp theo phường, xã và cơ sở đại học ở {cities[city].label}.</p>
      <ReportSources />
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{label} · {filter?visible[0]?.label:cities[city].label}</h2>
        {filter && <button className="font-semibold text-emerald-700 underline" onClick={()=>setFilter("")}>Xem tất cả</button>}
        <p className="text-sm">{latest ? "Mốc mô hình mới nhất · "+modelTime.format(latest*1000) : status}</p>
      </div>
      <ReportCards columns="lg:grid-cols-4" items={[
        ["Có dữ liệu",data.loading?"—":ranked.length+" / "+visible.length],
        [filter?"Giá trị hiện tại":"Trung bình mẫu",display(mean,unit)],
        ["Thấp nhất",display(ranked.at(-1)?.value,unit)],
        ["Cao nhất",display(ranked[0]?.value,unit)]
      ]}/>
      <p className="mb-5 text-sm">Trung bình tính một lần cho mỗi mẫu mô hình gần địa điểm đã chọn. Dấu — cho biết thiếu dữ liệu. Chọn một vùng trên bản đồ để xem riêng.</p>
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <section className={`${reportCard} lg:col-span-2`}>
          <h2 className="mb-4 text-xl font-semibold">Dự báo 24 giờ tới · {label} ({metric==="precipitation"?"mm/giờ":unit})</h2>
          {series.length ? <div className="h-[350px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" minTickGap={25} /><YAxis unit={` ${metrics[metric].unit}`} width={68} /><Tooltip /><Line type="linear" dataKey="value" name={label} unit={metric==="precipitation"?" mm/giờ":" "+unit} stroke="#19805b" dot={false} /></LineChart>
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
        <h2 className="mb-4 text-xl font-semibold">{label} hiện tại · {unit}</h2>
        {bars.length ? <div style={{height:Math.max(135,40*bars.length+52)}}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={bars} layout="vertical" margin={{right:28}}>
              <CartesianGrid horizontal={false} strokeDasharray="3 3" />
              <XAxis type="number" domain={["auto","auto"]}/>
              <YAxis type="category" dataKey="label" width={128} interval={0} tick={{fontSize:11}} tickFormatter={name=>name.length>22?name.slice(0,20)+"…":name}/>
              <Tooltip /><Bar dataKey="value" name={label} unit={" "+unit} fill="#19805b" maxBarSize={22} radius={[0,5,5,0]} />
            </BarChart>
          </ResponsiveContainer>
        </div> : <p role="status">{status}</p>}
        {ranked.length > 16 && <p className="mt-2 text-sm">Đang hiển thị 16 địa điểm có giá trị cao nhất trong {ranked.length} địa điểm có dữ liệu. Chọn một địa điểm để xem riêng.</p>}
        {!!ranked.length && <details className="mt-4"><summary className="cursor-pointer font-semibold">Xem đầy đủ {ranked.length} địa điểm</summary>
          <div className="max-h-80 overflow-auto">{ranked.map(row=><button key={row.id} onClick={()=>{setFilter(row.id);window.scrollTo({top:0,behavior:"smooth"});}}
            className="flex w-full justify-between gap-3 border-b py-3 text-left text-sm"><span>{row.label}</span><strong className="shrink-0">{display(row.value,unit)}</strong></button>)}</div>
        </details>}
      </section>
    </div>
  </main>;
}
