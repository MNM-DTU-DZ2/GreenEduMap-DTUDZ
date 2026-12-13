"use client";

import { useState } from "react";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminDataTable from "@/components/admin/AdminDataTable";
import { DataNotice, dateLabel, fieldClass, pageSize, Pagination, useAdminData } from "@/components/admin/AdminLiveData";

const actions: Record<string, string> = {
  register: "Tạo tài khoản", login: "Đăng nhập thành công", report: "Gửi báo cáo sự cố",
  approved: "Duyệt báo cáo", rejected: "Từ chối báo cáo", archived: "Gỡ báo cáo",
  flood_reconfirmed: "Xác nhận lại tình trạng ngập",
};
type LogPage = {
  items: { id: string; action: string; actor: string | null; title: string | null; target_id: string | null; created_at: string }[];
  has_more: boolean;
};
const columns = [
  { key: "created_at", label: "Thời gian (giờ Việt Nam)", render: dateLabel },
  { key: "action", label: "Sự kiện", render: (value: string) => actions[value] ?? value },
  { key: "actor", label: "Tài khoản thực hiện", render: (value: string | null) => value ?? "—" },
  { key: "title", label: "Báo cáo", render: (value: string | null, row: LogPage["items"][number]) => value ?? row.target_id ?? "—" },
];

export default function AdminLogsPage() {
  const [action, setAction] = useState("");
  const [offset, setOffset] = useState(0);
  const params = new URLSearchParams({ offset: String(offset), limit: String(pageSize) });
  if (action) params.set("action", action);
  const { data, error, isPending, isFetching, refetch } = useAdminData<LogPage>("logs", params.toString());
  return <div className="space-y-5">
    <AdminPageHeader title="Nhật ký hệ thống" description="Theo dõi tạo tài khoản, đăng nhập thành công và các thao tác với báo cáo sự cố."
      actions={[{ label: "Làm mới", disabled: isFetching, onClick: () => void refetch() }]} />
    <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Loại sự kiện
      <select className={fieldClass} value={action} onChange={event => { setAction(event.target.value); setOffset(0); }}>
        <option value="">Tất cả sự kiện</option>
        {Object.entries(actions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <DataNotice error={error} retry={() => void refetch()} />
    {(!error || data) && <AdminDataTable columns={columns} data={data?.items ?? []} isLoading={isPending} emptyMessage="Chưa ghi nhận sự kiện phù hợp" />}
    <Pagination offset={offset} hasMore={data?.has_more ?? false} onChange={setOffset} />
  </div>;
}
