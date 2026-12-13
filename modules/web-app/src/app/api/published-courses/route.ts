const gateway = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4500";

export async function GET() {
  try {
    const result = await fetch(gateway + "/api/v1/user-data/published-courses", {cache: "no-store", signal: AbortSignal.timeout(10000)});
    return Response.json(await result.json(), {status: result.status, headers: {"Cache-Control": "no-store"}});
  } catch { return Response.json({}, {status: 503}); }
}
