import { convertFilter, type ExpressionSpecification, type FilterSpecification, type StyleSpecification } from "@maplibre/maplibre-gl-style-spec";
import type { FeatureCollection, MultiPolygon, Point } from "geojson";


const islands: FeatureCollection<Point, { label: string }> = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", geometry: { type: "Point", coordinates: [112.1, 16.5] }, properties: { label: "Quần đảo Hoàng Sa (Việt Nam)" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [114.3, 9.9] }, properties: { label: "Quần đảo Trường Sa (Việt Nam)" } },
  ],
};

// Label suppression only. These offshore windows do not represent boundaries.
const islandLabelWindows: MultiPolygon = {
  type: "MultiPolygon",
  coordinates: [
    [[[111, 15.45], [113.5, 15.45], [113.5, 17.6], [111, 17.6], [111, 15.45]]],
    [[[111.1, 6.8], [117.05, 6.8], [117.05, 12.3], [111.1, 12.3], [111.1, 6.8]]],
  ],
};
const alternativeNames = [
  "paracel islands", "spratly islands", "paracels", "spratlys", "xisha islands", "nansha islands", "sansha", "sansha city",
  "hoang sa islands", "truong sa islands", "quần đảo hoàng sa", "quần đảo trường sa",
  "西沙群岛", "西沙群島", "南沙群岛", "南沙群島", "三沙市", "三沙",
];

export function applyVietnamLabels(style: StyleSpecification): StyleSpecification {
  const layers = style.layers.flatMap((layer): StyleSpecification["layers"] => {
    // Keep the coast vector-only. Low-zoom relief tiles can obscure the sea.
    if (layer.type === "raster" && layer.source === "ne2_shaded") return [];
    if (layer.type === "line" && layer["source-layer"] === "boundary") {
      // The provider's subnational layer includes unmarked offshore claim lines.
      if (layer.id === "boundary_3" || layer.id.includes("disputed")) return [];
      const filter: FilterSpecification = ["all",
        layer.filter ? convertFilter(layer.filter) : true,
        ["!", ["in", ["to-string", ["get", "maritime"]], ["literal", ["1", "true"]]]],
        ["!", ["within", islandLabelWindows]],
      ];
      return [{ ...layer, filter }];
    }
    if (layer.type !== "symbol" || !layer.layout?.["text-field"]) return [layer];
    const filter: FilterSpecification = ["all",
      layer.filter ? convertFilter(layer.filter) : true,
      ["!", ["within", islandLabelWindows]],
      ...["name", "name_en", "name:latin", "name:nonlatin", "name:vi"].map((key): ExpressionSpecification =>
        ["!", ["in", ["downcase", ["to-string", ["get", key]]], ["literal", alternativeNames]]]),
    ];
    const text = layer.layout["text-field"];
    return [{ ...layer, filter, layout: { ...layer.layout,
      "text-field": typeof text === "string" || Array.isArray(text) ? ["coalesce", ["get", "name:vi"], text] : text,
    } }];
  });
  return {
    ...style,
    sources: { ...style.sources, "greenedu-vietnam-islands": { type: "geojson", data: islands } },
    layers: [...layers, {
      id: "greenedu-vietnam-islands",
      source: "greenedu-vietnam-islands",
      type: "symbol",
      minzoom: 4,
      layout: {
        "text-field": ["get", "label"],
        "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 4, 11, 8, 15],
        "text-max-width": 14,
        "text-allow-overlap": true,
        "text-ignore-placement": true,
      },
      paint: { "text-color": "#174866", "text-halo-color": "#f4fbff", "text-halo-width": 1.5 },
    }],
  };
}
