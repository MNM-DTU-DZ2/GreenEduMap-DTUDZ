"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { parseReport } from "../query";
import { report, type Report } from "../report";

const ReportMap = dynamic(() => import("../ReportMap"), {
  ssr: false,
  loading: () => <p>Đang mở bản đồ…</p>,
});

export default function MobileReport() {
  const [data, setData] = useState<Report>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      setError("");
      try {
        const query = parseReport(decodeURIComponent(window.location.hash.slice(1)));
        if (!query) throw new Error("Hãy nhập địa điểm và điều kiện cần kiểm tra.");
        const result = await report(query);
        if (active) setData(result);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Chưa tải được báo cáo.");
      }
    }
    void load();
    return () => { active = false; };
  }, [attempt]);

  return <main className="min-h-screen bg-white p-3 text-sm leading-5 text-slate-900">
    {data ? <>
      <p className="whitespace-pre-line break-words">{data.content}</p>
      <ReportMap data={data}/>
    </> : error ? <div role="alert">{error}
      <button className="mt-3 block rounded-lg bg-emerald-800 px-4 py-3 text-white" onClick={() => setAttempt(n=>n+1)}>Thử lại</button>
    </div> : <p role="status">Đang tra cứu trên bản đồ GreenEduMap…</p>}
  </main>;
}
