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
import {directionRequest} from "@/lib/directionRequest";
import {useRouter} from "next/navigation";

import dynamic from "next/dynamic";
import {parseReport} from "./query";
import {report, type Report} from "./report";
const ReportMap = dynamic(()=>import("./ReportMap"),{ssr:false,loading:()=> <div className="h-64 animate-pulse bg-gray-100"/>});

interface Message {
  report?: Report;
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp?: Date;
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
        "Thử hỏi “Thời tiết ở Hòa Xuân thế nào?” hoặc “Từ Hòa Xuân đến 120 Hoàng Minh Thảo có ngập không?” để xem bản đồ ngay tại đây. Bạn cũng có thể nhập “Chỉ đường đến Cầu Rồng” hoặc “Từ sân bay Đà Nẵng đến Đại học Duy Tân”.",
    },
  ]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [routing,setRouting]=useState(false);
  const router=useRouter();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async () => {
    if (!inputValue.trim() || isLoading) return;

    const query=parseReport(inputValue);
    const trip=!query && directionRequest(inputValue,routing);
    if(trip){router.push("/map#"+trip);return;}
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
      if(query){
        const result=await report(query);
        setMessages(prev=>[...prev,{id:String(Date.now()+1),role:"assistant",timestamp:new Date(),content:result.content,report:result}]);
        return;
      }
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
          ? query ? error.message : `GreenBot tạm thời không phản hồi: ${error.message}`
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
                  className={`${message.report?"w-full max-w-2xl":"max-w-[80%]"} rounded-xl p-4 ${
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
                  {message.report && <ReportMap data={message.report}/>}
                  {message.route && <Link className="mt-2 block font-semibold underline" href={"/map#"+directionRequest(messages[messages.indexOf(message)-1]?.content||"",true)}>Chỉ đường trên bản đồ chính</Link>}
                  <p className={`mt-2 text-xs ${
                    message.role === "user" ? "text-white/70" : "text-gray-500 dark:text-gray-400"
                  }`}>
                    {message.timestamp?.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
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
            <button className="mb-2 rounded-full border border-emerald-700 px-3 py-1 text-sm font-semibold text-emerald-700 aria-pressed:bg-emerald-800 aria-pressed:text-white" aria-pressed={routing} onClick={()=>setRouting(!routing)}>{routing?"Đang tìm đường · Hủy":"Chỉ đường"}</button>
            <div className="flex gap-3">
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder={routing?"Nhập điểm đến hoặc từ A đến B":"Hỏi GreenBot hoặc nhập Chỉ đường đến Cầu Rồng"}
                className="min-w-0 flex-1 px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-success-500 focus:border-transparent"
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
