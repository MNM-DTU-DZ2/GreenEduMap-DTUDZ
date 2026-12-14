import type { Feature, FeatureCollection, Geometry, MultiLineString, Polygon, Position } from "geojson";
import type { IncidentSeverity, PublicIncident } from "./incidents";

export const floodWarningHours = 24;
export const floodRoadZoom = 14;
export const floodLevels = {
  low: { radius: 60, color: "#a16207", rank: 1 },
  moderate: { radius: 120, color: "#c2410c", rank: 2 },
  high: { radius: 220, color: "#b91c1c", rank: 3 },
  critical: { radius: 350, color: "#861950", rank: 4 },
} satisfies Record<IncidentSeverity, { radius: number; color: string; rank: number }>;

const metersPerDegree = 111_320;
const roadClasses = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service", "track", "path", "raceway"]);

export function floodLevel(report: Pick<PublicIncident, "severity">) {
  return (report.severity && floodLevels[report.severity]) || floodLevels.low;
}

export function activeFlood(report: PublicIncident, now = Date.now()) {
  const issued = Date.parse(report.flood_confirmed_at ?? report.created_at);
  return report.category === "flood" && issued <= now && now - issued < floodWarningHours * 3600_000;
}

export function floodRadius(report: PublicIncident) {
  const radius = floodLevel(report).radius;
  return report.category === "flood" && typeof report.flood_accuracy === "number" &&
    report.flood_accuracy > 0 && report.flood_accuracy <= radius && Math.abs(report.latitude) < 85 ? radius : 0;
}

function localScale(latitude: number) {
  return metersPerDegree * Math.cos(latitude * Math.PI / 180);
}

function clipRoadSegment(start: Position, end: Position, report: PublicIncident, radius: number): Position[] | undefined {
  // Work in local meters. Clip the real road geometry to the same circle used by the overlay.
  const xScale = localScale(report.latitude);
  const x = (start[0] - report.longitude) * xScale;
  const y = (start[1] - report.latitude) * metersPerDegree;
  const dx = (end[0] - start[0]) * xScale;
  const dy = (end[1] - start[1]) * metersPerDegree;
  if (Math.min(x, x + dx) > radius || Math.max(x, x + dx) < -radius ||
      Math.min(y, y + dy) > radius || Math.max(y, y + dy) < -radius) return;
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return;
  const projection = (x * dx + y * dy) / lengthSquared;
  const distanceSquared = (x - projection * dx) ** 2 + (y - projection * dy) ** 2;
  if (distanceSquared >= radius ** 2) return;
  const span = Math.sqrt((radius ** 2 - distanceSquared) / lengthSquared);
  const from = Math.max(0, -projection - span);
  const to = Math.min(1, -projection + span);
  if (from >= to) return;
  return [from, to].map(t => [start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t]);
}

export type FloodZone = {
  report: PublicIncident;
  properties: { id: string; title: string; radius: number; historical: boolean; color: string; rank: number; confirmed_at: string };
};

export function floodZones(reports: PublicIncident[], historyId?: string, now = Date.now()): FloodZone[] {
  return reports.flatMap(report => {
    const radius = floodRadius(report);
    const historical = !activeFlood(report, now);
    if (!radius || (historical && report.id !== historyId)) return [];
    const { rank, color } = floodLevel(report);
    return [{ report, properties: { id: report.id, title: report.title, radius, historical,
      color: historical ? "#64748b" : color, rank: historical ? 0 : rank,
      confirmed_at: report.flood_confirmed_at ?? report.created_at } }];
  }).sort((a, b) => a.properties.rank - b.properties.rank);
}

export function floodAreas(zones: FloodZone[]): FeatureCollection<Polygon, FloodZone["properties"]> {
  return { type: "FeatureCollection", features: zones.map(({ report, properties }) => {
    const ring = Array.from({ length: 64 }, (_, i) => {
      const angle = i * Math.PI / 32;
      return [report.longitude + Math.cos(angle) * properties.radius / localScale(report.latitude),
        report.latitude + Math.sin(angle) * properties.radius / metersPerDegree];
    });
    ring.push(ring[0]);
    return { type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties };
  }) };
}

export function floodRoads(zones: FloodZone[], features: Feature<Geometry>[]): FeatureCollection<MultiLineString, FloodZone["properties"]> {
  const lines = features.flatMap(({ geometry, properties }) => {
    if (!properties || !roadClasses.has(properties.class)) return [];
    if (geometry.type === "LineString") return [geometry.coordinates];
    return geometry.type === "MultiLineString" ? geometry.coordinates : [];
  });
  return { type: "FeatureCollection", features: zones.flatMap(({ report, properties }) => {
    const coordinates: Position[][] = [];
    const seen = new Set<string>();
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const segment = clipRoadSegment(line[i - 1], line[i], report, properties.radius);
        if (!segment) continue;
        const key = segment.map(point => point.map(value => value.toFixed(7)).join(",")).sort().join(":");
        if (seen.has(key)) continue;
        seen.add(key);
        coordinates.push(segment);
      }
    }
    return coordinates.length ? [{ type: "Feature", geometry: { type: "MultiLineString", coordinates }, properties }] : [];
  }) };
}
