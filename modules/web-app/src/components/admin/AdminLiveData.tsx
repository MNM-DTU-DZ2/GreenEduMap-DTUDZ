"use client";

import { useQuery } from "@tanstack/react-query";
import { cities, isCity, type CityId } from "@/lib/city-map";

export const roleLabels: Record<string, string> = {
  admin: "Quản trị viên", citizen: "Người dân", volunteer: "Tình nguyện viên",
  developer: "Nhà phát triển", school: "Trường học",
};
export const incidentStatuses: Record<string, string> = {
  pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối", archived: "Đã gỡ",
};

export type Overview = {
  roles: Record<string, number>;
  active_users: number;
  incident_statuses: Record<string, number>;
  recent_incidents: { id: string; title: string; status: string; created_at: string }[];
};

export const pageSize = 25;
const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", dateStyle: "short", timeStyle: "short",
});

export function dateLabel(date: string | null | undefined) {
  return date ? dateFormat.format(new Date(date)) : "—";
}

export function useAdminData<T>(view: "overview" | "users" | "logs", filters = "") {
  return useQuery({
    queryKey: ["admin", view, filters],
    refetchInterval: 30_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/admin-data/${view}${filters ? `?${filters}` : ""}`, { signal, cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 401 || response.status === 403
        ? "Cần phiên đăng nhập của quản trị viên." : "Chưa tải được dữ liệu quản trị. Vui lòng thử lại.");
      return response.json() as Promise<T>;
    },
  });
}

export function DataNotice({ error, retry }: { error: Error | null; retry: () => void }) {
  if (!error) return null;
  return <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900">
    {error.message} <button type="button" onClick={retry} className="ml-2 font-semibold underline">Thử lại</button>
  </div>;
}

export const fieldClass = "rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white";

export function CitySelect({ city, onChange }: { city: CityId; onChange: (city: CityId) => void }) {
  return <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Thành phố
    <select className={fieldClass} value={city} onChange={event => {
      if (isCity(event.target.value)) onChange(event.target.value);
    }}>
      {Object.entries(cities).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
    </select>
  </label>;
}

export function Pagination({ offset, hasMore, onChange }: { offset: number; hasMore: boolean; onChange: (offset: number) => void }) {
  return <nav aria-label="Phân trang" className="flex items-center gap-3 text-sm">
    <button type="button" className={`${fieldClass} disabled:opacity-40`} disabled={offset === 0} onClick={() => onChange(offset - pageSize)}>Trang trước</button>
    <span>Trang {Math.floor(offset / pageSize) + 1}</span>
    <button type="button" className={`${fieldClass} disabled:opacity-40`} disabled={!hasMore} onClick={() => onChange(offset + pageSize)}>Trang sau</button>
  </nav>;
}
