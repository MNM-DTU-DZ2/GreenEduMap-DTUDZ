"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCityData } from "@/hooks/useCityData";
import { nearestCell, readingAt, display } from "@/lib/city-summary";
import { incidentCategories, incidentSeverities, type PublicIncident } from "@/lib/incidents";
import { activeFlood } from "@/lib/flood-roads";
import { campusSource } from "@/lib/smart-campus";

const statuses = {planned: "Dự kiến", indoor: "Chuyển vào trong nhà", postponed: "Hoãn", done: "Đã hoàn thành", cancelled: "Đã hủy", draft: "Bản nháp", published: "Đã công bố"};
type Entry = {id?: string; kind: "course" | "activity"; title: string; description: string; status: keyof typeof statuses; starts: string | null; campus: string; lessons: string[]};
const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900";
const button = "rounded-lg bg-emerald-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const card = "min-w-0 [overflow-wrap:anywhere] space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const date = new Intl.DateTimeFormat("vi-VN",{dateStyle:"short", timeStyle:"short", timeZone:"Asia/Ho_Chi_Minh"});
const campus = "Đại học Duy Tân · 254 Nguyễn Văn Linh";
const center = [108.2096708, 16.0600566] as const;
const fieldExamples = [
  ["Rác cạnh lối vào", 108.20996, 16.06018],
  ["Vũng nước sau mưa", 108.20895, 16.05985],
  ["Ùn xe giờ tan học", 108.21032, 16.06053],
] as const;

function Environment({starts}: {starts: string | null}) {
  const {points, loading} = useCityData("danang");
  const [demo, setDemo] = useState(false);
  const reports = useQuery({
    queryKey: ["campus-incidents"], refetchInterval: 30_000,
    queryFn: async () => {
      const response = await fetch("/api/incidents/public?west=108.199&east=108.221&south=16.050&north=16.071",{cache:"no-store"});
      if (!response.ok) throw new Error();
      const data: {items: PublicIncident[]} = await response.json();
      return data.items.map(item => ({...item, distance: Math.round(Math.hypot((item.longitude-center[0])*106975,(item.latitude-center[1])*111320))}))
        .filter(item => item.distance <= 1000 && (item.category === "flood" ? activeFlood(item) :
          Date.now() - Date.parse(item.created_at) < (item.category === "traffic" ? 3600000 : 86400000)))
        .sort((a,b) => a.distance - b.distance);
    },
  });
  const now = Date.now() / 1000;
  const target = starts ? Math.ceil(Date.parse(starts) / 3600000) * 3600 : undefined;
  function read(metric: "us_aqi" | "temperature_2m" | "precipitation" | "wind_speed_10m") {
    const point = nearestCell(points,metric,...center);
    if (!point) return;
    return target ? point.hourly[metric]?.find(item => item.time === target)?.value : readingAt(point,metric,now)?.value;
  }
  const air = read("us_aqi"), temperature = read("temperature_2m"), rain = read("precipitation"), wind = read("wind_speed_10m");
  const reasons = [];
  if (air != null && air > 100) reasons.push("AQI trên 100");
  if (temperature != null && temperature >= 35) reasons.push("nhiệt độ từ 35 °C");
  if (rain != null && rain > 0) reasons.push("có mưa");
  if (wind != null && wind >= 35) reasons.push("gió từ 35 km/h");
  if (reports.data?.some(item=>item.category==="flood")) reasons.push("gần điểm báo ngập còn hiệu lực");
  const missing = [air,temperature,rain,wind].some(value => value == null);
  return <div className="space-y-4">
    <section className={card}>
      <h2 className="text-lg font-semibold">Môi trường quanh trường</h2>
      <a href={campusSource.url} className="text-sm underline">{campus}</a>
      <p className="text-sm">{target ? "Dự báo đến " + date.format(target*1000) : "Ước tính hiện tại"} · <a className="underline" href="https://open-meteo.com/">Open-Meteo / CAMS</a></p>
      <div className="grid grid-cols-2 gap-2">{[["AQI Mỹ",display(air)],["Nhiệt độ",display(temperature,"°C")],["Mưa",display(rain,target?"mm/giờ":"mm/15 phút")],["Gió",display(wind,"km/h")]].map(([label,value])=>
        <div key={label} className="rounded-xl bg-slate-50 p-3 text-sm">{label}<strong className="block text-lg">{value}</strong></div>)}</div>
      <div className="rounded-xl bg-amber-50 p-3 text-sm">
        <strong>Căn cứ điều chỉnh hoạt động</strong>
        <p>{loading ? "Đang lấy dữ liệu…" : reasons.length ? "Cân nhắc đổi giờ hoặc chuyển vào trong nhà vì " + reasons.join(", ") + "." : "Kiểm tra hiện trường trước khi tổ chức."}</p>
        {missing && !loading && <p>Thiếu dữ liệu cho thời điểm này. Chọn giờ trong khoảng dự báo 24 giờ hoặc kiểm tra lại gần ngày tổ chức.</p>}
        <p className="mt-2 text-xs">Ngưỡng rà soát nội bộ. Các báo cáo bên dưới phản ánh hiện trạng gần đây.</p>
      </div>
    </section>
    <section className={card}>
      <h2 className="text-lg font-semibold">Điểm nóng cần kiểm tra · 1 km</h2>
      {reports.isError ? <p>Chưa tải được báo cáo.</p> : reports.isPending ? <p>Đang tải…</p> : !reports.data.length && <p>Chưa có báo cáo mới đã duyệt trong phạm vi này.</p>}
      {reports.data?.map(item=><Link className="block border-t pt-2 text-sm underline" key={item.id} href={`/map?lat=${item.latitude}&lng=${item.longitude}`}>
        {incidentCategories[item.category]} · {item.title} · {item.distance} m · {item.severity && incidentSeverities[item.severity].label} · {date.format(new Date(item.created_at))}
      </Link>)}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={demo} onChange={e=>setDemo(e.target.checked)}/> Xem báo cáo mô phỏng</label>
      {demo && fieldExamples.map(([title,lng,lat])=><Link className="block rounded-lg bg-indigo-50 p-2 text-sm text-indigo-900" key={title} href={`/map?lat=${lat}&lng=${lng}`}>Mô phỏng · {title} · Xem vị trí</Link>)}
    </section>
  </div>;
}

export default function SchoolWorkspace({courses=false,create=false}: {courses?: boolean;create?:boolean}) {
  const kind = courses ? "course" : "activity";
  const blank: Entry = {kind,title:"",description:"",status:courses?"draft":"planned",starts:null,campus:courses?"":campus,lessons:courses?[""]:[]};
  const [draft,setDraft] = useState<Entry>(blank);
  const [editing,setEditing]=useState(create);
  const [saving,setSaving] = useState(false);
  const [message,setMessage] = useState("");
  const list = useQuery({queryKey:["school-items"],gcTime:0,staleTime:0,retry:false,queryFn:async()=>{
    const response=await fetch("/api/school",{cache:"no-store"});
    if(!response.ok) throw new Error();
    return response.json() as Promise<Array<Entry & {updated:string}>>;
  }});
  async function save() {
    if(saving) return;
    setSaving(true);
    setMessage("");
    try {
      const response=await fetch("/api/school",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(draft)});
      if(!response.ok) throw new Error();
      setDraft(blank);
      setEditing(false);
      await list.refetch();
      setMessage("Đã lưu " + draft.title);
    } catch { setMessage("Chưa lưu được. Kiểm tra nội dung, thời gian và phiên đăng nhập."); }
    finally { setSaving(false); }
  }
  const items=list.data?.filter(item=>item.kind===kind);
  return <main className="min-h-screen bg-slate-50 text-slate-900">
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
      <nav className="flex flex-wrap gap-5 text-sm font-semibold text-emerald-800">
        <Link href="/">GreenEduMap</Link><Link href="/school/dashboard">Hoạt động ngoài trời</Link><Link href="/school/courses">Quản lý khóa học</Link><Link href="/courses">Thư viện</Link><Link href="/map">Bản đồ chính</Link><Link href="/school/profile">Tài khoản</Link>
      </nav>
      <h1 className="text-3xl font-bold">{courses?"Khóa học của trường":"Hoạt động ngoài trời"}</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>{courses?"Quản lý bản nháp và bài học đã công bố.":"Theo dõi cơ sở 254 Nguyễn Văn Linh, Đà Nẵng."}</p>
        {!editing && <button className={button} onClick={()=>{setDraft(blank);setMessage("");setEditing(true);}}>{courses?"Tạo khóa học":"Lên lịch hoạt động"}</button>}
      </div>
      {message && <p role="status" className="rounded-xl border bg-white p-3">{message}</p>}
      <div className={courses?"mx-auto max-w-4xl":"grid items-start gap-5 lg:grid-cols-2"}>
        {editing ? <form className={card} onSubmit={event=>{event.preventDefault();void save();}}>
            <h2 className="text-lg font-semibold">{draft.id?"Chỉnh sửa":courses?"Tạo khóa học":"Lên lịch hoạt động"}</h2>
            <label className="block text-sm">Tên {courses?"khóa học":"hoạt động"}<input required minLength={3} maxLength={120} className={input} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
            {!courses && <label className="block text-sm">Bắt đầu (giờ Việt Nam)<input type="datetime-local" required className={input}
              value={draft.starts ? new Date(Date.parse(draft.starts)+7*3600000).toISOString().slice(0,16):""}
              onChange={e=>setDraft({...draft,starts:e.target.value?e.target.value+"+07:00":null})}/></label>}
            <label className="block text-sm">{courses?"Mục tiêu và mô tả":"Kế hoạch, địa điểm và căn cứ điều chỉnh"}<textarea className={input} required minLength={5} maxLength={2000} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label>
            {draft.lessons.map((body,i)=><div key={i}>
              <label className="block text-sm">Bài {i+1}<textarea className={input} rows={5} required minLength={3} maxLength={4000} value={body} onChange={e=>setDraft({...draft,lessons:draft.lessons.map((old,j)=>j===i?e.target.value:old)})}/></label>
              {draft.lessons.length>1 && <button type="button" className="text-xs underline" onClick={()=>setDraft({...draft,lessons:draft.lessons.filter((_,j)=>j!==i)})}>Bỏ bài {i+1}</button>}
            </div>)}
            {courses && draft.lessons.length<30 && <button type="button" className="text-sm font-semibold text-emerald-800" onClick={()=>setDraft({...draft,lessons:[...draft.lessons,""]})}>+ Thêm bài học</button>}
            <label className="block text-sm">Trạng thái<select className={input} value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value as Entry["status"]})}>
              {Object.entries(statuses).filter(([key])=>courses===["draft","published"].includes(key)).map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </select></label>
            <button disabled={saving} className={button}>{saving?"Đang lưu…":courses?"Lưu khóa học":"Lưu hoạt động"}</button>
            <button type="button" disabled={saving} className="ml-3 underline" onClick={()=>{setDraft(blank);setMessage("");setEditing(false);}}>Hủy</button>
          </form> : <section className={card}>
          <h2 className="text-lg font-semibold">{courses?"Danh sách khóa học":"Lịch hoạt động"} · {items?.length ?? "…"}</h2>
          {list.isError && <button onClick={()=>void list.refetch()}>Không tải được danh sách. Thử lại</button>}
          {items?.length===0 && <p>Chưa có mục nào.</p>}
          {items?.sort((a,b)=>courses?0:Date.parse(a.starts!)-Date.parse(b.starts!)).map(({updated, ...entry})=><article key={entry.id} className="space-y-2 border-t pt-4">
            <h3 className="font-semibold">{entry.title}</h3>
            <p className="text-sm text-emerald-800">{statuses[entry.status]} · {entry.starts?date.format(new Date(entry.starts)):entry.lessons.length+" bài học"}</p>
            <p className="whitespace-pre-wrap break-words text-sm">{entry.description}</p>
            <button className="text-sm font-semibold underline" onClick={()=>{setMessage("");setEditing(true);setDraft(entry);window.scrollTo({top:0,behavior:"smooth"});}}>Chỉnh sửa</button>
          </article>)}
        </section>}
        {!courses && <Environment starts={draft.starts}/>}
      </div>
    </div>
  </main>;
}
