import type { StyleSpecification } from "@maplibre/maplibre-gl-style-spec";
import { applyVietnamLabels } from "@/lib/vietnam-basemap";

export async function GET() {
  try {
    const upstream = await fetch("https://tiles.openfreemap.org/styles/liberty", {
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) throw new Error("Basemap unavailable");
    const style = await upstream.json() as StyleSpecification;
    return Response.json(applyVietnamLabels(style), { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch {
    const fallback = applyVietnamLabels({
      version: 8,
      glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
      sources: {},
      layers: [{ id: "ocean-background", type: "background", paint: { "background-color": "#b0d4e4" } }],
    });
    return Response.json(fallback, { headers: { "Cache-Control": "no-store" } });
  }
}
