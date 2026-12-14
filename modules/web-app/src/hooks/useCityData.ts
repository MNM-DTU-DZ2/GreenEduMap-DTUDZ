"use client";

import { useEffect, useState } from "react";
import type { FeatureCollection, Point } from "geojson";
import { placeLayers, weatherRefreshMs, type CityId, type ModelPoint } from "@/lib/city-map";
import type { Wards } from "@/lib/city-summary";

type PlaceLayer = keyof typeof placeLayers;
type Place = { name: string; kind: PlaceLayer; url: string };
export type Places = FeatureCollection<Point, Place> & { snapshot?: string };
export const empty: Places = { type: "FeatureCollection", features: [] };
const emptyWards: Wards = { type: "FeatureCollection", features: [] };

export function useCityData(city: CityId, active = true, revision = 0) {
  const [snapshotCity, setSnapshotCity] = useState<CityId>();
  const [places, setPlaces] = useState<Places>(empty);
  const [wards, setWards] = useState<Wards>(emptyWards);
  const [wardsFailed, setWardsFailed] = useState(false);
  const [points, setPoints] = useState<ModelPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [placesFailed, setPlacesFailed] = useState(false);
  const [checks, setChecks] = useState<Partial<Record<"air" | "weather", string>>>({});
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    async function get<T>(url: string) {
      const response = await fetch(url, options);
      if (!response.ok) throw new Error("Không tải được dữ liệu");
      return response.json() as Promise<T>;
    }
    setLoading(true);
    setPlacesFailed(false);
    setPlaces(empty);
    setWards(emptyWards);
    setWardsFailed(false);
    setPoints([]);
    setChecks({});
    setSnapshotCity(city);
    let timer: ReturnType<typeof setTimeout>;
    let pending = false;
    let refreshAt = 0;
    async function refresh() {
      if (pending) return;
      pending = true;
      let delay = 60_000;
      try {
        const data = await get<{
          points: ModelPoint[];
          checkedByGroup: Partial<Record<"air" | "weather", string>>;
          refreshInMs: number;
        }>(`/api/city-map?city=${city}`);
        if (options.signal.aborted) return;
        setPoints(data.points);
        setChecks(data.checkedByGroup ?? {});
        delay = Math.min(weatherRefreshMs, data.refreshInMs) + 500;
      } catch {
        if (!options.signal.aborted) {
          setPoints([]);
          setChecks({});
        }
      } finally {
        pending = false;
        if (!options.signal.aborted) {
          setLoading(false);
          refreshAt = Date.now() + delay;
          timer = setTimeout(refresh, delay);
        }
      }
    }
    void refresh();
    void get<Places>(`/data/cities/${city}.geojson`)
      .then((data) => { if (!options.signal.aborted) setPlaces(data); })
      .catch(() => { if (!options.signal.aborted) setPlacesFailed(true); });
    void get<Wards>(`/data/cities/${city}-wards.geojson`)
      .then((data) => { if (!options.signal.aborted) setWards(data); })
      .catch(() => { if (!options.signal.aborted) setWardsFailed(true); });
    function refreshAfterResume() {
      if (document.visibilityState !== "visible" || Date.now() < refreshAt) return;
      clearTimeout(timer);
      void refresh();
    }
    document.addEventListener("visibilitychange", refreshAfterResume);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refreshAfterResume);
    };
  }, [city, active, revision]);

  if (snapshotCity !== city) return { places: empty, wards: emptyWards, points: [], loading: true, placesFailed: false, wardsFailed: false, checks: {} };
  return { places, wards, points, loading, placesFailed, wardsFailed, checks };
}
