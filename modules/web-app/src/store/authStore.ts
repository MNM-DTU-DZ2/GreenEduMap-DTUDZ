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

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface User {
  id: string | number;
  ho_va_ten: string;
  email: string;
  vai_tro: string;
  full_name?: string;
  username?: string;
  role: string;
  created_at: string;
  is_active: boolean;
  so_dien_thoai?: string | null;
  hinh_anh?: string | null;
  vi_do?: number | null;
  kinh_do?: number | null;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  setUser: (user: User | null) => void;
  setToken: (token: string | null) => void;
  login: (user: User, token: string) => void;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      setUser: (user) =>
        set({ user, isAuthenticated: user !== null }),
      setToken: (token) => set({ token }),
      login: (user, token) =>
        set({ user, token, isAuthenticated: true }),
      logout: async () => {
        const response = await fetch("/api/auth", { method: "DELETE" });
        if (!response.ok) throw new Error("Không đăng xuất được");
        set({ user: null, token: null, isAuthenticated: false });
      },
    }),
    {
      name: "relieflink-auth",
    },
  ),
);

