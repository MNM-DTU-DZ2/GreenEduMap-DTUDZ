"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartNoAxesCombined, SlidersHorizontal, X } from "lucide-react";
import type { FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import PublicHeader from "@/components/common/PublicHeader";
import SmartCampusPanel from "@/components/map/SmartCampusPanel";
import GpsButton, {type Fix} from "./GpsButton";
import Directions from "./Directions";
import TrafficLayer from "./TrafficLayer";
import { floodSource } from "@/lib/smart-campus";
import { vietnamBasemapUrl, vietnamIslandsSource } from "@/lib/map-config";
import { weatherShade } from "@/lib/weather-areas";
import { cities, isCity, metrics, placeLayers, temperatureDomain, temperatureTicks, wardSource, weatherAreaScales, type CityId, type Metric } from "@/lib/city-map";
import { empty, useCityData } from "@/hooks/useCityData";
import { useMobileEmbed } from "@/hooks/useMobileEmbed";
import { incidentCategories, incidentIcons, incidentSeverities, type IncidentSeverity, type PublicIncident } from "@/lib/incidents";
import { cityLocations, display, nearestCell, readingAt, type MapScope } from "@/lib/city-summary";
import { activeFlood, floodAreas, floodLevel, floodLevels, floodRadius, floodRoads, floodRoadZoom, floodWarningHours, floodZones } from "@/lib/flood-roads";
import "maplibre-gl/dist/maplibre-gl.css";

type PlaceLayer = keyof typeof placeLayers;
type MapReading = { id: string; name: string; color: string; opacity: number; label: string; reading: string; hasData: boolean };
const date = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
const hour = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const searchText = (value: string) => value.toLocaleLowerCase("vi").normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/g, "d").trim();
const floodLineLayers = ["city-flood-roads", "city-flood-roads-history"];

export default function CityDataMap({ onLegacy, embedded }: {
  onLegacy?: () => void;
  embedded?: { city: CityId; metric: Metric; data: ReturnType<typeof useCityData>; scope?: MapScope; filter?: string; onSelect?: (id: string) => void; onMapReady?: (map: maplibregl.Map) => void; traffic?: boolean; hideModel?: boolean };
}) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const popup = useRef<maplibregl.Popup | null>(null);
  const [ready, setReady] = useState(false);
  const mobileEmbed = useMobileEmbed();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [trafficBadge,setTrafficBadge]=useState("Đang kiểm tra");
  const [traffic, setTraffic] = useState(false);
  const [placeSearch, setPlaceSearch] = useState("");
  const filtersButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [reports, setReports] = useState<PublicIncident[]>([]);
  const [historyFloodId, setHistoryFloodId] = useState<string>();
  const [incidentError, setIncidentError] = useState(false);
  const [showIncidents, setShowIncidents] = useState(true);
  const [incidentCategory, setIncidentCategory] = useState("");
  const [gps,setGps]=useState<Fix|null>(null);
  const lastMapCity = useRef<CityId | null>(null);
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
  const onMapReady = embedded?.onMapReady;
  const hideModel = embedded?.hideModel;
  useEffect(() => {
    if (ready && map.current && onMapReady) onMapReady(map.current);
  }, [ready, onMapReady]);
  const locations = useMemo(() => cityLocations(wards, places, scope), [wards, places, scope]);
  const onSelect = useRef(embedded?.onSelect);
  useEffect(() => { onSelect.current = embedded?.onSelect; }, [embedded?.onSelect]);
  const config = metrics[metric];
  const mapMetricLabel = metric === "precipitation" ? "Lượng mưa" : config.label;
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
    const inApp = new URLSearchParams(window.location.search).get("embed") === "mobile";
    const instance = new maplibregl.Map({
      container: element.current,
      center: cities.danang.center,
      zoom: 11,
      style: vietnamBasemapUrl,
      ...(inApp ? { attributionControl: { compact: true } } : {}),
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
      instance.addSource("city-flood-areas", { type: "geojson", data: empty });
      instance.addSource("city-flood-roads", { type: "geojson", data: empty });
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
      instance.addLayer({ id: "city-flood-zone-fill", source: "city-flood-areas", type: "fill",
        layout: { "fill-sort-key": ["get", "rank"] },
        paint: { "fill-color": ["get", "color"], "fill-opacity": ["case", ["get", "historical"], 0.1, 0.19] } });
      instance.addLayer({ id: "city-flood-zone-outline", source: "city-flood-areas", type: "line",
        paint: { "line-color": ["get", "color"], "line-width": 2.5, "line-dasharray": [2, 1] } });
      instance.addLayer({ id: "city-flood-roads-history", source: "city-flood-roads", type: "line", minzoom: floodRoadZoom,
        filter: ["==", ["get", "historical"], true], paint: { "line-color": "#64748b", "line-width": 4, "line-dasharray": [1.5, 1] } });
      instance.addLayer({ id: "city-flood-road-casing", source: "city-flood-roads", type: "line", minzoom: floodRoadZoom,
        filter: ["==", ["get", "historical"], false], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#fff7ed", "line-width": ["interpolate", ["linear"], ["zoom"], 14, 7, 18, 11] } });
      instance.addLayer({ id: "city-flood-roads", source: "city-flood-roads", type: "line", minzoom: floodRoadZoom,
        filter: ["==", ["get", "historical"], false],
        layout: { "line-cap": "round", "line-join": "round", "line-sort-key": ["get", "rank"] },
        paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 14, 4, 18, 8] } });
      instance.addLayer({ id: "city-flood-halo", source: "city-incidents", type: "circle", filter: ["==", ["get", "activeFlood"], true],
        paint: { "circle-radius": 23, "circle-color": ["get", "color"], "circle-opacity": 0.18, "circle-stroke-color": ["get", "color"], "circle-stroke-width": 2 } });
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
      instance.addLayer({ id: "city-flood-radius-label", source: "city-incidents", type: "symbol", minzoom: 13,
        filter: ["!=", ["get", "floodLabel"], ""],
        layout: { "text-field": ["get", "floodLabel"], "text-font": ["Noto Sans Regular"], "text-size": 12,
          "text-offset": [0, 1.4], "text-anchor": "top", "text-allow-overlap": true },
        paint: { "text-color": "#172554", "text-halo-color": "#fff", "text-halo-width": 2 } });
      instance.on("click", (event) => {
        if (!instance.getLayer("city-ward-fill")) return;
        const [incident] = instance.queryRenderedFeatures(event.point, { layers: ["city-incident-points", "city-incident-icons", ...floodLineLayers] });
        if (!incident && instance.getLayer("traffic-lines")) {
          const [jam] = instance.queryRenderedFeatures(event.point,{layers:["traffic-lines","traffic-points",...(instance.getLayer("traffic-slow")?["traffic-slow"]:[])]});
          if (jam) {
            activePopup.remove().setLngLat(event.lngLat).setText(jam.layer.id==="traffic-slow"
              ? "Tốc độ ước tính bằng "+Math.round(jam.properties.traffic_level*100)+"% tốc độ khi đường thông thoáng · TomTom"
              : jam.properties.summary).addTo(instance);
            return;
          }
        }
        const feature = incident ?? instance.queryRenderedFeatures(event.point, { layers: ["city-model-points", "city-model-values", "city-ward-fill", "city-places-points"] })[0];
        if (!feature) { activePopup.remove(); return; }
        if (feature.layer.id === "city-places-points") return;
        const place = feature.properties;
        if (floodLineLayers.includes(feature.layer.id)) {
          const content = document.createElement("div");
          const heading = document.createElement("strong");
          heading.textContent = place.historical ? "Đoạn đường trong vùng cảnh báo cũ" : "Đoạn đường trong vùng cảnh báo ngập";
          const detail = document.createElement("p");
          detail.textContent = `${place.title} · Bán kính ${place.radius} m · Xác nhận ${date.format(new Date(place.confirmed_at))}.`;
          const notice = document.createElement("p");
          notice.textContent = place.historical ? "Chưa có xác nhận mới." : "Có thể cần chọn đường khác. Ranh giới này là phạm vi cảnh báo quanh điểm báo cáo.";
          content.append(heading, detail, notice);
          activePopup.remove().setLngLat(event.lngLat).setDOMContent(content).addTo(instance);
          return;
        }
        if (feature.layer.id.startsWith("city-incident-") && feature.geometry.type === "Point") {
          const heading = document.createElement("strong");
          heading.textContent = place.title;
          const detail = document.createElement("p");
          const severity = incidentSeverities[place.severity as IncidentSeverity];
          detail.textContent = `${incidentCategories[place.category] ?? "Sự cố"} · ${severity?.label ?? "Chưa xếp mức"} · ${date.format(new Date(place.created_at))}`;
          const content = document.createElement("div");
          content.append(heading, detail);
          if (place.category === "flood") {
            const warning = document.createElement("p");
            warning.className = "mt-1 font-semibold";
            warning.textContent = place.activeFlood
              ? `Cảnh báo ngập đã duyệt${place.flood_road ? ` · ${place.flood_road}` : ""}.`
              : "Cảnh báo cũ · Chưa có xác nhận mới.";
            content.append(warning);
            const context = document.createElement("p");
            context.textContent = place.radius ? `Phạm vi cảnh báo ${place.radius} m quanh điểm báo cáo.` : "Vị trí chưa đủ chính xác để tô phạm vi.";
            content.append(context);
            if (place.radius) {
              const zoom = document.createElement("button");
              zoom.type = "button";
              zoom.className = "mt-1 font-semibold underline";
              zoom.textContent = place.activeFlood ? "Xem các đoạn đường" : "Xem vùng cảnh báo cũ";
              const center = feature.geometry.coordinates as [number, number];
              zoom.onclick = () => {
                if (!place.activeFlood) setHistoryFloodId(String(place.id));
                activePopup.remove();
                instance.flyTo({ center, zoom: place.radius >= 220 ? 15 : 16 });
              };
              content.append(zoom);
            }
          }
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
        if (instance.queryRenderedFeatures(event.point, { layers: ["city-incident-points", ...floodLineLayers, ...(instance.getLayer("traffic-lines") ? ["traffic-lines","traffic-points"] : []), ...(instance.getLayer("traffic-slow")?["traffic-slow"]:[])] }).length) return;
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

  useEffect(() => { setSelected(""); setUniversity(""); setPlaceSearch(""); }, [city, scope]);
  useEffect(() => { popup.current?.remove(); }, [city, metric, scope, seaView]);
  useEffect(() => { map.current?.resize(); }, [mobileEmbed]);
  useEffect(() => {
    if (!mobileEmbed || !filtersOpen) return;
    closeButton.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setFiltersOpen(false);
        filtersButton.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileEmbed, filtersOpen]);

  useEffect(() => {
    if (!ready) return;
    if (initialLocation.current && !isEmbedded) {
      const query = new URLSearchParams(window.location.search);
      const requestedCity = query.get("city");
      if (isCity(requestedCity) && requestedCity !== city) {
        setCity(requestedCity);
        return;
      }
      initialLocation.current = false;
      const latitude = Number(query.get("lat"));
      const longitude = Number(query.get("lng"));
      if (query.has("lat") && query.has("lng") && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
        lastMapCity.current=city;
        map.current?.jumpTo({ center: [longitude, latitude], zoom: 16 });
        return;
      }
    }
    const changedCity=lastMapCity.current!==city;
    lastMapCity.current=city;
    if(!isEmbedded && gps){
      map.current?.flyTo({center:[gps.longitude,gps.latitude],zoom:gps.accuracy>40?15:17});
      return;
    }
    if(!isEmbedded && changedCity) map.current?.flyTo({ center: cities[city].center, zoom: 11 });
  }, [city, ready, isEmbedded,gps]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance || isEmbedded) return;
    setReports([]);
    setHistoryFloodId(undefined);
    setIncidentError(false);
    if (!showIncidents) return;
    let controller: AbortController | undefined;
    function refresh() {
      controller?.abort();
      const signal = (controller = new AbortController()).signal;
      // Include flood centers just beyond the viewport whose 350 m zones can cross its edge.
      const bounds = instance!.getBounds();
      const pad = 0.005;
      const query = new URLSearchParams({
        west: String(Math.max(-180, bounds.getWest() - pad)), east: String(Math.min(180, bounds.getEast() + pad)),
        south: String(Math.max(-90, bounds.getSouth() - pad)), north: String(Math.min(90, bounds.getNorth() + pad)),
      });
      if (incidentCategory) query.set("category", incidentCategory);
      void fetch(`/api/incidents/public?${query}`, { signal, cache: "no-store" }).then(async response => {
        if (!response.ok) throw new Error("Incident feed unavailable");
        const { items }: { items: PublicIncident[] } = await response.json();
        if (signal.aborted) return;
        setReports(items.filter(item => item.category !== "traffic" || Date.now() - Date.parse(item.created_at) < 3600000));
        setIncidentError(false);
      }).catch(() => {
        if (signal.aborted) return;
        setReports([]);
        setIncidentError(true);
      });
    }
    refresh();
    const timer = setInterval(refresh, 30_000);
    instance.on("moveend", refresh);
    return () => { controller?.abort(); clearInterval(timer); instance.off("moveend", refresh); };
  }, [ready, isEmbedded, showIncidents, incidentCategory]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance || isEmbedded) return;
    const source = instance.getSource("city-incidents") as maplibregl.GeoJSONSource;
    const areaSource = instance.getSource("city-flood-areas") as maplibregl.GeoJSONSource;
    const roadSource = instance.getSource("city-flood-roads") as maplibregl.GeoJSONSource;
    const roadLayer = instance.getStyle().layers.find(layer => "source-layer" in layer && layer["source-layer"] === "transportation");
    const roadTiles = roadLayer && "source" in roadLayer ? roadLayer.source : undefined;
    const now = Date.now();
    const zones = floodZones(reports, historyFloodId, now);
    source.setData({ type: "FeatureCollection", features: reports.map(item => {
      const active = activeFlood(item, now);
      const radius = floodRadius(item);
      const visibleRadius = radius && (active || item.id === historyFloodId);
      return {
        type: "Feature", geometry: { type: "Point", coordinates: [item.longitude, item.latitude] },
        properties: { ...item, radius, icon: Object.hasOwn(incidentIcons, item.category) ? item.category : "other",
          activeFlood: active,
          floodLabel: visibleRadius ? (active ? `Ngập · ${radius} m` : `Vùng cũ · ${radius} m`) : "",
          color: item.category === "flood" ? active ? floodLevel(item).color : "#475569" : (incidentIcons[item.category] ?? incidentIcons.other).color,
          severityColor: item.severity ? incidentSeverities[item.severity].color : "#ffffff" },
      };
    }) });
    areaSource.setData(floodAreas(zones));
    function updateRoads() {
      const features = roadTiles && zones.length && instance!.getZoom() >= floodRoadZoom
        ? instance!.querySourceFeatures(roadTiles, { sourceLayer: "transportation" }) : [];
      roadSource.setData(floodRoads(zones, features));
    }
    function roadTilesLoaded(event: maplibregl.MapSourceDataEvent) {
      if (zones.length && event.sourceId === roadTiles && event.sourceDataType === "content" && event.isSourceLoaded) updateRoads();
    }
    updateRoads();
    instance.on("moveend", updateRoads);
    instance.on("sourcedata", roadTilesLoaded);
    return () => { instance.off("moveend", updateRoads); instance.off("sourcedata", roadTilesLoaded); };
  }, [ready, isEmbedded, reports, historyFloodId]);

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
      if (hideModel || (filter && filter !== id)) continue;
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
  }, [points, metric, config, ready, displayUnit, stops, locations, scope, filter, hideModel]);

  useEffect(()=>{
    if (!ready || !isEmbedded || onMapReady) return;
    const target = locations.find(item=>item.id===filter);
    map.current?.easeTo({center:target?.coordinates ?? cities[city].center,zoom:target?(scope==="school"?15:12):11});
  },[ready,filter,isEmbedded,locations,scope,city,onMapReady]);

  const universities = places.features.filter(({ properties }) => properties.kind === "university")
    .sort((left, right) => left.properties.name.localeCompare(right.properties.name, "vi"));
  const selectedCampus = universities.find((item) => item.properties.url === university);
  const location = locations.find(({ id }) => id === selected);
  const [lng, lat] = selectedCampus?.geometry.coordinates ?? location?.coordinates ?? (gps?[gps.longitude,gps.latitude]:cities[city].center);
  const selectedPoint = nearestCell(points, metric, lng, lat);
  const forecast = (selectedPoint?.hourly[metric] ?? []).filter(({ time }) => time >= Date.now() / 1000 - 3600);
  const current = selectedPoint && readingAt(selectedPoint, metric, Date.now() / 1000);
  const floodAlert = reports.filter(report => activeFlood(report)).sort((a, b) => floodLevel(b).rank - floodLevel(a).rank)[0];
  const historicalFlood = reports.find(report => report.id === historyFloodId && !activeFlood(report));
  const visibleFlood = historicalFlood ?? floodAlert;
  const alertRadius = visibleFlood ? floodRadius(visibleFlood) : 0;
  const locationName = selectedCampus?.properties.name ?? location?.name ?? (gps?"Vị trí GPS":`Trung tâm ${cities[city].label}`);
  const chart = forecast.length ? <div className="h-36" aria-label={`Biểu đồ dự báo ${config.label}`}>
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={forecast} margin={{ left: 0, right: 14, top: 8 }}>
        <XAxis dataKey="time" type="number" domain={["dataMin", "dataMax"]} minTickGap={20} tickFormatter={time => hour.format(time * 1000)} fontSize={10} />
        <YAxis width={31} domain={metric === "temperature_2m" ? temperatureDomain : [0, "auto"]}
          ticks={metric === "temperature_2m" ? temperatureTicks : undefined} allowDataOverflow={metric === "temperature_2m"}
          interval={metric === "temperature_2m" ? 0 : "preserveEnd"} fontSize={9} />
        <Tooltip labelFormatter={time => date.format(Number(time) * 1000)} formatter={value => [`${value} ${config.unit}`, config.label]} />
        <Line type="linear" dataKey="value" stroke="#19805b" dot={false} strokeWidth={2} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  </div> : <p role="status" className="text-sm">{loading ? "Đang lấy dự báo…" : "Chưa có dự báo mới cho chỉ số này."}</p>;
  const chartBody = <div className="space-y-1">
    <p className="text-xs"><strong>{locationName}</strong>
      {current ? ` · ${display(current.value, displayUnit)} · ${date.format(current.time * 1000)}` : loading ? " · Đang lấy dữ liệu…" : " · Chưa có số liệu hiện tại."}
    </p>
    <p className="text-xs text-gray-600 dark:text-gray-400">Dự báo theo giờ · {config.unit} · giờ Việt Nam</p>
    {chart}
    {metric === "temperature_2m" && forecast.some(({ value }) => value < temperatureDomain[0] || value > temperatureDomain[1]) &&
      <p className="text-xs">Có giá trị nằm ngoài phạm vi biểu đồ −8 đến 45 °C.</p>}
  </div>;

  function closeFilters() {
    setFiltersOpen(false);
    filtersButton.current?.focus();
  }
  const search = searchText(placeSearch);
  const matchingLocations = locations.filter(item => item.id === selected || searchText(item.name).includes(search));
  const matchingUniversities = universities.filter(item => item.properties.url === university || searchText(item.properties.name).includes(search));


  useEffect(() => {
    const button = filtersButton.current;
    const container = element.current;
    if (!mobileEmbed || !button || !container) return;
    // MapLibre adds its own 10px margin below the toolbar.
    const alignControls = () => {
      const bottom = button.getBoundingClientRect().bottom - container.getBoundingClientRect().top;
      container.style.setProperty("--toolbar-bottom", `${Math.ceil(bottom)}px`);
    };
    const observer = new ResizeObserver(alignControls);
    observer.observe(button);
    observer.observe(container);
    alignControls();
    return () => observer.disconnect();
  }, [mobileEmbed]);

  if (embedded) return <>
    <div ref={element} aria-label={`Bản đồ ${cities[city].label}`} className="isolate h-full w-full" />
    {ready && embedded.traffic && <TrafficLayer map={map.current} city={city} open={false}
      onBadge={setTrafficBadge} onClose={()=>setTraffic(false)} reports={reports}
      hiddenReports={false} enableReports={()=>setShowIncidents(true)} failed={incidentError}/>}
  </>;

  return (
    <main className={`bg-white text-gray-900 dark:bg-gray-950 dark:text-gray-100 ${mobileEmbed ? "h-dvh overflow-hidden" : "min-h-screen"}`}>
      {!mobileEmbed && <PublicHeader />}
      <div className={mobileEmbed ? "relative h-full w-full overflow-hidden" : "grid pt-20 sm:pt-24 lg:h-screen lg:grid-cols-[minmax(300px,360px)_1fr]"}>
        {mobileEmbed && <>
          <details className="absolute left-2.5 top-14 z-20 w-fit max-w-[calc(100%-8.5rem)] rounded-xl border border-gray-200 bg-white/95 shadow-md open:w-72 dark:border-gray-700 dark:bg-gray-900/95">
            <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 px-2.5 py-2 text-xs font-semibold [&::-webkit-details-marker]:hidden">
              <ChartNoAxesCombined size={16} aria-hidden="true" /><span className="truncate">Biểu đồ · {mapMetricLabel}{current && ` · ${display(current.value, displayUnit)}`}</span>
            </summary>
            <div className="border-t border-gray-200 px-2.5 pb-2 pt-1 dark:border-gray-700">{chartBody}</div>
          </details>
          <button ref={filtersButton} type="button" aria-expanded={filtersOpen} aria-controls="city-map-filters"
            className="absolute right-2.5 top-14 z-20 flex min-h-10 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 text-xs font-semibold shadow-md dark:border-gray-700 dark:bg-gray-900"
            onClick={() => setFiltersOpen(true)}><SlidersHorizontal size={16} aria-hidden="true" /> Bộ lọc</button>
          {filtersOpen && <button type="button" tabIndex={-1} aria-label="Đóng bộ lọc" onClick={closeFilters} className="absolute inset-0 z-30 bg-black/35" />}
        </>}
        <aside id="city-map-filters" aria-label="Bộ lọc bản đồ" hidden={mobileEmbed && !filtersOpen}
          className={mobileEmbed ? "absolute inset-y-0 right-0 z-40 w-[min(22rem,88%)] space-y-5 overflow-y-auto overscroll-contain bg-white p-4 shadow-xl dark:bg-gray-950" : "space-y-5 p-5 lg:overflow-y-auto"}>
          {mobileEmbed && <button type="button" ref={closeButton} onClick={closeFilters} className="flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium">
            <X size={16} aria-hidden="true" /> Đóng bộ lọc
          </button>}
          <div>
            <h1 className="text-xl font-bold">Bản đồ môi trường đô thị</h1>

            <label className="mt-3 block text-sm font-medium" htmlFor="city-map-city">Thành phố</label>
            <select id="city-map-city" value={city} onChange={(event) => { setGps(null);setCity(event.target.value as CityId); setSeaView(false); }} className="mt-1 w-full rounded border border-gray-300 bg-transparent p-2 dark:bg-gray-900">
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
              {Object.entries(metrics).map(([key, value]) => <option key={key} value={key}>
                {key === "precipitation" ? "Lượng mưa (mm/15 phút)" : `${value.label} (${value.unit})`}
              </option>)}
            </select>
            <label className="block text-sm font-medium" htmlFor="city-map-scope">Hiển thị theo</label>
            <select id="city-map-scope" value={scope} onChange={(event) => setScope(event.target.value as MapScope)} className="w-full rounded border border-gray-300 bg-transparent p-2 dark:bg-gray-900">
              <option value="ward">Phường, xã và đặc khu</option>
              <option value="school">Cơ sở đại học và cao đẳng</option>
            </select>
            <label className="block text-sm font-medium" htmlFor="city-map-search">Tìm khu vực hoặc trường</label>
            <input id="city-map-search" type="search" value={placeSearch} onChange={event => setPlaceSearch(event.target.value)}
              placeholder="Tên phường, xã hoặc cơ sở" className="w-full rounded border border-gray-300 bg-transparent p-2 dark:bg-gray-900" />
            {scope === "ward" && <select aria-label="Chọn phường, xã hoặc đặc khu" value={selected} className="w-full rounded border border-gray-300 bg-transparent p-2 dark:bg-gray-900" onChange={(event) => {
              const id = event.target.value;
              const ward = locations.find((item) => item.id === id);
              setSelected(id);
              setUniversity("");
              popup.current?.remove();
              if (ward) { setSeaView(false); map.current?.flyTo({ center: ward.coordinates, zoom: 13 }); if (mobileEmbed) closeFilters(); }
            }}>
              <option value="">Đến một phường, xã hoặc đặc khu</option>
              {matchingLocations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>}
            <p className="text-xs text-gray-600 dark:text-gray-400">Màu thể hiện giá trị mô hình gần địa điểm. Nhiều địa điểm có thể dùng chung một mẫu. Bấm vào vùng hoặc điểm để xem giá trị và giờ dữ liệu.</p>
            {scope === "ward" && <p className="text-xs">
              <a className="underline" href={wardSource}>Ranh giới phường/xã · tinhthanhpho.com (CC BY 4.0)</a>
              {wards.metadata && ` · ${wards.features.length} đơn vị · ${wards.metadata.data_version}`}
              {wardsFailed && " · Chưa tải được ranh giới."}
            </p>}
            <div aria-label={`Thang màu ${displayUnit}`}>
              <p className="text-xs font-medium">{displayUnit}{areaMetric === "precipitation" && " · 0 không tô màu"}</p>
              <div className="flex gap-1">
                {(metric === "us_aqi" ? stops.filter(([value]) => [0, 51, 101, 151, 201, 301].includes(value)) : stops).map(([value, color]) => <div key={value} className="flex-1 text-center text-xs">
                  <div className="mb-0.5 h-2 rounded-sm" style={{ backgroundColor: color }} />{areaMetric === "precipitation" && value === 0 ? ">0" : value}
                </div>)}
              </div>
            </div>
            <p className="text-xs"><a className="underline" href={config.air ? "https://open-meteo.com/en/docs/air-quality-api" : "https://open-meteo.com/en/docs"}>{config.air ? "Open-Meteo · Copernicus CAMS" : "Open-Meteo · Dự báo thời tiết"}</a>{checkedAt && ` · Lần kiểm tra ${date.format(new Date(checkedAt))}`}</p>
            {city === "danang" && <p className="text-xs">93 phường/xã có điểm mẫu. Thời tiết vùng mở rộng làm mới mỗi 2 giờ, khu vực trung tâm khoảng 5 phút.</p>}
            {!mobileEmbed && chartBody}
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">Địa điểm trên bản đồ</legend>
            <button type="button" aria-pressed={showIncidents} onClick={() => setShowIncidents(value => !value)} className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm aria-pressed:bg-amber-50 dark:aria-pressed:bg-amber-950">
              <span className="h-3 w-3 rounded-full bg-amber-700" /> Sự cố đã duyệt
            </button>
            {showIncidents && <div className="space-y-2 text-xs">
              <p><span className="font-semibold">Vùng cảnh báo ngập</span> hiện trong {floodWarningHours} giờ từ lần xác nhận gần nhất. Phóng to để xem các đoạn đường nằm trong vòng. Vòng thể hiện phạm vi cảnh báo quanh điểm báo cáo.</p>
              <ul className="grid grid-cols-2 gap-1" aria-label="Bán kính cảnh báo ngập theo mức độ">
                {Object.entries(floodLevels).map(([key, level]) => <li key={key} className="flex items-center gap-1.5">
                  <span className="h-2 w-4 shrink-0 rounded" style={{backgroundColor: level.color}} />
                  {incidentSeverities[key as IncidentSeverity].label} · {level.radius} m
                </li>)}
              </ul>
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
                if (mobileEmbed) closeFilters();
              }
            }}>
              <option value="">Chọn cơ sở</option>
              {matchingUniversities.map((place) => <option key={place.properties.url} value={place.properties.url}>{place.properties.name}</option>)}
            </select>
            {selectedCampus && selectedPoint && <p className="text-xs">Biểu đồ dùng dữ liệu mô hình gần cơ sở đã chọn.</p>}
            {placesFailed && <p role="status" className="text-sm">Chưa tải được danh mục địa điểm.</p>}
            <p className="text-xs"><a className="underline" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>{places.snapshot && ` · ${date.format(new Date(places.snapshot))}`}</p>
          </div>
          {city === "danang" && <SmartCampusPanel />}
          {!mobileEmbed && <button className="text-sm underline" type="button" onClick={onLegacy}>Mở bản đồ dữ liệu nội bộ</button>}
        </aside>
        <div className={mobileEmbed ? "relative h-full w-full [&_.maplibregl-ctrl-top-right]:top-[var(--toolbar-bottom,6rem)]!" : "relative order-first h-[50vh] min-w-0 lg:order-none lg:h-full"}>
          <div ref={element} aria-label={`Bản đồ ${cities[city].label}`} className="isolate h-full w-full" />
          {ready && map.current && <Directions map={map.current} city={city} changeCity={setCity} gps={gps} hidden={traffic} />}
          {ready && map.current && <GpsButton map={map.current} fix={gps} onFix={point=>{
            setGps(point);
            if(!point)return;
            setSelected("");setUniversity("");setSeaView(false);popup.current?.remove();
            const near=(Object.keys(cities) as CityId[]).find(key=>{
              const [lon,lat]=cities[key].center;
              return Math.hypot((point.longitude-lon)*Math.cos(lat*Math.PI/180),point.latitude-lat)<0.45;
            });
            if(near)setCity(near);
          }}/>}
          {ready && <TrafficLayer map={map.current} city={city} open={traffic} onBadge={setTrafficBadge} onClose={()=>setTraffic(false)}
            reports={reports.filter(item=>item.category==="traffic")} hiddenReports={!showIncidents || Boolean(incidentCategory && incidentCategory!=="traffic")}
            enableReports={()=>{setShowIncidents(true);setIncidentCategory("");}} failed={incidentError}/>}
          <button type="button" aria-expanded={traffic} className="absolute bottom-10 right-2 z-20 rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white shadow-lg" onClick={()=>setTraffic(value=>!value)} aria-label="Ùn tắc giao thông">Ùn tắc giao thông <span className="ml-1 rounded-md bg-white/15 px-1.5 py-1 text-xs">{trafficBadge}</span></button>
          {(visibleFlood || incidentError) && <div className="absolute bottom-24 left-2.5 z-10 max-w-[calc(100%-3.5rem)] rounded-lg border bg-white/95 px-3 py-2 text-xs text-slate-900 shadow"
            style={{borderColor: visibleFlood && !historicalFlood ? floodLevel(visibleFlood).color : "#94a3b8"}} role="status">
            {visibleFlood ? <>
              <div className="flex items-baseline gap-2">
                <button type="button" className="text-left font-semibold underline" onClick={() => {
                  map.current?.flyTo({ center: [visibleFlood.longitude, visibleFlood.latitude], zoom: alertRadius >= 220 ? 15 : 16 });
                }}>{historicalFlood ? "Vùng cảnh báo cũ" : "Cảnh báo ngập"} · {visibleFlood.flood_road || visibleFlood.title}{alertRadius ? ` · ${alertRadius} m` : ""}</button>
                {historicalFlood && <button type="button" className="shrink-0 underline" onClick={() => setHistoryFloodId(undefined)}>Ẩn</button>}
              </div>
              <p className="mt-1">{historicalFlood ? "Chưa có xác nhận mới" : visibleFlood.severity ? incidentSeverities[visibleFlood.severity].label : "Chưa xếp mức"}
                {" · "}{date.format(new Date(visibleFlood.flood_confirmed_at ?? visibleFlood.created_at))}</p>
            </> : "Tạm thời chưa tải được báo cáo sự cố."}
          </div>}
        </div>
      </div>
    </main>
  );
}
