"""Extract public map features from the Geofabrik Vietnam OpenStreetMap PBF."""

import argparse
from collections import Counter
import json
import math
from pathlib import Path
import unicodedata

import osmium
from shapely import union_all
from shapely.geometry import Point, shape
from shapely.prepared import prep


CITY_BOUNDS = {
    "danang": (15.93, 108.08, 16.18, 108.34),
    "hanoi": (20.93, 105.72, 21.12, 105.94),
    "hcm": (10.69, 106.57, 10.89, 106.86),
}
LABELS = {"university": "Cơ sở đào tạo", "recycling": "Điểm tái chế", "green": "Công viên", "transit": "Nhà ga"}
FLOOD_JUNCTIONS = (
    ("Nguyễn Văn Linh", "Hàm Nghi"),
    ("Huỳnh Ngọc Huệ", "Trần Xuân Lê"),
)
NON_CAMPUS_LABELS = {"Khu A", "Hoa Quy Smart City", "Trung tâm Giáo dục thường xuyên số 2 thành phố Đà Nẵng (cơ sở 2)"}


def layer(tags):
    if tags.get("amenity") in {"university", "college"}:
        return "university"
    if tags.get("amenity") == "recycling":
        return "recycling"
    if tags.get("leisure") in {"park", "garden"}:
        return "green"
    if tags.get("railway") in {"station", "halt"}:
        return "transit"
    return None


def bounds_center(locations):
    if not locations:
        return None
    lng, lat = zip(*locations)
    return ((min(lng) + max(lng)) / 2, (min(lat) + max(lat)) / 2)


class Extractor(osmium.SimpleHandler):
    def __init__(self, danang_boundary):
        super().__init__()
        self.features = {city: [] for city in CITY_BOUNDS}
        self.roads = {name: {} for pair in FLOOD_JUNCTIONS for name in pair}
        self.danang_boundary = prep(danang_boundary)

    def add(self, item, point, kind, osm_type, osm_id):
        if point is None:
            return
        lng, lat = point
        name = item.tags.get("name:vi") or item.tags.get("name")
        if not name and kind in {"university", "transit"}:
            return
        if kind == "university" and name in NON_CAMPUS_LABELS:
            return
        if name == "Đại học Duy Tân":
            house = item.tags.get("addr:housenumber")
            street = item.tags.get("addr:street")
            if house and street:
                name = f"{name} · {house} {street.removeprefix('Đường ')}"
        for city, (south, west, north, east) in CITY_BOUNDS.items():
            covered = (self.danang_boundary.covers(Point(lng, lat)) if city == "danang"
                       else south <= lat <= north and west <= lng <= east)
            if covered:
                self.features[city].append({
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": [round(lng, 7), round(lat, 7)]},
                    "properties": {
                        "name": name or LABELS[kind],
                        "kind": kind,
                        "url": f"https://www.openstreetmap.org/{osm_type}/{osm_id}",
                    },
                })

    def node(self, item):
        kind = layer(item.tags)
        if kind and item.location.valid():
            self.add(item, (item.location.lon, item.location.lat), kind, "node", item.id)

    def way(self, item):
        kind = layer(item.tags)
        if kind:
            center = bounds_center([(node.lon, node.lat) for node in item.nodes if node.location.valid()])
            self.add(item, center, kind, "way", item.id)
        name = (item.tags.get("name") or "").removeprefix("Đường ")
        if name in self.roads and item.tags.get("highway"):
            south, west, north, east = CITY_BOUNDS["danang"]
            self.roads[name].update(
                (node.ref, [node.lon, node.lat])
                for node in item.nodes if node.location.valid()
                and south <= node.lat <= north and west <= node.lon <= east
            )

    def add_flood_junctions(self):
        for first, second in FLOOD_JUNCTIONS:
            shared = self.roads[first].keys() & self.roads[second].keys()
            if len(shared) != 1:
                continue
            for node in sorted(shared):
                self.features["danang"].append({
                    "type": "Feature",
                    "geometry": {"type": "Point", "coordinates": self.roads[first][node]},
                    "properties": {
                        "name": f"{first} – {second}",
                        "kind": "flood",
                        "url": f"https://www.openstreetmap.org/node/{node}",
                    },
                })

    def area(self, item):
        kind = layer(item.tags)
        if kind and not item.from_way():
            center = bounds_center([
                (node.lon, node.lat) for ring in item.outer_rings() for node in ring if node.location.valid()
            ])
            self.add(item, center, kind, "relation", item.orig_id())


def normalized(value):
    return "".join(c for c in unicodedata.normalize("NFD", value.casefold()) if not unicodedata.combining(c))


def deduplicate(features):
    selected = []
    per_name = {}
    for item in sorted(features, key=lambda item: "/node/" in item["properties"]["url"]):
        props = item["properties"]
        point = item["geometry"]["coordinates"]
        key = (props["kind"], normalized(props["name"]))
        threshold = 0.00008 if props["name"] == LABELS.get(props["kind"]) else 0.0012
        if any(math.dist(point, other) < threshold for other in per_name.get(key, ())):
            continue
        per_name.setdefault(key, []).append(point)
        selected.append(item)
    return selected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf")
    parser.add_argument("output", type=Path)
    parser.add_argument("--danang-only", action="store_true")
    args = parser.parse_args()
    wards = json.loads((args.output / "danang-wards.geojson").read_text(encoding="utf-8"))
    danang_boundary = union_all([shape(feature["geometry"]) for feature in wards["features"]])
    with osmium.io.Reader(args.pbf) as reader:
        snapshot = reader.header().get("osmosis_replication_timestamp")
    extractor = Extractor(danang_boundary)
    extractor.apply_file(
        args.pbf, locations=True, idx="flex_mem",
        filters=[osmium.filter.KeyFilter("amenity", "leisure", "railway", "highway")],
    )
    extractor.add_flood_junctions()
    args.output.mkdir(parents=True, exist_ok=True)
    for city, features in extractor.features.items():
        if args.danang_only and city != "danang":
            continue
        unique = deduplicate(features)
        collection = {"type": "FeatureCollection", "snapshot": snapshot or None, "features": unique}
        (args.output / f"{city}.geojson").write_text(
            json.dumps(collection, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8",
        )
        print(city, dict(Counter(item["properties"]["kind"] for item in unique)))


if __name__ == "__main__":
    main()
