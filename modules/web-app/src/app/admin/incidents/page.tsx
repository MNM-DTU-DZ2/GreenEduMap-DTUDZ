"use client";

import {useEffect, useState} from "react";
import {incidentCategories, incidentSeverities, type IncidentSeverity, type PublicIncident} from "@/lib/incidents";
import {floodLevel} from "@/lib/flood-roads";

const statuses = {pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối", archived: "Đã gỡ"};
type Status = keyof typeof statuses;
type Incident = PublicIncident & {description: string; accuracy: number | null; reason?: string; flood_confirmation_note?: string};

function RainEvidence({id}: {id: string}) {
  const [data, setData] = useState<{points: {time: number; value: number}[]; submitted: number}>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/incidents/moderation/${id}/rain`, {signal: controller.signal}).then(async response => {
      if (!response.ok) throw new Error();
      setData(await response.json());
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id]);
  const format = new Intl.DateTimeFormat("vi-VN", {timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit"});
  const max = Math.max(1, ...(data?.points.map(point => point.value) ?? []));
  const reportHour = data && Math.ceil(data.submitted / 3600) * 3600;
  return <section className="rounded-lg border p-3 text-sm">
    <h3 className="font-semibold">Đối chiếu lượng mưa tại vị trí báo cáo</h3>
    <p className="mb-2">Open-Meteo · mm cộng dồn trong giờ trước mốc hiển thị. Dùng cùng chỉ số lượng mưa trên bản đồ.</p>
    {failed || data?.points.length === 0 ? <p>Chưa có số liệu mô hình. Có thể xem xét mô tả và ảnh hiện trường.</p>
      : !data ? <p role="status">Đang tải biểu đồ…</p> : <>
        <p>Giờ gửi báo cáo {format.format(data.submitted * 1000)} · giờ Việt Nam</p>
        <div className="mt-2 flex items-end gap-1 overflow-x-auto" aria-label="Biểu đồ mưa quanh thời điểm gửi">
          {data.points.map(({time, value}) => <div key={time} className="flex min-w-8 flex-1 flex-col items-center" title={`${format.format(time * 1000)} · ${value} mm`}>
            <span className="text-[10px]">{Number(value.toFixed(1))}</span>
            <span className={`w-3 rounded-t ${time === reportHour ? "bg-violet-700" : "bg-sky-500"}`} style={{height: 2 + value / max * 36}} />
            <span className="text-[10px]">{format.format(time * 1000)}</span>
          </div>)}
        </div>
        <p className="mt-2">Cột tím đánh dấu giờ bao gồm lúc gửi. Số liệu mô hình có thể khác tình hình tại chỗ.</p>
      </>}
  </section>;
}

export default function AdminIncidents() {
  const [status, setStatus] = useState<Status>("pending");
  const [offset, setOffset] = useState(0);
  const [category, setCategory] = useState("");
  const [revision, setRevision] = useState(0);
  const [items, setItems] = useState<Incident[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Incident>();
  const [reason, setReason] = useState("");
  const [severity, setSeverity] = useState<IncidentSeverity | "">("");
  const [publishPhoto, setPublishPhoto] = useState(false);
  const [floodRoad, setFloodRoad] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    const params = new URLSearchParams({status, offset: String(offset)});
    if (category) params.set("category", category);
    void fetch(`/api/incidents/moderation?${params}`, {signal: controller.signal})
      .then(async response => {
        if (!response.ok) throw new Error(response.status === 403 ? "Chỉ quản trị viên được duyệt báo cáo." : "Chưa tải được báo cáo.");
        const data = await response.json();
        if (!controller.signal.aborted) { setItems(data.items); setMore(data.has_more); }
      })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [status, offset, category, revision]);

  async function review(decision: "approved" | "rejected" | "archived" | "reconfirmed") {
    if (!selected || saving) return;
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(`/api/incidents/moderation/${selected.id}`, {
        method: "PATCH",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({status: decision, reason: reason.trim(), severity: severity || null, publish_photo: publishPhoto,
          flood_road: (decision === "approved" || decision === "reconfirmed") && selected.category === "flood" && selected.accuracy != null && selected.accuracy <= 60 ? floodRoad.trim() || null : null}),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Chưa lưu được quyết định.");
      setSelected(undefined);
      setRevision(value => value + 1);
      setMessage(decision === "reconfirmed" ? "Đã xác nhận vẫn còn ngập. Cảnh báo có hiệu lực thêm 24 giờ." : decision === "approved" ? "Đã công khai sự cố trên bản đồ." : decision === "archived" ? "Đã gỡ báo cáo và lưu lý do." : "Đã gửi lý do từ chối cho người báo cáo.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Chưa lưu được quyết định.");
    } finally {
      setSaving(false);
    }
  }

  const canReconfirm = status === "approved" && selected?.category === "flood";
  const previewRadius = floodLevel({severity: severity || selected?.severity || null}).radius;

  return <section className="space-y-4 text-gray-900 dark:text-gray-100">
    <h1 className="text-2xl font-bold">Duyệt báo cáo sự cố</h1>
    <div className="flex flex-wrap items-center gap-3">
      <label htmlFor="incident-status">Trạng thái</label>
      <select id="incident-status" className="rounded border p-2 dark:bg-gray-900" value={status} onChange={event => {
        setStatus(event.target.value as Status); setOffset(0); setSelected(undefined); setMessage("");
      }}>
        {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <label htmlFor="incident-category">Loại sự cố</label>
      <select id="incident-category" className="rounded border p-2 dark:bg-gray-900" value={category} onChange={event => {
        setCategory(event.target.value); setOffset(0); setSelected(undefined); setMessage("");
      }}>
        <option value="">Tất cả</option>
        {Object.entries(incidentCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <button type="button" className="underline" onClick={() => setRevision(value => value + 1)}>Tải lại</button>
    </div>
    {message && <p role="status">{message}</p>}
    {loading ? <p role="status">Đang tải báo cáo…</p> : error ? <p role="alert">{error}</p> : !items.length ? <p>Chưa có báo cáo ở trạng thái này.</p> :
      <ul className="space-y-3">
        {items.map(item => <li key={item.id} className="rounded-xl border border-gray-300 p-4 dark:border-gray-700">
          <h2 className="font-semibold">{item.title}</h2>
          <p className="text-sm">{incidentCategories[item.category]} · {item.severity ? incidentSeverities[item.severity].label : "Chưa xếp mức"} · {new Date(item.created_at).toLocaleString("vi-VN")}</p>
          <p className="my-2 whitespace-pre-wrap break-words">{item.description}</p>
          <p className="text-sm">Vĩ độ {item.latitude.toFixed(6)} · Kinh độ {item.longitude.toFixed(6)} · {item.accuracy == null ? "Ghim thủ công · cần xác minh" : "GPS ±"+Math.ceil(item.accuracy)+" m"}</p>
          <a className="text-sm underline" href={`/map?lat=${item.latitude}&lng=${item.longitude}`} target="_blank" rel="noreferrer">Kiểm tra vị trí trên bản đồ</a>
          {item.reason && <p className="text-sm">Ghi chú duyệt · {item.reason}</p>}
          {item.flood_road && <p className="text-sm">Đường đã đối chiếu · {item.flood_road}</p>}
          {item.flood_confirmed_at && <p className="text-sm">Xác nhận ngập gần nhất · {new Date(item.flood_confirmed_at).toLocaleString("vi-VN", {timeZone: "Asia/Ho_Chi_Minh"})}</p>}
          {item.flood_confirmation_note && <p className="text-sm">Căn cứ xác nhận lại · {item.flood_confirmation_note}</p>}
          {status !== "archived" && <button type="button" className="ml-4 text-sm font-semibold underline" onClick={() => {
            setSelected(item); setReason(""); setMessage(""); setSeverity(item.severity ?? ""); setPublishPhoto(false); setFloodRoad(item.flood_road ?? "");
          }}>{status === "pending" ? "Xem xét báo cáo" : status === "approved" && item.category === "flood" ? "Xác nhận lại hoặc gỡ" : "Xem và gỡ báo cáo"}</button>}
        </li>)}
      </ul>}
    {!loading && !error && <div className="flex gap-4">
      <button type="button" className="underline disabled:opacity-40" disabled={offset === 0} onClick={() => setOffset(offset - 50)}>Trang trước</button>
      <button type="button" className="underline disabled:opacity-40" disabled={!more} onClick={() => setOffset(offset + 50)}>Trang sau</button>
    </div>}
    {selected && <div role="dialog" aria-modal="true" aria-label="Quyết định báo cáo" className="fixed inset-0 z-[99999] grid place-items-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-xl bg-white p-6 dark:bg-gray-900">
        <h2 className="font-semibold">{selected.title}</h2>
        {(selected.category === "rain" || selected.category === "flood") && <RainEvidence key={selected.id} id={selected.id} />}
        {selected.has_photo && <img src={`/api/incidents/moderation/${selected.id}/photo`} alt="Ảnh hiện trường do người dùng gửi" className="max-h-60 rounded object-contain" />}
        {(status === "pending" || canReconfirm) && <>
          {selected.category === "flood" && (selected.accuracy != null && selected.accuracy <= 60 ? <label className="block text-sm">Tên đường đã xác minh (tùy chọn)
            <input value={floodRoad} maxLength={120} onChange={event => setFloodRoad(event.target.value)} className="mt-1 w-full rounded border p-2 dark:bg-gray-900" />
            <span className="mt-1 block text-xs">Tên đường bổ sung ngữ cảnh. Bán kính cảnh báo lấy theo mức độ bên dưới.</span>
          </label> : null)}
          <label className="block">Mức độ công khai
            <select value={severity} onChange={event => setSeverity(event.target.value as IncidentSeverity | "")} className="ml-2 rounded border p-2 dark:bg-gray-900">
              <option value="">Chưa xếp mức</option>
              {Object.entries(incidentSeverities).map(([key, level]) => <option key={key} value={key}>{level.label}</option>)}
            </select>
          </label>
          {selected.category === "flood" && <p className="text-sm">{selected.accuracy == null ? "Ghim thủ công chỉ hiển thị điểm sau khi duyệt, không suy ra đường ngập." : selected.accuracy <= previewRadius
            ? `Bán kính cảnh báo ${previewRadius} m. Các đoạn đường trong vòng sẽ đổi màu.`
            : `Sai số GPS vượt bán kính ${previewRadius} m. Bản đồ chỉ hiện điểm báo cáo.`}</p>}
          {status === "pending" && selected.has_photo && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={publishPhoto} onChange={event => setPublishPhoto(event.target.checked)} /> Công khai ảnh trên bản đồ sau khi duyệt
          </label>}
        </>}
        <label className="block">{canReconfirm ? "Căn cứ xác nhận vẫn ngập hoặc lý do gỡ" : "Lý do (bắt buộc khi từ chối hoặc gỡ)"}
          <textarea maxLength={300} value={reason} onChange={event => setReason(event.target.value)} className="mt-1 w-full rounded border p-2 dark:bg-gray-900" />
        </label>
        {message && <p role="alert">{message}</p>}
        <div className="flex flex-wrap gap-4">
          {status === "pending" && <>
            <button className="rounded bg-emerald-700 px-3 py-2 text-white disabled:opacity-50" type="button" disabled={saving} onClick={() => void review("approved")}>Duyệt và công khai</button>
            <button className="rounded border px-3 py-2 disabled:opacity-50" type="button" disabled={saving || !reason.trim()} onClick={() => void review("rejected")}>Từ chối</button>
          </>}
          {canReconfirm && <button className="rounded bg-emerald-700 px-3 py-2 text-white disabled:opacity-50" type="button" disabled={saving || !reason.trim()} onClick={() => void review("reconfirmed")}>Xác nhận vẫn còn ngập</button>}
          <button className="rounded border px-3 py-2 text-red-700 disabled:opacity-50" type="button" disabled={saving || !reason.trim()} onClick={() => void review("archived")}>Gỡ và lưu lịch sử</button>
          <button className="underline" type="button" disabled={saving} onClick={() => setSelected(undefined)}>Đóng</button>
        </div>
      </div>
    </div>}
  </section>;
}
