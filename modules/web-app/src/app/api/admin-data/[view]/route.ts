import { NextRequest, NextResponse } from "next/server";

const gateway = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4500";

export async function GET(request: NextRequest, context: { params: Promise<{ view: string }> }) {
  const { view } = await context.params;
  if (!["overview", "users", "logs"].includes(view)) return NextResponse.json({}, { status: 404 });
  const token = request.cookies.get("token")?.value;
  if (!token) return NextResponse.json({}, { status: 401 });

  try {
    const upstream = await fetch(`${gateway}/api/v1/user-data/admin/${view}${request.nextUrl.search}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    return NextResponse.json(await upstream.json(), {
      status: upstream.status, headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json({}, { status: 503 });
  }
}
