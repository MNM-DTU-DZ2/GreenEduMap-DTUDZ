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

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { getDashboardUrl } from "@/lib/redirect";
import { useAuthStore, type User } from "@/store/authStore";

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string, fullName?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const user = useAuthStore(state => state.user);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  const refreshUser = useCallback(async () => {
    const initial = useAuthStore.getState();
    try {
      const response = await fetch("/api/auth", { cache: "no-store" });
      const session = response.ok ? await response.json() : null;
      if (useAuthStore.getState() !== initial) return;
      if (session) initial.setUser(session.user);
      else if (response.status === 401 || response.status === 403) {
        useAuthStore.setState({ user: null, token: null, isAuthenticated: false });
      }
    } catch {
      // Keep the last known session while the service is temporarily unreachable.
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { void refreshUser(); }, [refreshUser]);

  const authenticate = async (credentials: Record<string, string | undefined>) => {
    const response = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(credentials),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Không xác thực được tài khoản.");
    useAuthStore.getState().login(data.user, data.token);
    router.replace(getDashboardUrl(data.user.vai_tro));
  };

  const logout = async () => {
    await useAuthStore.getState().logout();
    router.replace("/login");
  };

  return <AuthContext.Provider value={{
    user, isAuthenticated: Boolean(user), isLoading, refreshUser, logout,
    login: (email, password) => authenticate({ action: "login", email, password }),
    register: (username, email, password, fullName) => authenticate({
      action: "register", username, email, password, ho_va_ten: fullName,
    }),
  }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
