/**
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

import Link from "next/link";
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { usePathname } from "next/navigation";
import { normalizeRole } from "@/lib/redirect";
import { useAuth } from "@/contexts/AuthContext";
import { useMobileEmbed } from "@/hooks/useMobileEmbed";

export default function PublicHeader() {
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();
  const { user, isLoading } = useAuth();
  const mobileEmbed = useMobileEmbed();

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    
    window.addEventListener("scroll", handleScroll);
    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  const role = user && normalizeRole(user.vai_tro || user.role);
  const navItems = [
    { name: "Bản đồ", href: "/map" },
    { name: "Hành động xanh", href: "/actions" },
    { name: "Thống kê", href: "/stats" },
    { name: "🤖 Chat với GreenBot", href: "/chat" },
  ];

  if (mobileEmbed) return null;
  return (
    <motion.nav
      initial={{ y: -100 }}
      animate={{ y: 0 }}
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${
        scrolled || pathname !== "/"
          ? "bg-white/80 dark:bg-gray-950/80 backdrop-blur-xl shadow-theme-lg border-b border-gray-200/50 dark:border-gray-800/50"
          : "bg-transparent"
      }`}
    >
      <div className="px-4 mx-auto max-w-7xl sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 sm:h-20">
          <Link href="/" className="flex items-center gap-2">
            <motion.div 
              whileHover={{ scale: 1.05 }}
            >
              <img src="/images/logo/logo.svg" alt="GreenEduMap Logo" className="h-8 w-auto" />
            </motion.div>
          </Link>
          {pathname!=="/map" && <Link href="/map" className="text-sm font-semibold md:hidden">Bản đồ</Link>}
          <div className="hidden gap-8 md:flex">
            {navItems.map((item, index) => (
              <motion.a
                key={item.name}
                href={item.href}
                className={`text-sm font-medium transition-colors relative group ${
                  pathname === item.href
                    ? "text-success-600 dark:text-success-400"
                    : "text-gray-700 hover:text-success-600 dark:text-gray-300 dark:hover:text-success-400"
                }`}
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.1 }}
              >
                {item.name}
                <span className={`absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-success-500 to-success-600 transition-all ${
                  pathname === item.href ? "w-full" : "w-0 group-hover:w-full"
                }`} />
              </motion.a>
            ))}
          </div>
          <motion.div 
            className="flex items-center gap-3"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.3 }}
          >
            {!isLoading && (user ? (
              <Link href={role==="admin"?"/admin/dashboard":role==="school"?"/school/dashboard":"/profile"} className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200">
                {role==="admin"?"Quản trị":role==="school"?"Nhà trường":"Hồ sơ"}
              </Link>
            ) : <>
            <Link
              href="/login"
              className="px-4 py-2 text-sm font-medium text-gray-700 transition-all rounded-lg hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800/50"
            >
              Đăng nhập
            </Link>
            <Link
              href="/register"
              className="px-4 py-2 text-sm font-medium text-white transition-all rounded-lg bg-gradient-to-r from-success-500 to-success-600 hover:shadow-lg hover:shadow-success-500/50 hover:scale-105"
            >
              Đăng ký
            </Link>
            </>)}
          </motion.div>
        </div>
      </div>
    </motion.nav>
  );
}

