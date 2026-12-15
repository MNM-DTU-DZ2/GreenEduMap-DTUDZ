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

import { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { vietnamBasemapUrl } from "@/lib/map-config";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  route?: RouteData | null;
}

interface RouteData {
  found?: boolean;
  origin?: { lat: number; lon: number; address?: string };
  destination?: { lat: number; lon: number };
  destination_coordinates?: { lat: number; lon: number };
  summary?: { lengthInMeters?: number; travelTimeInSeconds?: number };
  instructions?: string[];
  geometry?: GeoJSON.LineString;
  maps_url?: string;
}

function InlineRouteMap({ route }: { route: RouteData }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const destination = route.destination || route.destination_coordinates;
  const length = route.summary?.lengthInMeters;
  const duration = route.summary?.travelTimeInSeconds;

  useEffect(() => {
    if (!containerRef.current) return;

    const destination = route.destination || route.destination_coordinates;
    if (!destination?.lat || !destination?.lon) return;

    const geometryCoordinates =
      route.geometry?.coordinates
      && Array.isArray(route.geometry.coordinates)
      && route.geometry.coordinates.length >= 2
        ? route.geometry.coordinates
        : null;
    const geometryOrigin = geometryCoordinates?.[0];
    const origin = route.origin
      ? route.origin
      : geometryOrigin
        ? { lat: Number(geometryOrigin[1]), lon: Number(geometryOrigin[0]) }
        : undefined;
    const center: [number, number] = origin
      ? [(origin.lon + destination.lon) / 2, (origin.lat + destination.lat) / 2]
      : [destination.lon, destination.lat];

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: vietnamBasemapUrl,
      center,
      zoom: origin ? 12.5 : 14,
    });

    map.on("load", () => {
      map.resize();
      const routeCoordinates = geometryCoordinates
        || (origin?.lat && origin?.lon
          ? [[origin.lon, origin.lat], [destination.lon, destination.lat]]
          : null);

      if (routeCoordinates) {
        map.addSource("chat-route", {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: {
              type: "LineString",
              coordinates: routeCoordinates,
            },
          },
        });
        map.addLayer({
          id: "chat-route-casing",
          type: "line",
          source: "chat-route",
          paint: {
            "line-color": "#ffffff",
            "line-width": 9,
            "line-opacity": 0.9,
          },
        });
        map.addLayer({
          id: "chat-route",
          type: "line",
          source: "chat-route",
          paint: {
            "line-color": "#2563eb",
            "line-width": 5,
          },
        });
      }

      if (origin?.lat && origin?.lon) {
        new maplibregl.Marker({ color: "#2563eb" })
          .setLngLat([origin.lon, origin.lat])
          .setPopup(new maplibregl.Popup({ offset: 16 }).setText("Điểm xuất phát"))
          .addTo(map);
      }

      new maplibregl.Marker({ color: "#dc2626" })
        .setLngLat([destination.lon, destination.lat])
        .setPopup(new maplibregl.Popup({ offset: 16 }).setText("Điểm đến"))
        .addTo(map);

      const bounds = new maplibregl.LngLatBounds();
      if (routeCoordinates) {
        routeCoordinates.forEach(([lon, lat]) => bounds.extend([lon, lat]));
      } else {
        if (origin?.lat && origin?.lon) bounds.extend([origin.lon, origin.lat]);
        bounds.extend([destination.lon, destination.lat]);
      }
      map.fitBounds(bounds, { padding: 48, maxZoom: 15 });
    });

    return () => map.remove();
  }, [route]);

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-3 py-2 text-xs dark:border-gray-700">
        <span className="font-semibold text-gray-800 dark:text-gray-100">Tuyến đường nội bộ</span>
        <span className="text-gray-600 dark:text-gray-300">
          {length != null ? `${(length / 1000).toFixed(1)} km` : "Đang hiển thị bản đồ"}
          {duration != null ? ` • ${Math.max(1, Math.round(duration / 60))} phút` : ""}
        </span>
      </div>
      <div
        ref={containerRef}
        className="h-[420px] w-full"
        aria-label="Bản đồ tuyến đường trong ứng dụng"
      />
    </div>
  );
}

function stripExternalDirectionsLink(content: string) {
  return content
    .replace(/(?:\n|^)(?:Mở bản đồ chỉ đường|Open directions):\s*https?:\/\/\S+/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "1",
      role: "assistant",
      content: "Xin chào! Tôi là GreenBot, trợ lý AI của bạn về môi trường và phát triển bền vững. Tôi có thể giúp bạn với các câu hỏi về hành động xanh, dữ liệu môi trường và ý tưởng phát triển bền vững.\n\n" +
        "Hello! I am GreenBot, your AI assistant for environmental information and sustainable development. I can help you with questions about green actions, environmental data and sustainable ideas.",
      timestamp: new Date(),
    },
  ]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [openMapForMessage, setOpenMapForMessage] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async () => {
    if (!inputValue.trim() || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: "user",
      content: inputValue,
      timestamp: new Date(),
    };

    setMessages(prev => [...prev, userMessage]);
    setInputValue("");
    setIsLoading(true);

    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4500";
      const response = await fetch(`${apiUrl}/api/v1/ai/chat`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({message: inputValue}),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Không thể kết nối GreenBot.");
      }

      const aiResponseId = (Date.now() + 1).toString();
      const aiResponse: Message = {
        id: aiResponseId,
        role: "assistant",
        content: data.reply,
        timestamp: new Date(),
        route: data.route || null,
      };
      setMessages(prev => [...prev, aiResponse]);
    } catch (error) {
      setMessages(prev => [...prev, {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: error instanceof Error
          ? `GreenBot tạm thời không phản hồi: ${error.message}`
          : "GreenBot tạm thời không phản hồi.",
        timestamp: new Date(),
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="flex flex-col h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <header className="bg-white dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800">
        <div className="px-4 py-4 mx-auto max-w-7xl sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link href="/" className="flex items-center gap-2">
                <img src="/images/logo/logo.svg" alt="GreenEduMap" className="h-8 w-auto" />
                <span className="text-lg font-bold bg-gradient-to-r from-success-600 to-success-500 bg-clip-text text-transparent">
                  GreenEduMap
                </span>
              </Link>
              <span className="text-gray-400">|</span>
              <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
                🤖 Chat với GreenBot
              </h1>
            </div>
            <nav className="hidden md:flex items-center gap-6">
              <Link href="/map" className="text-sm text-gray-600 hover:text-success-600 dark:text-gray-400 dark:hover:text-success-400">
                Bản đồ
              </Link>
              <Link href="/actions" className="text-sm text-gray-600 hover:text-success-600 dark:text-gray-400 dark:hover:text-success-400">
                Hành động xanh
              </Link>
              <Link href="/recommendations" className="text-sm text-gray-600 hover:text-success-600 dark:text-gray-400 dark:hover:text-success-400">
                Đề xuất
              </Link>
            </nav>
          </div>
        </div>
      </header>

      {/* Chat Container */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6 mx-auto max-w-4xl w-full">
          <div className="space-y-4">
            {messages.map((message) => (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[80%] rounded-xl p-4 ${
                    message.role === "user"
                      ? "bg-gradient-to-r from-success-500 to-success-600 text-white"
                      : "bg-white dark:bg-gray-800 text-gray-900 dark:text-white border border-gray-200 dark:border-gray-700"
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">
                    {message.role === "assistant"
                      ? stripExternalDirectionsLink(message.content)
                      : message.content}
                  </p>
                  {message.role === "assistant"
                    && (message.route?.destination || message.route?.destination_coordinates) && (
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMapForMessage(current =>
                          current === message.id ? null : message.id
                        )
                      }
                      className="mt-3 rounded-lg bg-success-600 px-4 py-2 text-sm font-semibold text-white hover:bg-success-700"
                    >
                      {openMapForMessage === message.id
                        ? "Đóng bản đồ chỉ đường"
                        : "Mở bản đồ chỉ đường"}
                    </button>
                  )}
                  {message.role === "assistant"
                    && (message.route?.destination || message.route?.destination_coordinates)
                    && openMapForMessage === message.id && (
                      <InlineRouteMap route={message.route} />
                    )}
                  <p className={`mt-2 text-xs ${
                    message.role === "user" ? "text-white/70" : "text-gray-500 dark:text-gray-400"
                  }`}>
                    {message.timestamp.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
              </motion.div>
            ))}
            {isLoading && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex justify-start"
              >
                <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl p-4">
                  <div className="flex gap-2">
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </div>
              </motion.div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input */}
        <div className="border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950">
          <div className="px-4 py-4 mx-auto max-w-4xl">
            <div className="flex gap-3">
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="Nhập câu hỏi của bạn về môi trường..."
                className="flex-1 px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-success-500 focus:border-transparent"
                disabled={isLoading}
              />
              <motion.button
                onClick={handleSend}
                disabled={!inputValue.trim() || isLoading}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="px-6 py-3 font-semibold text-white transition-all rounded-xl bg-gradient-to-r from-success-500 to-success-600 hover:shadow-lg hover:shadow-success-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Gửi
              </motion.button>
            </div>
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400 text-center">
              Nhấn Enter để gửi, Shift+Enter để xuống dòng
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

