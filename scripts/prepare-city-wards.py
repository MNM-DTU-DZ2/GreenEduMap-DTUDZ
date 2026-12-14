"""Prepare ward boundaries and model request locations from CC BY 4.0 GeoJSON."""

import argparse
import json
from pathlib import Path

from shapely import make_valid, union_all
from shapely.geometry import mapping, shape


CITIES = {
    "danang": ("48", (108.206, 16.064), 12),
    "hanoi": ("01", (105.835, 21.026), 7),
    "hcm": ("79", (106.700, 10.780), 7),
}
ROOT = Path(__file__).resolve().parents[1] / "modules" / "web-app"


def distance(a, b):
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2


def prepare(inputs):
    sites = {}
    for city, (code, center, count) in CITIES.items():
        path = inputs / f"{code}.json"
        data = json.loads(path.read_text(encoding="utf-8-sig"))
        source = f"https://www.tinhthanhpho.com/data/wards-{code}.geojson"
        candidates = []
        for feature in data["features"]:
            geometry = shape(feature["geometry"])
            if not geometry.is_valid:
                geometry = make_valid(geometry)
                if geometry.geom_type == "GeometryCollection":
                    geometry = union_all([part for part in geometry.geoms if part.geom_type in ("Polygon", "MultiPolygon")])
                feature["geometry"] = mapping(geometry)
            assert geometry.is_valid and geometry.geom_type in ("Polygon", "MultiPolygon"), feature["properties"]
            polygon = max(geometry.geoms, key=lambda item: item.area) if geometry.geom_type == "MultiPolygon" else geometry
            anchor = polygon.representative_point()
            assert polygon.contains(anchor), feature["properties"]
            point = [anchor.x, anchor.y]
            feature["properties"]["anchor"] = point
            if distance(point, center) <= 0.145 ** 2 and not feature["properties"]["name"].startswith("Đặc khu"):
                candidates.append(feature["properties"])

        chosen = [min(candidates, key=lambda site: distance(site["anchor"], center))]
        while len(chosen) < count:
            chosen.append(max(
                (site for site in candidates if site not in chosen),
                key=lambda site: min(distance(site["anchor"], item["anchor"]) for item in chosen),
            ))
        sites[city] = [site["anchor"] for site in chosen]
        if city == "danang":
            sites["danangOuter"] = [
                feature["properties"]["anchor"] for feature in data["features"]
                if not feature["properties"]["name"].startswith("Đặc khu")
                and feature["properties"] not in chosen
            ]
        data["metadata"]["source"] = source
        data["metadata"]["changes"] = "Added interior representative coordinates and repaired invalid polygon topology."
        output = ROOT / "public" / "data" / "cities" / f"{city}-wards.geojson"
        output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"{city}: {len(data['features'])} units, {count} model locations")

    output = ROOT / "src" / "lib" / "city-sample-sites.json"
    output.write_text(json.dumps(sites, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path, help="Directory with downloaded 01.json, 48.json and 79.json")
    prepare(parser.parse_args().inputs)
