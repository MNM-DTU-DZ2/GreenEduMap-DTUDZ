"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import PublicHeader from "@/components/common/PublicHeader";
import SmartCampusPanel from "@/components/map/SmartCampusPanel";
import { floodSource } from "@/lib/smart-campus";
import { vietnamBasemapUrl, vietnamIslandsSource } from "@/lib/map-config";
import { weatherShade } from "@/lib/weather-areas";
import { cities, metrics, placeLayers, wardSource, weatherAreaScales, type CityId, type Metric } from "@/lib/city-map";
import { empty, useCityData } from "@/hooks/useCityData";
import { useMobileEmbed } from "@/hooks/useMobileEmbed";
import { incidentCategories, incidentIcons, incidentSeverities, type IncidentSeverity, type PublicIncident } from "@/lib/incidents";
import { cityLocations, display, nearestCell, readingAt, type MapScope } from "@/lib/city-summary";
import "maplibre-gl/dist/maplibre-gl.css";

type PlaceLayer = keyof typeof placeLayers;
type MapReading = { id: string; name: string; color: string; opacity: number; label: string; reading: string; hasData: boolean };
const date = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
const hour = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });

export default function CityDataMap({ onLegacy, embedded }: {
  onLegacy?: () => void;
  embedded?: { city: CityId; metric: Metric; data: ReturnType<typeof useCityData>; scope?: MapScope; filter?: string; onSelect?: (id: string) => void };
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const popup = useRef<maplibregl.Popup | null>(null);
  const [ready, setReady] = useState(false);
  const mobileEmbed = useMobileEmbed();
  const [showIncidents, setShowIncidents] = useState(true);
  const [incidentCategory, setIncidentCategory] = useState("");
  const initialLocation = useRef(true);
  const [localCity, setCity] = useState<CityId>("danang");
  const [localMetric, setMetric] = useState<Metric>("precipitation");
  const [enabled, setEnabled] = useState<PlaceLayer[]>(["university", "green", "flood"]);
  const [selected, setSelected] = useState("");
  const [localScope, setScope] = useState<MapScope>("ward");
  const [university, setUniversity] = useState("");
  const [seaView, setSeaView] = useState(false);
  const city = embedded?.city ?? localCity;
  const metric = embedded?.metric ?? localMetric;
  const ownData = useCityData(city, !embedded);
  const { places, wards, points, loading, placesFailed, wardsFailed, checks } = embedded?.data ?? ownData;
  const scope = embedded ? embedded.scope ?? "ward" : localScope;
  const filter = embedded?.filter;
  const isEmbedded = Boolean(embedded);
  const locations = useMemo(() => cityLocations(wards, places, scope), [wards, places, scope]);
  const onSelect = useRef(embedded?.onSelect);
  useEffect(() => { onSelect.current = embedded?.onSelect; }, [embedded?.onSelect]);
  const config = metrics[metric];
  const areaMetric = metric === "precipitation" || metric === "temperature_2m" ? metric : undefined;
  const areaScale = areaMetric && weatherAreaScales[areaMetric];
  const displayUnit = areaScale ? areaScale.unit : config.unit;
  const stops = useMemo<[number, string][]>(() => areaScale
    ? areaScale.stops
    : metric === "us_aqi"
      ? [[0, "#63bc87"], [50, "#63bc87"], [51, "#ebd257"], [100, "#ebd257"], [101, "#e87034"], [150, "#e87034"], [151, "#c23849"], [200, "#c23849"], [201, "#87398f"], [300, "#87398f"], [301, "#721b39"]]
      : [[0, "#8bd5bc"], [config.max * 0.5, "#e5a52e"], [config.max, "#bf394f"]], [areaScale, metric, config.max]);
  const checkedAt = checks[config.air ? "air" : "weather"];

  useEffect(() => {
    if (!element.current) return;
    const instance = new maplibregl.Map({
      container: element.current,
      center: cities.danang.center,
      zoom: 11,
      style: vietnamBasemapUrl,
    });
    map.current = instance;
    const activePopup = new maplibregl.Popup({
      className: "greenedu-city-popup", maxWidth: "min(280px, calc(100% - 24px))",
      offset: 12, closeOnMove: false,
    });
    popup.current = activePopup;
    instance.addControl(new maplibregl.NavigationControl(), "top-right");
    instance.on("load", () => {
      instance.addSource("city-places", { type: "geojson", data: empty });
      instance.addSource("city-incidents", { type: "geojson", data: empty });
      instance.addSource("city-model", { type: "geojson", data: empty });
      instance.addSource("city-wards", { type: "geojson", data: empty, attribution: 'Ranh giới © <a href="https://www.tinhthanhpho.com/en/api-docs#open-data">tinhthanhpho.com</a> · CC BY 4.0' });
      const firstLabel = instance.getStyle().layers.find((layer) => layer.type === "symbol");
      instance.addLayer({ id: "city-ward-fill", source: "city-wards", type: "fill",
        paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "opacity"], "fill-antialias": false } }, firstLabel?.id);
      instance.addLayer({ id: "city-ward-border", source: "city-wards", type: "line",
        paint: { "line-color": "#465670", "line-opacity": 0.55, "line-width": 1.25 } }, firstLabel?.id);
      instance.addLayer({ id: "city-model-points", source: "city-model", type: "circle",
        paint: { "circle-radius": ["case", ["get", "hasData"], 7, 4], "circle-stroke-color": "#fff", "circle-stroke-width": 1.5,
          "circle-color": ["get", "color"] } });
      instance.addLayer({
        id: "city-model-values", source: "city-model", type: "symbol",
        layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Regular"], "text-max-width": 15,
          "text-size": 12, "text-offset": [0, 1.35], "text-allow-overlap": false },
        paint: { "text-color": "#172554", "text-halo-color": "#ffffff", "text-halo-width": 1.8 },
      });
      instance.addLayer({ id: "city-places-points", source: "city-places", type: "circle",
        paint: { "circle-radius": ["match", ["get", "kind"], "university", 7, 5],
          "circle-stroke-color": "#fff", "circle-stroke-width": 1.5,
          "circle-color": ["match", ["get", "kind"], "university", "#6443aa", "green", "#167e56", "recycling", "#007e8a", "flood", "#2459ae", "#b85018"] } });
      instance.addLayer({ id: "city-incident-points", source: "city-incidents", type: "circle",
        paint: { "circle-radius": 14, "circle-color": ["get", "color"],
          "circle-stroke-color": ["get", "severityColor"], "circle-stroke-width": 3 } });
      for (const [kind, icon] of Object.entries(incidentIcons)) {
        const canvas = document.createElement("canvas");
        canvas.width = 48;
        canvas.height = 48;
        const context = canvas.getContext("2d");
        if (!context) continue;
        context.translate(4, 4);
        context.scale(40 / 24, 40 / 24);
        context.strokeStyle = "#fff";
        context.lineWidth = 2;
        context.lineCap = "round";
        context.lineJoin = "round";
        context.stroke(new Path2D(icon.path));
        instance.addImage(`incident-${kind}`, context.getImageData(0, 0, 48, 48), { pixelRatio: 2 });
      }
      instance.addLayer({ id: "city-incident-icons", source: "city-incidents", type: "symbol",
        layout: { "icon-image": ["concat", "incident-", ["get", "icon"]], "icon-allow-overlap": true, "icon-ignore-placement": true } });
      instance.on("click", (event) => {
        if (!instance.getLayer("city-ward-fill")) return;
        const [feature] = instance.queryRenderedFeatures(event.point, { layers: ["city-model-points", "city-model-values", "city-ward-fill", "city-places-points", "city-incident-points", "city-incident-icons"] });
        if (!feature) { activePopup.remove(); return; }
        if (feature.layer.id === "city-places-points") return;
        const place = feature.properties;
        if (feature.layer.id.startsWith("city-incident-") && feature.geometry.type === "Point") {
          const heading = document.createElement("strong");
          heading.textContent = place.title;
          const detail = document.createElement("p");
          const severity = incidentSeverities[place.severity as IncidentSeverity];
          detail.textContent = `${incidentCategories[place.category] ?? "Sự cố"} · ${severity?.label ?? "Chưa xếp mức"} · ${date.format(new Date(place.created_at))}`;
          const content = document.createElement("div");
          content.append(heading, detail);
          if (place.has_photo && /^[0-9a-f-]{36}$/i.test(place.id)) {
            const image = document.createElement("img");
            image.src = `/api/incidents/public/${place.id}/photo`;
            image.alt = "Ảnh hiện trường";
            image.className = "mt-2 max-h-40 w-full rounded object-contain";
            content.append(image);
          }
          activePopup.remove().setLngLat(feature.geometry.coordinates as [number, number]).setDOMContent(content).addTo(instance);
          return;
        }
        setUniversity("");
        setSelected(String(place.id));
        onSelect.current?.(String(place.id));
        const anchor = feature.geometry.type === "Point" ? feature.geometry.coordinates as [number, number] : event.lngLat;
        const content = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = place.name;
        const detail = document.createElement("p");
        detail.textContent = place.reading;
        content.append(title, detail);
        activePopup.remove().setLngLat(anchor).setDOMContent(content).addTo(instance);
      });
      instance.on("click", "city-places-points", (event) => {
        if (instance.queryRenderedFeatures(event.point, { layers: ["city-incident-points"] }).length) return;
        const feature = event.features?.[0];
        const place = feature?.properties;
        if (!place || feature.geometry.type !== "Point") return;
        if (place.kind === "university") setUniversity(place.url);
        const content = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = place.name;
        const link = document.createElement("a");
        link.textContent = "Xem nguồn OpenStreetMap";
        if (/^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/.test(place.url)) {
          link.href = place.url;
          link.className = "block underline";
          content.append(title, link);
        } else content.append(title);
        if (place.kind === "flood") {
          const source = document.createElement("a");
          source.href = floodSource.url;
          source.textContent = "Danh mục nguy cơ ngập năm 2025 của UBND Đà Nẵng";
          source.className = "block underline";
          content.append(source);
        }
        activePopup.remove().setLngLat(feature.geometry.coordinates as [number, number]).setDOMContent(content).addTo(instance);
      });
      setReady(true);
    });
    return () => { activePopup.remove(); instance.remove(); map.current = null; popup.current = null; };
  }, []);

  useEffect(() => { setSelected(""); setUniversity(""); }, [city, scope]);
  useEffect(() => { popup.current?.remove(); }, [city, metric, scope, seaView]);

  useEffect(() => {
    if (!ready) return;
    if (initialLocation.current && !isEmbedded) {
      initialLocation.current = false;
      const query = new URLSearchParams(window.location.search);
      const latitude = Number(query.get("lat"));
      const longitude = Number(query.get("lng"));
      if (query.has("lat") && query.has("lng") && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
        map.current?.jumpTo({ center: [longitude, latitude], zoom: 16 });
        return;
      }
    }
    map.current?.flyTo({ center: cities[city].center, zoom: 11 });
  }, [city, ready, isEmbedded]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance || isEmbedded) return;
    const source = instance.getSource("city-incidents") as maplibregl.GeoJSONSource;
    if (!showIncidents) { source.setData(empty); return; }
    let controller: AbortController | undefined;
    function refresh() {
      controller?.abort();
      const signal = (controller = new AbortController()).signal;
      const bounds = instance!.getBounds();
      const query = new URLSearchParams({
        west: String(Math.max(-180, bounds.getWest())), east: String(Math.min(180, bounds.getEast())),
        south: String(Math.max(-90, bounds.getSouth())), north: String(Math.min(90, bounds.getNorth())),
      });
      if (incidentCategory) query.set("category", incidentCategory);
      void fetch(`/api/incidents/public?${query}`, { signal, cache: "no-store" }).then(async response => {
        if (!response.ok) return;
        const { items }: { items: PublicIncident[] } = await response.json();
        if (signal.aborted) return;
        source.setData({ type: "FeatureCollection", features: items.map(item => ({
          type: "Feature", geometry: { type: "Point", coordinates: [item.longitude, item.latitude] },
          properties: { ...item, icon: Object.hasOwn(incidentIcons, item.category) ? item.category : "other",
            color: (incidentIcons[item.category] ?? incidentIcons.other).color,
            severityColor: item.severity ? incidentSeverities[item.severity].color : "#ffffff" },
        })) });
      }).catch(() => {});
    }
    refresh();
    const timer = setInterval(refresh, 30_000);
    instance.on("moveend", refresh);
    return () => { controller?.abort(); clearInterval(timer); instance.off("moveend", refresh); };
  }, [ready, isEmbedded, showIncidents, incidentCategory]);

  useEffect(() => {
    if (!ready) return;
    (map.current?.getSource("city-places") as maplibregl.GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: isEmbedded ? [] : places.features.filter(({ properties }) => enabled.includes(properties.kind) && (scope !== "school" || properties.kind !== "university")),
    });
  }, [places, enabled, ready, isEmbedded, scope]);

  useEffect(() => {
    if (!ready) return;
    const now = Date.now() / 1000;
    const figures: FeatureCollection<Point, MapReading> = { type: "FeatureCollection", features: [] };
    const boundaries: FeatureCollection<Polygon | MultiPolygon, MapReading> = { type: "FeatureCollection", features: [] };
    for (const { id, name, coordinates, geometry } of locations) {
      if (filter && filter !== id) continue;
      const point = nearestCell(points, metric, ...coordinates);
      const reading = point && readingAt(point, metric, now);
      const value = reading ? display(reading.value, displayUnit) : "";
      const properties = {
        id, name, hasData: Boolean(reading),
        color: reading ? weatherShade(reading.value, stops) : "#8492a6",
        opacity: reading && !(metric === "precipitation" && reading.value === 0) ? 0.52 : 0.001,
        label: reading ? `${name}\n${value}` : (scope === "school" || filter ? name : ""),
        reading: reading
          ? `${metric === "precipitation" ? "Lượng mưa" : config.label} · ${value} · ${date.format(reading.time * 1000)} · ${config.air ? "Mô hình CAMS" : "Mô hình Open-Meteo"}`
          : "Chưa có dữ liệu mô hình phù hợp.",
      };
      if (geometry) boundaries.features.push({ type: "Feature", geometry, properties });
      if (!geometry || reading || filter) figures.features.push({ type: "Feature", geometry: { type: "Point", coordinates }, properties });
    }
    (map.current?.getSource("city-model") as maplibregl.GeoJSONSource | undefined)?.setData(figures);
    (map.current?.getSource("city-wards") as maplibregl.GeoJSONSource | undefined)?.setData(boundaries);
  }, [points, metric, config, ready, displayUnit, stops, locations, scope, filter]);

  const universities = places.features.filter(({ properties }) => properties.kind === "university")
    .sort((left, right) => left.properties.name.localeCompare(right.properties.name, "vi"));
  const selectedCampus = universities.find((item) => item.properties.url === university);
  const location = locations.find(({ id }) => id === selected);
  const [lng, lat] = selectedCampus?.geometry.coordinates ?? location?.coordinates ?? cities[city].center;
  const selectedPoint = nearestCell(points, metric, lng, lat);
  const forecast = (selectedPoint?.hourly[metric] ?? []).filter(({ time }) => time >= Date.now() / 1000 - 3600);
  const current = selectedPoint && readingAt(selectedPoint, metric, Date.now() / 1000);

  if (embedded) return <div ref={element} aria-label={`Bản đồ ${cities[city].label}`} className="isolate h-full w-full" />;

  return (
    <main className="min-h-screen bg-white text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <PublicHeader />
      <div className={`grid lg:h-screen lg:grid-cols-[minmax(300px,360px)_1fr] ${mobileEmbed ? "" : "pt-20 sm:pt-24"}`}>
        <aside className="space-y-5 p-5 lg:overflow-y-auto">
          <div>
            <h1 className="text-xl font-bold">Bản đồ môi trường đô thị</h1>
            <label className="mt-3 block text-sm font-medium" htmlFor="city-map-city">Thành phố</label>
            <select id="city-map-city" value={city} onChange={(event) => { setCity(event.target.value as CityId); setSeaView(false); }} className="mt-1 w-full rounded border border-gray-300 bg-transparent p-2 dark:bg-gray-900">
              {Object.entries(cities).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
            </select>
            <button type="button" disabled={!ready} onClick={() => {
              setSeaView(!seaView);
              if (seaView) map.current?.flyTo({ center: cities[city].center, zoom: 11 });
              else map.current?.fitBounds([[105.7, 8.1], [116.8, 18.3]], { padding: 28, maxZoom: 6 });
            }} className="mt-2 block text-sm underline">
              {seaView ? `Về ${cities[city].label}` : "Xem Hoàng Sa và Trường Sa"}
            </button>
            {seaView && <a className="text-xs underline" href={vietnamIslandsSource}>Thông tin về chủ quyền từ Bộ Ngoại giao Việt Nam</a>}
            {city === "danang" && <button type="button" disabled={!ready} className="mt-2 block text-sm underline" onClick={() => {
              setSeaView(false);
              map.current?.fitBounds([[107.21054, 14.951316], [108.739263, 16.215552]], { padding: 30 });
            }}>Xem toàn Đà Nẵng mới</button>}
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor="city-map-metric">Chỉ số môi trường</label>
            <select id="city-map-metric" value={metric} onChange={(event) => setMetric(event.target.value as Metric)} className="w-full rounded border border-gray-300 bg-transparent p-2 dark:bg-gray-900">
              {Object.entries(metrics).map(([key, value]) => <option key={key} value={key}>{value.label} ({value.unit})</option>)}
            </select>
            <label className="block text-sm font-medium" htmlFor="city-map-scope">Hiển thị theo</label>
            <select id="city-map-scope" value={scope} onChange={(event) => setScope(event.target.value as MapScope)} className="w-full rounded border border-gray-300 bg-transparent p-2 dark:bg-gray-900">
              <option value="ward">Phường, xã và đặc khu</option>
              <option value="school">Cơ sở đại học và cao đẳng</option>
            </select>
            {scope === "ward" && <select aria-label="Chọn phường, xã hoặc đặc khu" value={selected} className="w-full rounded border border-gray-300 bg-transparent p-2 dark:bg-gray-900" onChange={(event) => {
              const id = event.target.value;
              const ward = locations.find((item) => item.id === id);
              setSelected(id);
              setUniversity("");
              popup.current?.remove();
              if (ward) { setSeaView(false); map.current?.flyTo({ center: ward.coordinates, zoom: 13 }); }
            }}>
              <option value="">Đến một phường, xã hoặc đặc khu</option>
              {locations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>}
            <p className="text-xs text-gray-600 dark:text-gray-400">Màu thể hiện giá trị mô hình gần địa điểm. Nhiều địa điểm có thể dùng chung một mẫu. Bấm vào vùng hoặc điểm để xem giá trị và giờ dữ liệu.</p>
            {scope === "ward" && <p className="text-xs">
              <a className="underline" href={wardSource}>Ranh giới phường/xã · tinhthanhpho.com (CC BY 4.0)</a>
              {wards.metadata && ` · ${wards.features.length} đơn vị · ${wards.metadata.data_version}`}
              {wardsFailed && " · Chưa tải được ranh giới."}
            </p>}
            {areaScale && <div aria-label={`Thang màu ${areaScale.unit}`}>
              <p className="text-xs font-medium">{areaScale.unit}{areaMetric === "precipitation" && " · 0 không tô màu"}</p>
              <div className="flex gap-1">
                {areaScale.stops.map(([value, color]) => <div key={value} className="flex-1 text-center text-xs">
                  <div className="mb-0.5 h-2 rounded-sm" style={{ backgroundColor: color }} />{areaMetric === "precipitation" && value === 0 ? ">0" : value}
                </div>)}
              </div>
            </div>}
            {metric === "us_aqi" && <div aria-label="Thang màu AQI Hoa Kỳ" className="flex gap-1">
              {stops.filter(([value]) => [0, 51, 101, 151, 201, 301].includes(value)).map(([value, color]) => <div key={value} className="flex-1 text-center text-xs">
                <div className="mb-0.5 h-2 rounded-sm" style={{ backgroundColor: color }} />{value}
              </div>)}
            </div>}
            <p className="text-xs"><a className="underline" href={config.air ? "https://open-meteo.com/en/docs/air-quality-api" : "https://open-meteo.com/en/docs"}>{config.air ? "Open-Meteo · Copernicus CAMS" : "Open-Meteo · Dự báo thời tiết"}</a>{checkedAt && ` · Lần kiểm tra ${date.format(new Date(checkedAt))}`}</p>
            {city === "danang" && <p className="text-xs">93 phường/xã có điểm mẫu. Thời tiết vùng mở rộng làm mới mỗi 2 giờ, khu vực trung tâm khoảng 5 phút.</p>}
            <p className="text-xs">
              <strong>{selectedCampus?.properties.name ?? location?.name ?? `Trung tâm ${cities[city].label}`}</strong>
              {current ? ` · ${display(current.value, displayUnit)} · ${date.format(current.time * 1000)}` : loading ? " · Đang lấy dữ liệu…" : " · Chưa có giá trị gần thời điểm hiện tại."}
            </p>
            {forecast.length ? <div className="h-40" aria-label={`Biểu đồ dự báo ${config.label}`}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={forecast} margin={{ left: 0, right: 10 }}>
                  <XAxis dataKey="time" minTickGap={20} tickFormatter={(time) => hour.format(time * 1000)} fontSize={10} />
                  <YAxis width={36} unit={` ${config.unit}`} fontSize={9} />
                  <Tooltip labelFormatter={(time) => date.format(Number(time) * 1000)} formatter={(value) => [`${value} ${config.unit}`, config.label]} />
                  <Line type="linear" dataKey="value" stroke="#19805b" dot={false} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div> : <p role="status" className="text-sm">{loading ? "Đang lấy dự báo…" : "Chưa có dự báo mới cho chỉ số này."}</p>}
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">Địa điểm trên bản đồ</legend>
            <button type="button" aria-pressed={showIncidents} onClick={() => setShowIncidents(value => !value)} className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm aria-pressed:bg-amber-50 dark:aria-pressed:bg-amber-950">
              <span className="h-3 w-3 rounded-full bg-amber-700" /> Sự cố đã duyệt
            </button>
            {showIncidents && <div className="space-y-2 text-xs">
              <select aria-label="Lọc loại sự cố" value={incidentCategory} onChange={event => setIncidentCategory(event.target.value)} className="w-full rounded border p-2 dark:bg-gray-900">
                <option value="">Tất cả loại sự cố</option>
                {Object.entries(incidentCategories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
              <div className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Màu viền theo mức độ sự cố">
                {Object.entries(incidentSeverities).map(([key, level]) => <span className="inline-flex items-center gap-1" key={key}>
                  <span className="h-3 w-3 rounded-full border-2" style={{borderColor: level.color}} />{level.label}
                </span>)}
              </div>
            </div>}
            {Object.entries(placeLayers).map(([key, layer]) => {
              const kind = key as PlaceLayer;
              return <button key={kind} type="button" aria-pressed={enabled.includes(kind)} className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm aria-pressed:bg-emerald-50 dark:aria-pressed:bg-emerald-950" onClick={() => setEnabled((current) => current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind])}>
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: layer.color }} />
                {layer.label} ({places.features.filter((feature) => feature.properties.kind === kind).length})
              </button>;
            })}
          </fieldset>
          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor="city-map-university">Đến một cơ sở đại học</label>
            <select id="city-map-university" value={university} className="w-full rounded border border-gray-300 bg-transparent p-2 text-sm dark:bg-gray-900" onChange={(event) => {
              const id = event.target.value;
              setUniversity(id);
              setSelected("");
              popup.current?.remove();
              const place = universities.find((item) => item.properties.url === id);
              if (place) {
                setSeaView(false);
                setEnabled((current) => current.includes("university") ? current : [...current, "university"]);
                map.current?.flyTo({ center: place.geometry.coordinates as [number, number], zoom: 15 });
              }
            }}>
              <option value="">Chọn cơ sở</option>
              {universities.map((place) => <option key={place.properties.url} value={place.properties.url}>{place.properties.name}</option>)}
            </select>
            {selectedCampus && selectedPoint && <p className="text-xs">Biểu đồ dùng dữ liệu mô hình gần cơ sở đã chọn.</p>}
            {placesFailed && <p role="status" className="text-sm">Chưa tải được danh mục địa điểm.</p>}
            <p className="text-xs"><a className="underline" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>{places.snapshot && ` · ${date.format(new Date(places.snapshot))}`}</p>
          </div>
          {city === "danang" && <SmartCampusPanel />}
          {!mobileEmbed && <button className="text-sm underline" type="button" onClick={onLegacy}>Mở bản đồ dữ liệu nội bộ</button>}
        </aside>
        <div ref={element} aria-label={`Bản đồ ${cities[city].label}`} className="isolate order-first h-[50vh] min-w-0 lg:order-none lg:h-full" />
      </div>
    </main>
  );
}
