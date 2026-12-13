export const incidentCategories: Record<string, string> = {
  traffic: "Ùn tắc giao thông",
  rain: "Mưa", flood: "Ngập nước", waste: "Rác thải", pollution: "Ô nhiễm", infrastructure: "Hạ tầng", other: "Sự cố khác",
};

export const incidentSeverities = {
  low: { label: "Nhẹ", color: "#65a30d" },
  moderate: { label: "Trung bình", color: "#d97706" },
  high: { label: "Nghiêm trọng", color: "#dc2626" },
  critical: { label: "Rất nghiêm trọng", color: "#831843" },
};
export type IncidentSeverity = keyof typeof incidentSeverities;

export const incidentIcons: Record<string, { color: string; path: string }> = {
  traffic: { color: "#b45309", path: "M3 17V11L6 5H18L21 11V17H3 M4 11H20 M6 14H8 M16 14H18 M5 17V20 M19 17V20" },
  rain: { color: "#1d4ed8", path: "M3 13a9 9 0 0 1 18 0H3 M12 13v6a2 2 0 0 0 4 0 M12 4V2" },
  flood: { color: "#0369a1", path: "M3 9c2 0 2-2 4-2s3 2 5 2 3-2 5-2 2 2 4 2 M3 14c2 0 2-2 4-2s3 2 5 2 3-2 5-2 2 2 4 2 M3 19c2 0 2-2 4-2s3 2 5 2 3-2 5-2 2 2 4 2" },
  waste: { color: "#15803d", path: "M4 6h16 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7" },
  pollution: { color: "#7e22ce", path: "M3 8h12a3 3 0 1 0-3-3 M3 12h16a2 2 0 1 1-2 2 M3 16h8a3 3 0 1 1-3 3" },
  infrastructure: { color: "#b45309", path: "M4 21L8 3h8l4 18H4z M12 6v3 M12 12v3 M12 18v1" },
  other: { color: "#475569", path: "M12 3l10 18H2L12 3z M12 9v5 M12 17v.5" },
};

export type PublicIncident = {
  id: string;
  category: string;
  title: string;
  latitude: number;
  longitude: number;
  created_at: string;
  severity: IncidentSeverity | null;
  has_photo: boolean;
  flood_road?: string | null;
  flood_confirmed_at?: string | null;
  flood_accuracy?: number | null;
};
