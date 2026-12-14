"use client";

import { useDeferredValue, useState } from "react";
import { Users, UserCheck, UserCog, UserRoundX } from "lucide-react";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminStatsCard from "@/components/admin/AdminStatsCard";
import AdminDataTable from "@/components/admin/AdminDataTable";
import AdminModal from "@/components/admin/AdminModal";
import { DataNotice, dateLabel, fieldClass, pageSize, Pagination, roleLabels, useAdminData, type Overview } from "@/components/admin/AdminLiveData";

type User = {
  id: string; full_name: string | null; username: string; email: string; phone: string | null; role: string;
  is_active: boolean; created_at: string; last_login: string | null;
};
type UsersPage = { items: User[]; total: number };
const columns = [
  { key: "full_name", label: "Tài khoản", render: (name: string | null, user: User) => <><strong>{name || user.username}</strong><div className="text-xs text-gray-500 dark:text-gray-400">@{user.username}</div></> },
  { key: "email", label: "Email" },
  { key: "role", label: "Vai trò", render: (role: string) => roleLabels[role] ?? role },
  { key: "is_active", label: "Trạng thái", render: (active: boolean) => active ? "Hoạt động" : "Vô hiệu hóa" },
  { key: "created_at", label: "Ngày tạo", render: dateLabel },
  { key: "last_login", label: "Đăng nhập gần nhất", render: dateLabel },
];

export default function AdminUsersPage() {
  const [role, setRole] = useState("");
  const [active, setActive] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<User>();
  const deferredSearch = useDeferredValue(search.trim());
  const params = new URLSearchParams({ offset: String(offset), limit: String(pageSize), q: deferredSearch });
  if (role) params.set("role", role);
  if (active) params.set("active", active);
  const users = useAdminData<UsersPage>("users", params.toString());
  const overview = useAdminData<Overview>("overview");
  const total = Object.values(overview.data?.roles ?? {}).reduce((sum, count) => sum + count, 0);

  return <div className="space-y-6">
    <AdminPageHeader title="Quản lý người dùng" description="Tra cứu tài khoản, vai trò và lần đăng nhập gần nhất."
      actions={[{ label: "Làm mới", disabled: users.isFetching, onClick: () => { void users.refetch(); void overview.refetch(); } }]} />
    <DataNotice error={overview.error} retry={() => void overview.refetch()} />
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <AdminStatsCard title="Tổng tài khoản" value={overview.data ? total : "—"} icon={Users} color="blue" />
      <AdminStatsCard title="Hoạt động" value={overview.data?.active_users ?? "—"} icon={UserCheck} color="green" />
      <AdminStatsCard title="Vô hiệu hóa" value={overview.data ? total - overview.data.active_users : "—"} icon={UserRoundX} color="orange" />
      <AdminStatsCard title="Quản trị viên" value={overview.data ? overview.data.roles.admin ?? 0 : "—"} icon={UserCog} color="purple" />
    </div>
    <div className="flex flex-wrap gap-3">
      <input aria-label="Tìm người dùng" className={fieldClass} value={search} maxLength={100} placeholder="Tên, email hoặc số điện thoại" onChange={event => { setSearch(event.target.value); setOffset(0); }} />
      <select aria-label="Vai trò" className={fieldClass} value={role} onChange={event => { setRole(event.target.value); setOffset(0); }}>
        <option value="">Tất cả vai trò</option>
        {Object.entries(roleLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <select aria-label="Trạng thái tài khoản" className={fieldClass} value={active} onChange={event => { setActive(event.target.value); setOffset(0); }}>
        <option value="">Tất cả trạng thái</option><option value="true">Hoạt động</option><option value="false">Vô hiệu hóa</option>
      </select>
    </div>
    <DataNotice error={users.error} retry={() => void users.refetch()} />
    {users.data && <p className="text-sm" aria-live="polite">{users.data.total} tài khoản phù hợp</p>}
    {(!users.error || users.data) && <AdminDataTable columns={[...columns, { key: "details", label: "Chi tiết",
      render: (_: unknown, user: User) => <button type="button" className="font-medium underline" onClick={() => setSelected(user)}>Xem chi tiết</button>,
    }]} data={users.data?.items ?? []} isLoading={users.isPending} emptyMessage="Không có tài khoản phù hợp" />}
    <Pagination offset={offset} hasMore={offset + pageSize < (users.data?.total ?? 0)} onChange={setOffset} />
    {selected && <AdminModal isOpen onClose={() => setSelected(undefined)} title={selected.full_name || selected.username} description={selected.email} size="md">
      <dl className="space-y-3 text-sm">
        <div><dt className="font-medium">Tên tài khoản</dt><dd>{selected.username}</dd></div>
        <div><dt className="font-medium">Số điện thoại</dt><dd>{selected.phone || "Chưa cập nhật"}</dd></div>
        <div><dt className="font-medium">Vai trò</dt><dd>{roleLabels[selected.role] ?? selected.role}</dd></div>
        <div><dt className="font-medium">Trạng thái</dt><dd>{selected.is_active ? "Hoạt động" : "Vô hiệu hóa"}</dd></div>
        <div><dt className="font-medium">Đăng nhập gần nhất</dt><dd>{dateLabel(selected.last_login)}</dd></div>
      </dl>
    </AdminModal>}
  </div>;
}
