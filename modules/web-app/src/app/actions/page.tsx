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
  const [query,setQuery] = useState("");
  const [onlyAlerts,setOnlyAlerts] = useState(false);
  const label=metric==="precipitation"?"Lượng mưa":metrics[metric].label;
  const data = useCityData(city);
  const now = Date.now() / 1000;
  const locations=cityLocations(data.wards,data.places,"ward");
  const rows = locations.flatMap(({ id, name, coordinates }) => {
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
      aqi !== undefined && aqi >= 101 ? "AQI "+display(aqi)+" (từ 101) · Theo dõi chất lượng không khí trước khi tổ chức hoạt động ngoài trời." : null,
      heat !== undefined && heat >= 35 ? "Nhiệt độ "+display(heat,"°C")+" (từ 35 °C) · Ưu tiên khung giờ mát hoặc khu vực có bóng râm." : null,
      rain !== undefined && rain >= 2 ? "Mưa "+display(rain,"mm/15 phút")+" (từ 2 mm) · Kiểm tra dự báo mưa trước khi di chuyển hoặc tổ chức sự kiện." : null,
    ].filter((action): action is string => action !== null);
    return [{id, name, reading, aqi, heat, rain, actions, coordinates}];
  }).sort((a,b) => b.reading.value - a.reading.value);
  const alerts=rows.filter(row=>row.actions.length);
  const visible=rows.filter(row=>(!onlyAlerts || row.actions.length>0) && row.name.toLowerCase().includes(query.trim().toLowerCase()));
  const fallback=(row:typeof rows[number])=>[row.aqi,row.heat,row.rain].includes(undefined)?"Thiếu một số chỉ số để đánh giá.":"Chưa chạm ngưỡng nhắc nhở.";
  const detail = rows.find(row => row.id === selected);
  const unit = metric === "precipitation" ? "mm/15 phút" : metrics[metric].unit;
  const sampleMean = average(uniqueCells(locations.flatMap(({coordinates})=>{const point=nearestCell(data.points,metric,...coordinates);return point?[point]:[];}), metric).flatMap(point => {
    const reading = readingAt(point, metric, now);
    return reading ? [reading.value] : [];
  }));
  const status = data.loading ? "Đang tải dữ liệu…" : "Chưa có dữ liệu phù hợp.";
  return <main className={`min-h-screen bg-gray-50 dark:bg-gray-900 ${mobileEmbed ? "" : "pt-24"}`}>
    {!mobileEmbed && <PublicHeader />}
    <div className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="mb-2 text-3xl font-bold">Hành động xanh theo khu vực</h1>
      <p className="mb-4">{cities[city].label} · Chọn chỉ số để xếp hạng phường, xã và xem gợi ý trước khi đi lại hoặc tổ chức hoạt động.</p>
      <ReportSources />
      <section className={`${reportCard} mb-6 grid gap-4 sm:grid-cols-2`}>
        <CitySelector city={city} onChange={value => { setCity(value);setQuery("");setOnlyAlerts(false); setSelected(undefined); }} />
        <MetricSelector metric={metric} onChange={value => { setMetric(value); setSelected(undefined); }} />
      </section>
      <h2 className="mb-3 text-lg font-semibold">{label} hiện tại · {cities[city].label}</h2>
      <ReportCards columns="lg:grid-cols-4" items={[
        ["Khu vực có dữ liệu", data.loading ? "—" : rows.length+" / "+locations.length],
        ["Trung bình điểm mô hình", display(sampleMean, unit)],
        ["Giá trị cao nhất", display(rows[0]?.reading.value, unit)],
        ["Khu vực có gợi ý", data.loading ? "—" : String(alerts.length)],
      ]} />
      <section className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
        <h2 className="mb-2 text-lg font-semibold">Việc nên làm</h2>
        <div className="grid gap-3 md:grid-cols-3">{[
          ["AQI từ 101",rows.filter(r=>r.aqi!==undefined && r.aqi>=101).length,"Kiểm tra chất lượng không khí trước khi ra ngoài."],
          ["Nhiệt độ từ 35 °C",rows.filter(r=>r.heat!==undefined && r.heat>=35).length,"Chọn giờ mát hoặc nơi có bóng râm."],
          ["Mưa từ 2 mm/15 phút",rows.filter(r=>r.rain!==undefined && r.rain>=2).length,"Xem dự báo mưa và báo cáo ngập trên tuyến đi."]
        ].map(([name,count,action])=><div className="rounded-lg bg-white p-3 text-sm" key={name}>
          <strong>{name} · {rows.length?count:"—"} khu vực</strong><p className="mt-1">{action}</p>
        </div>)}</div>
        <p className="mt-2 text-xs">Ngưỡng nhắc nhở của dự án áp dụng cho các khu vực có dữ liệu {label}. Một khu vực có thể nhận nhiều gợi ý. Dấu — là thiếu dữ liệu.</p>
      </section>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <input type="search" aria-label="Tìm phường, xã" placeholder="Tìm phường, xã" className="rounded-xl border bg-transparent px-4 py-2" value={query} onChange={e=>setQuery(e.target.value)}/>
        <button className="rounded-xl border px-3 py-2 aria-pressed:bg-emerald-800 aria-pressed:text-white" aria-pressed={onlyAlerts} onClick={()=>setOnlyAlerts(v=>!v)}>Chỉ xem nơi có gợi ý ({alerts.length})</button>
      </div>
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <section className={`${reportCard} lg:col-span-2`}>
          <h2 className="mb-3 text-xl font-semibold">Bản đồ · {label} ({unit})</h2>
          <div className="h-[500px] overflow-hidden rounded-lg"><CityDataMap embedded={{city,metric,data,onSelect:setSelected}} /></div>
        </section>
        <section className={`${reportCard} max-h-[570px] overflow-auto`}>
          <h2 className="mb-3 text-lg font-semibold">Danh sách · {visible.length} khu vực</h2>
          {visible.length ? visible.map(row => <button type="button" key={row.id} onClick={() => setSelected(row.id)} className="block w-full border-b border-gray-200 py-3 text-left hover:underline dark:border-gray-700">
            <strong>{row.name} · {display(row.reading.value,unit)}</strong>
            <p className="mt-1 text-sm">{row.actions[0] ?? fallback(row)}</p>
          </button>) : <p role="status">{rows.length?"Không có khu vực khớp bộ lọc.":status}</p>}
        </section>
      </div>
      <section className={reportCard}>
        <h2 className="mb-4 text-lg font-semibold">Chi tiết dữ liệu theo khu vực</h2>
        <div className="overflow-auto"><table className="w-full text-left text-sm">
          <thead><tr>{["Phường/xã","Chỉ số đã chọn","AQI","Nhiệt độ","Mưa","Mốc mô hình","Gợi ý"].map(label => <th className="px-2 py-3" key={label}>{label}</th>)}</tr></thead>
          <tbody>{visible.map(row => <tr className="border-t border-gray-200 dark:border-gray-700" key={row.id}>
            <td className="p-2"><button type="button" className="underline" onClick={() => setSelected(row.id)}>{row.name}</button></td>
            <td className="p-2">{display(row.reading.value,unit)}</td>
            <td className="p-2">{display(row.aqi)}</td><td className="p-2">{display(row.heat,"°C")}</td>
            <td className="p-2">{display(row.rain,"mm/15 phút")}</td><td className="p-2">{modelTime.format(row.reading.time*1000)}</td>
            <td className="p-2">{row.actions.join(" ") || fallback(row)}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
      {detail && <div className="fixed inset-0 z-[99999] grid place-items-center bg-black/40 p-4">
        <section role="dialog" aria-modal="true" aria-label={detail.name} className={`${reportCard} w-full max-w-lg`}>
          <button type="button" className="float-right underline" onClick={() => setSelected(undefined)}>Đóng</button>
          <h2 className="mb-3 text-xl font-semibold">{detail.name}</h2>
          <p className="mb-3">{label} · {display(detail.reading.value,unit)} · {modelTime.format(detail.reading.time*1000)}</p>
          <p className="mb-3">AQI {display(detail.aqi)} · Nhiệt độ {display(detail.heat,"°C")} · Mưa {display(detail.rain,"mm/15 phút")}</p>
          {detail.actions.length ? <ul className="list-disc space-y-2 pl-5">{detail.actions.map(action => <li key={action}>{action}</li>)}</ul> : <p>{fallback(detail)}</p>}
        </section>
      </div>}
    </div>
  </main>;
}
