"use client";

import { useEffect, useState } from "react";
import { campusSource, cityMonitoring, floodAreas, floodSource, weatherSource } from "@/lib/smart-campus";

interface RainPeriod {
  from: string;
  until: string;
  millimeters: number;
}

interface Weather {
  checkedAt: string | null;
  periods: RainPeriod[];
  alerts: (RainPeriod & { advice: string })[];
  rainThreshold: number;
}

const clock = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

export default function SmartCampusPanel() {
  const [open, setOpen] = useState(false);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    async function refresh() {
      setLoading(true);
      try {
        const response = await fetch("/api/smart-campus", { signal: controller.signal });
        if (!response.ok) throw new Error("Smart Campus API unavailable");
        const data = await response.json();
        if (!controller.signal.aborted) setWeather(data.weather);
      } catch {
        if (!controller.signal.aborted) setWeather(null);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [open]);

  const now = Date.now();
  const periods = weather?.periods.filter((period) => Date.parse(period.until) > now) ?? [];
  const alerts = weather?.alerts.filter((period) => Date.parse(period.until) > now) ?? [];

  return (
    <details className="mb-6 rounded-lg border border-gray-300 p-3 text-sm dark:border-gray-700" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">Mưa và nguy cơ ngập · Thanh Khê</summary>
      <div className="mt-3 space-y-3">
        <a className="underline" href={campusSource.url}>{campusSource.name}</a>
        <section aria-live="polite">
          <h3 className="font-semibold">Dự báo mưa theo giờ cho khu vực Thanh Khê</h3>
          {periods.length ? (
            <>
              {weather?.checkedAt && <p>Lần kiểm tra nguồn {clock.format(new Date(weather.checkedAt))} (giờ Việt Nam).</p>}
              <ul className="mt-1 space-y-1">
                {periods.map((period) => (
                  <li key={period.until}>{clock.format(new Date(period.from))} đến {clock.format(new Date(period.until))} · {period.millimeters} mm</li>
                ))}
              </ul>
              {alerts.map((alert) => (
                <p className="mt-2 rounded bg-amber-100 p-2 text-amber-950" key={alert.until}>
                  Cần theo dõi nguy cơ ngập đến {clock.format(new Date(alert.until))}. Mô hình theo vùng dự báo {alert.millimeters} mm trong một giờ, đạt ngưỡng theo dõi của dự án ({weather?.rainThreshold} mm/giờ). {alert.advice}
                </p>
              ))}
            </>
          ) : <p>{loading ? "Đang tải dự báo…" : "Chưa có dữ liệu dự báo mới."}</p>}
          <a className="underline" href={weatherSource.url}>{weatherSource.name}</a>
        </section>
        <section>
          <h3 className="font-semibold">Các khu vực có nguy cơ khi mưa lớn</h3>
          <p>Danh mục trong phương án ứng phó thiên tai năm {floodSource.year}.</p>
          <ul className="my-2 list-disc space-y-1 pl-4">
            {floodAreas.map((area) => <li key={area.entry}>{area.name}</li>)}
          </ul>
          <a className="underline" href={floodSource.url}>{floodSource.name}, mục II</a>
          <p className="mt-2"><a className="underline" href={cityMonitoring.url}>{cityMonitoring.name}</a></p>
        </section>
      </div>
    </details>
  );
}
