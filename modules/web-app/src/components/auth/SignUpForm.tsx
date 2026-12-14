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

import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import { ChevronLeftIcon, EyeCloseIcon, EyeIcon } from "@/icons";
import Link from "next/link";
import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { getDashboardUrl } from "@/lib/redirect";
import { useAuthStore } from "@/store/authStore";
import { useToast } from "@/context/ToastContext";

interface RegisterFormData {
  email: string;
  mat_khau: string;
  ho_va_ten: string;
  so_dien_thoai: string;
}

export default function SignUpForm() {
  const router = useRouter();
  const { login } = useAuthStore();
  const { success, error: showError } = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [isChecked, setIsChecked] = useState(false);
  const [formData, setFormData] = useState<RegisterFormData>({
    email: "",
    mat_khau: "",
    ho_va_ten: "",
    so_dien_thoai: "",
  });
  const [loading, setLoading] = useState(false);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (loading) return;
    if (formData.ho_va_ten.trim().length < 2) return showError("Vui lòng nhập họ và tên.");
    const phone = formData.so_dien_thoai.replace(/[\s.-]/g, "");
    if (!/^(?:0|\+84)\d{9,10}$/.test(phone)) return showError("Kiểm tra lại số điện thoại Việt Nam.");
    if (formData.mat_khau.length < 8 || new TextEncoder().encode(formData.mat_khau).length > 72) {
      return showError("Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte.");
    }
    if (confirmation !== formData.mat_khau) return showError("Mật khẩu xác nhận chưa khớp.");
    
    if (!isChecked) {
      showError("Vui lòng chấp nhận Điều khoản và Điều kiện");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register",
          ...formData,
          ho_va_ten: formData.ho_va_ten.trim(),
          so_dien_thoai: phone,
          email: formData.email.trim(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Đăng ký thất bại");
      }

      login(data.user, data.token);
      success("🎉 Đăng ký thành công!");
      
      router.replace(getDashboardUrl(data.user.vai_tro));
    } catch (err: any) {
      showError(err.message || "Có lỗi xảy ra, vui lòng thử lại!");
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="flex flex-col flex-1 lg:w-1/2 w-full overflow-y-auto no-scrollbar">
      <div className="w-full max-w-md sm:pt-10 mx-auto mb-5">
        <Link
          href="/"
          className="inline-flex items-center text-sm text-gray-500 transition-colors hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
        >
          <ChevronLeftIcon />
          Về trang chủ
        </Link>
      </div>
      <div className="flex flex-col justify-center flex-1 w-full max-w-md mx-auto">
        <div>
          <div className="mb-5 sm:mb-8">
            <h1 className="mb-2 font-semibold text-gray-800 text-title-sm dark:text-white/90 sm:text-title-md">
              Đăng ký tài khoản người dân
            </h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Dùng cùng tài khoản để đăng nhập trên web và ứng dụng.
            </p>
          </div>
          <div>
            <form onSubmit={handleSubmit}>
              <div className="space-y-5">
                <div>
                  <Label>
                    Họ và tên<span className="text-error-500">*</span>
                  </Label>
                  <Input
                    type="text"
                    name="ho_va_ten"
                    value={formData.ho_va_ten}
                    onChange={handleInputChange}
                    placeholder="Nhập họ và tên"
                    required
                  />
                </div>

                <div>
                  <Label>
                    Số điện thoại<span className="text-error-500">*</span>
                  </Label>
                  <Input
                    type="tel"
                    name="so_dien_thoai"
                    value={formData.so_dien_thoai}
                    onChange={handleInputChange}
                    placeholder="Nhập số điện thoại"
                    required
                  />
                </div>


                <div>
                  <Label>
                    Email<span className="text-error-500">*</span>{" "}
                  </Label>
                  <Input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleInputChange}
                    placeholder="Nhập địa chỉ email"
                    required
                  />
                </div>

                <div>
                  <Label>
                    Mật khẩu<span className="text-error-500">*</span>{" "}
                  </Label>
                  <div className="relative">
                    <Input
                      name="mat_khau"
                      value={formData.mat_khau}
                      onChange={handleInputChange}
                      placeholder="Mật khẩu từ 8 ký tự"
                      type={showPassword ? "text" : "password"}
                      required
                    />
                    <span
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute z-30 -translate-y-1/2 cursor-pointer right-4 top-1/2"
                    >
                      {showPassword ? (
                        <EyeIcon className="fill-gray-500 dark:fill-gray-400" />
                      ) : (
                        <EyeCloseIcon className="fill-gray-500 dark:fill-gray-400" />
                      )}
                    </span>
                  </div>
                </div>
                <label className="block text-sm">Xác nhận mật khẩu
                  <input type={showPassword ? "text" : "password"} autoComplete="new-password" className="mt-1 w-full rounded-lg border p-3" value={confirmation} onChange={event=>setConfirmation(event.target.value)} required />
                </label>
                <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={isChecked} onChange={event => setIsChecked(event.target.checked)} required /> Tôi đồng ý với Điều khoản sử dụng và Chính sách riêng tư.</label>
                {/* <!-- Button --> */}
                <div>
                  <button 
                    type="submit"
                    disabled={loading}
                    className="flex items-center justify-center w-full px-4 py-3 text-sm font-medium text-white transition rounded-lg bg-brand-500 shadow-theme-xs hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? "Đang xử lý..." : "Đăng ký"}
                  </button>
                </div>
              </div>
            </form>

            <div className="mt-5">
              <p className="text-sm font-normal text-center text-gray-700 dark:text-gray-400 sm:text-start">
                Đã có tài khoản?{" "}
                <Link
                  href="/login"
                  className="text-brand-500 hover:text-brand-600 dark:text-brand-400"
                >
                  Đăng nhập
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
