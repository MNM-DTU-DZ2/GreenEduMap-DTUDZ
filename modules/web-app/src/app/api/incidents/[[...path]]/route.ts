import { NextRequest, NextResponse } from "next/server";

const gateway = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4500";
type Context = { params: Promise<{ path?: string[] }> };

async function rainContext(report: { category: string; latitude: number; longitude: number; created_at: string }) {
  if (report.category !== "rain" && report.category !== "flood") return NextResponse.json({ detail: "Báo cáo không thuộc nhóm mưa/ngập." }, { status: 400 });
  const submitted = Date.parse(report.created_at);
  const day = 24 * 3600_000;
  const calendar = (time: number) => new Date(time + 7 * 3600_000).toISOString().slice(0, 10);
  const params = new URLSearchParams({
    latitude: String(report.latitude), longitude: String(report.longitude), hourly: "precipitation",
    timezone: "Asia/Ho_Chi_Minh", timeformat: "unixtime", cell_selection: "land",
    start_date: calendar(submitted - day), end_date: calendar(Math.min(submitted + day, Date.now())),
  });
  const historical = Date.now() - submitted > 5 * day;
  const provider = historical ? "historical-forecast-api.open-meteo.com" : "api.open-meteo.com";
  const result = await fetch(`https://${provider}/v1/forecast?${params}`, { next: { revalidate: 900 }, signal: AbortSignal.timeout(9000) });
  if (!result.ok) return NextResponse.json({ detail: "Nguồn mô hình chưa có số liệu cho thời điểm này." }, { status: 503 });
  const { hourly } = await result.json() as { hourly?: { time: number[]; precipitation: (number | null)[] } };
  const points = hourly?.time.flatMap((time, index) => {
    const value = hourly.precipitation[index];
    return typeof value === "number" && Math.abs(time * 1000 - submitted) < 6 * 3600_000 ? [{ time, value }] : [];
  }) ?? [];
  return NextResponse.json({ points, submitted: Math.floor(submitted / 1000) });
}

async function forward(request: NextRequest, context: Context) {
  const path = (await context.params).path ?? [];
  const hasId = /^[0-9a-f-]{36}$/i.test(path[1] ?? "");
  const photo = path.length === 3 && hasId && path[2] === "photo";
  const rain = path.length === 3 && hasId && path[2] === "rain";
  const isPublic = request.method === "GET" && path[0] === "public" && (path.length === 1 || photo);
  const isModeration = path[0] === "moderation" && (
    (request.method === "GET" && (path.length === 1 || photo || rain)) ||
    (request.method === "PATCH" && path.length === 2 && hasId)
  );
  if (!isPublic && !isModeration) return NextResponse.json({ detail: "Không tìm thấy." }, { status: 404 });
  const token = request.cookies.get("token")?.value;
  if (isModeration && !token) return NextResponse.json({ detail: "Vui lòng đăng nhập." }, { status: 401 });
  try {
    const target = rain ? path.slice(0, 2) : path;
    const upstream = await fetch(`${gateway}/api/v1/user-data/incidents/${target.join("/")}${request.nextUrl.search}`, {
      method: request.method,
      headers: isModeration ? { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } : {},
      body: request.method === "PATCH" ? await request.text() : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
    if (rain && upstream.ok) return await rainContext(await upstream.json());
    if (upstream.ok && upstream.headers.get("content-type") === "image/jpeg") {
      return new NextResponse(upstream.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
    }
    return NextResponse.json(await upstream.json(), { status: upstream.status, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ detail: "Dịch vụ báo cáo tạm gián đoạn." }, { status: 503 });
  }
}

export const GET = forward;
export const PATCH = forward;
