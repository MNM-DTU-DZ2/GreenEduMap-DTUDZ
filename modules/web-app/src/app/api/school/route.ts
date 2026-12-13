import { NextRequest, NextResponse } from "next/server";

const gateway = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4500";

async function forward(request: NextRequest) {
  const token = request.cookies.get("token")?.value;
  if (!token) return NextResponse.json({}, {status: 401});
  try {
    const response = await fetch(gateway + "/api/v1/user-data/school", {
      method: request.method, cache: "no-store", signal: AbortSignal.timeout(12000),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: request.method === "POST" ? await request.text() : undefined,
    });
    return NextResponse.json(await response.json(), {status: response.status, headers: {"Cache-Control": "private, no-store"}});
  } catch { return NextResponse.json({}, {status: 503}); }
}
export const GET = forward;
export const POST = forward;
