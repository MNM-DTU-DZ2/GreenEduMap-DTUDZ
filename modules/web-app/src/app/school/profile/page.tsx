"use client";

import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";

export default function SchoolProfile(){
  const {user,logout,isLoading}=useAuth();
  return <main className="mx-auto max-w-xl space-y-5 p-6">
    <nav className="flex flex-wrap gap-5 font-semibold text-emerald-700">
      <Link href="/school/dashboard">Hoạt động ngoài trời</Link>
      <Link href="/school/courses">Quản lý khóa học</Link>
      <Link href="/map">Bản đồ chính</Link>
    </nav>
    <h1 className="text-2xl font-semibold">Tài khoản nhà trường</h1>
    {user ? <section className="space-y-3 rounded-xl border p-5">
      <h2>{user.ho_va_ten || user.full_name}</h2><p>{user.email}</p>
      {user.so_dien_thoai && <p>{user.so_dien_thoai}</p>}
      <button className="underline" onClick={()=>void logout()}>Đăng xuất</button>
    </section> : <p>{isLoading?"Đang tải…":"Không tải được tài khoản."}</p>}
  </main>;
}
