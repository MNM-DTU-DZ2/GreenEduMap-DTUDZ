"use client";

import Link from "next/link";
import { ClipboardList, Clock3, MapPin, Users } from "lucide-react";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminStatsCard from "@/components/admin/AdminStatsCard";
import AdminDataTable from "@/components/admin/AdminDataTable";
import { DataNotice, dateLabel, incidentStatuses, roleLabels, useAdminData, type Overview } from "@/components/admin/AdminLiveData";

const columns = [
  { key: "title", label: "Báo cáo" },
  { key: "status", label: "Trạng thái", render: (status: string) => incidentStatuses[status] ?? status },
  { key: "created_at", label: "Thời gian gửi", render: dateLabel },
];

export default function DashboardPage() {
  const { data, error, isPending, isFetching, refetch } = useAdminData<Overview>("overview");
  const totalUsers = Object.values(data?.roles ?? {}).reduce((sum, count) => sum + count, 0);
  const totalReports = Object.values(data?.incident_statuses ?? {}).reduce((sum, count) => sum + count, 0);

  return <div className="space-y-6">
    <AdminPageHeader title="Tổng quan quản trị" description="Tài khoản và báo cáo sự cố trong GreenEduMap."
      actions={[{ label: "Làm mới", onClick: () => void refetch(), disabled: isFetching }]} />
    <DataNotice error={error} retry={() => void refetch()} />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <AdminStatsCard title="Tổng tài khoản" value={data ? totalUsers : "—"} icon={Users} color="blue" />
      <AdminStatsCard title="Tài khoản hoạt động" value={data?.active_users ?? "—"} icon={Users} color="green" />
      <AdminStatsCard title="Báo cáo sự cố" value={data ? totalReports : "—"} icon={ClipboardList} color="purple" />
      <AdminStatsCard title="Báo cáo chờ duyệt" value={data ? data.incident_statuses.pending ?? 0 : "—"} icon={Clock3} color="orange" />
    </div>
    {data && <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
        <h2 className="mb-4 text-lg font-semibold">Trạng thái báo cáo</h2>
        <ul className="space-y-3">{Object.entries(incidentStatuses).map(([key, label]) => {
          const count = data.incident_statuses[key] ?? 0;
          return <li key={key} className="text-sm">
            <div className="mb-1 flex justify-between gap-3"><span>{label}</span><span>{count}</span></div>
            <div className="h-2 rounded bg-gray-100 dark:bg-gray-800" aria-hidden="true">
              <div className="h-full rounded bg-emerald-600" style={{ width: totalReports ? (count / totalReports * 100) + "%" : 0 }} />
            </div>
          </li>;
        })}</ul>
      </section>
      <section className="rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
        <h2 className="mb-4 text-lg font-semibold">Tài khoản theo vai trò</h2>
        <dl className="space-y-2 text-sm">{Object.entries({ ...roleLabels, ...Object.fromEntries(
          Object.keys(data.roles).filter(role => !roleLabels[role]).map(role => [role, role]),
        ) }).map(([role, label]) => <div key={role} className="flex justify-between gap-3"><dt>{label}</dt><dd>{data.roles[role] ?? 0}</dd></div>)}</dl>
      </section>
    </div>}
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Báo cáo mới nhất</h2>
        <Link className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700 underline dark:text-emerald-400" href="/admin/incidents"><MapPin size={16} /> Duyệt báo cáo</Link>
      </div>
      {(!error || data) && <AdminDataTable columns={columns} data={data?.recent_incidents ?? []} isLoading={isPending} emptyMessage="Chưa có báo cáo sự cố" />}
    </section>
  </div>;
}
