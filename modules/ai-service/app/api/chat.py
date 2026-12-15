import json
import re
from datetime import datetime, timezone, timedelta
from typing import Annotated, Literal
from urllib.parse import quote

import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from app.core.config import settings


app = FastAPI(title="GreenEduMap AI Chat", version="1.0.0")

VIETNAM_TIMEZONE = timezone(timedelta(hours=7))


def format_observation_time(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(VIETNAM_TIMEZONE).strftime("%d/%m/%Y %H:%M:%S")
    except (TypeError, ValueError):
        return str(value)


WEATHER_DESCRIPTION_VI = {
    "clear sky": "trời quang",
    "few clouds": "ít mây",
    "scattered clouds": "mây rải rác",
    "broken clouds": "mây rải rác",
    "overcast clouds": "trời nhiều mây",
    "light rain": "mưa nhẹ",
    "moderate rain": "mưa vừa",
    "heavy intensity rain": "mưa to",
    "very heavy rain": "mưa rất to",
    "extreme rain": "mưa cực lớn",
    "freezing rain": "mưa đá",
    "light intensity shower rain": "mưa rào nhẹ",
    "shower rain": "mưa rào",
    "heavy intensity shower rain": "mưa rào to",
    "ragged shower rain": "mưa rào rải rác",
    "thunderstorm": "giông",
    "thunderstorm with light rain": "giông kèm mưa nhẹ",
    "thunderstorm with rain": "giông kèm mưa",
    "thunderstorm with heavy rain": "giông kèm mưa to",
    "light snow": "tuyết nhẹ",
    "snow": "tuyết",
    "heavy snow": "tuyết dày",
    "sleet": "mưa tuyết",
    "light shower sleet": "mưa tuyết nhẹ",
    "shower sleet": "mưa tuyết rào",
    "mist": "sương mù",
    "smoke": "khói",
    "haze": "bụi mù",
    "dust": "bụi",
    "fog": "sương mù",
    "sand": "cát",
    "ash": "tro",
    "squall": "gió giật",
    "tornado": "lốc xoáy",
}


def translate_weather_description(value):
    if not value:
        return value
    text = str(value).strip()
    normalized = re.sub(r"\s+", " ", text.lower())
    return WEATHER_DESCRIPTION_VI.get(normalized, text)


def translate_route_instruction(value):
    if not value:
        return value
    text = str(value).strip()
    replacements = (
        ("Điểm đến", "Destination"),
        ("Bắt đầu", "Start"),
        ("Rẽ nhẹ sang trái", "Turn slightly left"),
        ("Rẽ nhẹ sang phải", "Turn slightly right"),
        ("Rẽ gấp sang trái", "Make a sharp left turn"),
        ("Rẽ gấp sang phải", "Make a sharp right turn"),
        ("Rẽ trái", "Turn left"),
        ("Rẽ phải", "Turn right"),
        ("đi thẳng", "go straight"),
        ("Đi thẳng", "Go straight"),
        ("quay đầu", "make a U-turn"),
        ("Nhập làn", "Merge"),
        ("Chọn nhánh", "Take the fork"),
        ("Đi lên đường cao tốc", "Take the on-ramp"),
        ("Đi ra khỏi đường cao tốc", "Take the off-ramp"),
        ("Đi vào vòng xoay", "Enter the roundabout"),
        ("Đi vào bùng binh", "Enter the rotary"),
        ("Đến ngã rẽ và", "At the intersection,"),
        ("Đến ngã rẽ", "At the intersection"),
        ("Tiếp tục", "Continue"),
        ("trên", "on"),
        ("khoảng", "approximately"),
    )
    for vietnamese, english in replacements:
        text = text.replace(vietnamese, english)
    text = re.sub(r"\bkm\b", "km", text)
    text = text.replace(" m", " m")
    return text


def normalize_context_times(value):
    if isinstance(value, dict):
        normalized = {}
        for key, item in value.items():
            if key in {"observation_time", "measurement_date", "observed_at", "created_at", "updated_at"}:
                normalized[key] = format_observation_time(item) if item else item
            elif key in {"description", "weather_description"}:
                normalized[key] = translate_weather_description(item)
            else:
                normalized[key] = normalize_context_times(item)
        return normalized
    if isinstance(value, list):
        return [normalize_context_times(item) for item in value]
    return value

CITIES = {
    "ha noi": ("Hà Nội", 21.0278, 105.8342),
    "hanoi": ("Hà Nội", 21.0278, 105.8342),
    "hà nội": ("Hà Nội", 21.0278, 105.8342),
    "ha noi": ("Hà Nội", 21.0278, 105.8342),
    "hà_nội": ("Hà Nội", 21.0278, 105.8342),
    "hoan kiem": ("Hà Nội", 21.0278, 105.8342),
    "hoàn kiếm": ("Hà Nội", 21.0278, 105.8342),
    "hcm": ("TP. Hồ Chí Minh", 10.7769, 106.7009),
    "ho chi minh": ("TP. Hồ Chí Minh", 10.7769, 106.7009),
    "tp ho chi minh": ("TP. Hồ Chí Minh", 10.7769, 106.7009),
    "tp hồ chí minh": ("TP. Hồ Chí Minh", 10.7769, 106.7009),
    "ho chi minh city": ("TP. Hồ Chí Minh", 10.7769, 106.7009),
    "hồ chí minh": ("TP. Hồ Chí Minh", 10.7769, 106.7009),
    "sai gon": ("TP. Hồ Chí Minh", 10.7769, 106.7009),
    "sài gòn": ("TP. Hồ Chí Minh", 10.7769, 106.7009),
    "saigon": ("TP. Hồ Chí Minh", 10.7769, 106.7009),
    "tphcm": ("TP. Hồ Chí Minh", 10.7769, 106.7009),
    "da nang": ("Đà Nẵng", 16.0678, 108.2208),
    "đà nẵng": ("Đà Nẵng", 16.0678, 108.2208),
}


class ChatRequest(BaseModel):
    message: Annotated[str, Field(min_length=1, max_length=2000)]
    city: str | None = Field(default=None, max_length=100)


class ChatResponse(BaseModel):
    reply: str
    city: str | None = None
    intent: Literal["weather", "forecast", "air_quality", "heat", "all_cities", "incidents", "ward", "school", "list_schools", "general"]
    sources: list[dict]
    route: dict | None = None


def resolve_city(message: str, requested_city: str | None):
    text = f"{requested_city or ''} {message}".lower()
    text = re.sub(r"[àáạảãâầấậẩẫăằắặẳẵ]", "a", text)
    text = re.sub(r"[èéẹẻẽêềếệểễ]", "e", text)
    text = re.sub(r"[ìíịỉĩ]", "i", text)
    text = re.sub(r"[òóọỏõôồốộổỗơờớợởỡ]", "o", text)
    text = re.sub(r"[ùúụủũưừứựửữ]", "u", text)
    text = re.sub(r"[ỳýỵỷỹ]", "y", text)
    text = text.replace("đ", "d")
    for alias, city in CITIES.items():
        normalized_alias = alias
        normalized_alias = re.sub(r"[àáạảãâầấậẩẫăằắặẳẵ]", "a", normalized_alias)
        normalized_alias = re.sub(r"[èéẹẻẽêềếệểễ]", "e", normalized_alias)
        normalized_alias = re.sub(r"[ìíịỉĩ]", "i", normalized_alias)
        normalized_alias = re.sub(r"[òóọỏõôồốộổỗơờớợởỡ]", "o", normalized_alias)
        normalized_alias = re.sub(r"[ùúụủũưừứửữừứựửữ]", "u", normalized_alias)
        normalized_alias = re.sub(r"[ỳýỵỷỹ]", "y", normalized_alias)
        normalized_alias = normalized_alias.replace("đ", "d")
        if normalized_alias in text:
            return city
    return ("Đà Nẵng", 16.0678, 108.2208)


def resolve_city_id(message: str, requested_city: str | None) -> str:
    text = strip_diacritics(f"{requested_city or ''} {message}")
    if any(alias in text for alias in ("ha noi", "hanoi")):
        return "hanoi"
    if any(alias in text for alias in ("ho chi minh", "sai gon", "saigon", "tphcm", "hcm")):
        return "hcm"
    return "danang"


def resolve_ward_city_ids(message: str, requested_city: str | None) -> list[str]:
    text = strip_diacritics(f"{requested_city or ''} {message}")
    if any(alias in text for alias in ("ha noi", "hanoi")):
        return ["hanoi"]
    if any(alias in text for alias in ("ho chi minh", "sai gon", "saigon", "tphcm", "hcm")):
        return ["hcm"]
    if any(alias in text for alias in ("da nang", "danang")):
        return ["danang"]
    return ["danang", "hanoi", "hcm"]


def ward_name_variants(name: str) -> set[str]:
    normalized = strip_diacritics(name).strip()
    variants = {normalized}
    for prefix in ("phuong ", "xa ", "thi tran ", "dac khu ", "quan "):
        if normalized.startswith(prefix):
            variants.add(normalized[len(prefix):].strip())
    return variants


async def fetch_ward_weather(city_id: str, message: str) -> dict:
    query = strip_diacritics(message)
    matches: list[tuple[int, dict, dict, str]] = []
    candidate_ids = resolve_ward_city_ids(message, None)
    if city_id in candidate_ids and len(candidate_ids) == 1:
        candidate_ids = [city_id]

    for candidate_id in candidate_ids:
        async with httpx.AsyncClient(timeout=12.0) as client:
            response = await client.get(
                f"{settings.WEB_APP_URL}/data/cities/{candidate_id}-wards.geojson"
            )
            response.raise_for_status()
            wards = response.json()
        for feature in wards.get("features", []):
            name = feature.get("properties", {}).get("name", "")
            variants = ward_name_variants(name)
            if any(variant and variant in query for variant in variants):
                rank = max((len(variant) for variant in variants if variant in query), default=0)
                matches.append((rank, feature, wards, candidate_id))

    if not matches:
        raise LookupError("Không tìm thấy phường/xã trong danh mục hành chính.")

    _rank, feature, wards, matched_city_id = max(matches, key=lambda item: item[0])
    properties = feature["properties"]
    longitude, latitude = properties["anchor"]
    async with httpx.AsyncClient(timeout=12.0) as client:
        weather_response = await client.get(
            f"{settings.ENVIRONMENT_SERVICE_URL}/api/v1/weather/current",
            params={"lat": latitude, "lon": longitude, "fetch_new": "true"},
        )
        weather_response.raise_for_status()
        weather = weather_response.json()

        air_response = await client.get(
            f"{settings.ENVIRONMENT_SERVICE_URL}/api/v1/air-quality/location",
            params={"lat": latitude, "lon": longitude, "radius": 15, "limit": 5},
        )
        air = air_response.json() if air_response.status_code == 200 else {}

    return {
        "ward": properties["name"],
        "city_id": matched_city_id,
        "code": properties["code"],
        "anchor": {"lat": latitude, "lon": longitude},
        "geometry": feature["geometry"],
        "weather": weather,
        "air_quality": air,
        "ward_metadata": {
            "data_version": wards.get("metadata", {}).get("data_version"),
            "source": wards.get("metadata", {}).get("source"),
        },
    }


async def fetch_school_weather(city_id: str, message: str) -> dict:
    query = strip_diacritics(message)
    candidate_ids = resolve_ward_city_ids(message, None)
    matches: list[tuple[int, dict, str]] = []

    exact_school_hint = next(
        (
            hint for hint in (
                "bach khoa", "su pham", "ngoai ngu", "kinh te", "su pham ky thuat",
                "cong nghe", "y ha noi", "thuong mai",
            )
            if hint in query
        ),
        None,
    )

    exact_duy_tan_hoa_khanh = (
        "duy tan" in query
        and "hoa khanh nam" in query
    )

    for candidate_id in candidate_ids:
        async with httpx.AsyncClient(timeout=12.0) as client:
            response = await client.get(
                f"{settings.WEB_APP_URL}/data/cities/{candidate_id}.geojson"
            )
            response.raise_for_status()
            places = response.json()
        for feature in places.get("features", []):
            properties = feature.get("properties", {})
            if properties.get("kind") != "university":
                continue
            name = properties.get("name", "")
            normalized_name = strip_diacritics(name)
            if exact_school_hint:
                if exact_school_hint in normalized_name:
                    matches.append((1000, feature, candidate_id))
                continue
            if exact_duy_tan_hoa_khanh:
                normalized_feature_name = strip_diacritics(name)
                if "duy tan" in normalized_feature_name and "hoa khanh nam" in normalized_feature_name:
                    matches.append((1000, feature, candidate_id))
                continue
            variants = ward_name_variants(name)
            aliases = set(variants)
            aliases.add(normalized_name.replace("truong ", "", 1))
            if " - " in normalized_name:
                aliases.update(part.strip() for part in normalized_name.split(" - "))
            if " · " in normalized_name:
                aliases.update(part.strip() for part in normalized_name.split(" · "))

            rank = 0
            for alias in aliases:
                if alias and alias in query:
                    rank = max(rank, len(alias))
            if rank:
                matches.append((rank, feature, candidate_id))

    if not matches:
        raise LookupError("Không tìm thấy trường trong danh mục địa điểm.")

    normalized_query = strip_diacritics(message)
    if "duy tan" in normalized_query and "quang trung" in normalized_query:
        branch_matches = [
            match for match in matches
            if "duy tan" in strip_diacritics(match[1]["properties"].get("name", ""))
            and "quang trung" in strip_diacritics(match[1]["properties"].get("name", ""))
        ]
        if not branch_matches:
            raise LookupError("Không tìm thấy cơ sở Duy Tân - Quang Trung trong danh mục địa điểm.")
        matches = branch_matches
    exact_branch = False
    if "duy tan" in normalized_query and any(word in normalized_query for word in (
        "tat ca", "tat ca chi nhanh", "toan bo chi nhanh", "tat ca co so", "cac chi nhanh", "bao nhieu chi nhanh",
    )):
        branch_matches = [
            match for match in matches
            if "duy tan" in strip_diacritics(match[1]["properties"].get("name", ""))
        ]
        if branch_matches:
            matches = branch_matches
        if matches:
            max_rank = max(rank for rank, _feature, _city in matches)
    if "duy tan" in normalized_query and "hoa khanh nam" in normalized_query:
        branch_matches = [
            match for match in matches
            if "duy tan" in strip_diacritics(match[1]["properties"].get("name", ""))
            and "hoa khanh nam" in strip_diacritics(match[1]["properties"].get("name", ""))
        ]
        if branch_matches:
            matches = branch_matches
            exact_branch = True

    if "duy tan" in normalized_query and "nguyen van linh" in normalized_query:
        branch_matches = [
            match for match in matches
            if "duy tan" in strip_diacritics(match[1]["properties"].get("name", ""))
            and "nguyen van linh" in strip_diacritics(match[1]["properties"].get("name", ""))
        ]
        if "254" in normalized_query:
            branch_matches = [
                match for match in branch_matches
                if "254" in strip_diacritics(match[1]["properties"].get("name", ""))
            ]
            exact_branch = True
        elif "137" in normalized_query:
            branch_matches = [
                match for match in branch_matches
                if "137" in strip_diacritics(match[1]["properties"].get("name", ""))
            ]
            exact_branch = True
        if branch_matches:
            matches = branch_matches

    max_rank = max(rank for rank, _feature, _city in matches)
    if max_rank >= 20 and not exact_branch:
        matches = [match for match in matches if match[0] == max_rank]

    campus_results = []
    for _rank, feature, matched_city_id in matches:
        properties = feature["properties"]
        longitude, latitude = feature["geometry"]["coordinates"]
        ward = None
        ward_geometry = None
        async with httpx.AsyncClient(timeout=12.0) as client:
            wards_response = await client.get(
                f"{settings.WEB_APP_URL}/data/cities/{matched_city_id}-wards.geojson"
            )
            wards_response.raise_for_status()
            wards = wards_response.json()
        for ward_feature in wards.get("features", []):
            if point_in_geometry(longitude, latitude, ward_feature["geometry"]):
                ward = ward_feature["properties"]["name"]
                ward_geometry = ward_feature["geometry"]
                break

        async with httpx.AsyncClient(timeout=12.0) as client:
            weather_response = await client.get(
                f"{settings.ENVIRONMENT_SERVICE_URL}/api/v1/weather/current",
                params={"lat": latitude, "lon": longitude, "fetch_new": "true"},
            )
            weather_response.raise_for_status()
            weather = weather_response.json()
            air_response = await client.get(
                f"{settings.ENVIRONMENT_SERVICE_URL}/api/v1/air-quality/location",
                params={"lat": latitude, "lon": longitude, "radius": 10, "limit": 5},
            )
            air = air_response.json() if air_response.status_code == 200 else {}

        campus_results.append({
            "school": properties["name"],
            "city_id": matched_city_id,
            "latitude": latitude,
            "longitude": longitude,
            "ward": ward,
            "ward_geometry": ward_geometry,
            "weather": weather,
            "air_quality": air,
        })

    return {
        "campuses": campus_results,
        "school": campus_results[0]["school"] if len(campus_results) == 1 else "Nhiều cơ sở",
        "city_id": campus_results[0]["city_id"],
        "latitude": campus_results[0]["latitude"],
        "longitude": campus_results[0]["longitude"],
        "ward": campus_results[0]["ward"],
        "ward_geometry": campus_results[0]["ward_geometry"],
        "weather": campus_results[0]["weather"],
        "air_quality": campus_results[0]["air_quality"],
    }


def strip_diacritics(value: str) -> str:
    return (
        re.sub(r"[àáạảãâầấậẩẫăằắặẳẵ]", "a", value.lower())
        .replace("đ", "d")
        .replace("Đ", "d")
        .replace("è", "e").replace("é", "e").replace("ẹ", "e").replace("ẻ", "e").replace("ẽ", "e")
        .replace("ê", "e").replace("ề", "e").replace("ế", "e").replace("ệ", "e").replace("ể", "e").replace("ễ", "e")
        .replace("ì", "i").replace("í", "i").replace("ị", "i").replace("ỉ", "i").replace("ĩ", "i")
        .replace("ò", "o").replace("ó", "o").replace("ọ", "o").replace("ỏ", "o").replace("õ", "o")
        .replace("ô", "o").replace("ồ", "o").replace("ố", "o").replace("ộ", "o").replace("ổ", "o").replace("ỗ", "o")
        .replace("ơ", "o").replace("ờ", "o").replace("ớ", "o").replace("ợ", "o").replace("ở", "o").replace("ỡ", "o")
        .replace("ù", "u").replace("ú", "u").replace("ụ", "u").replace("ủ", "u").replace("ũ", "u")
        .replace("ư", "u").replace("ừ", "u").replace("ứ", "u").replace("ự", "u").replace("ử", "u").replace("ữ", "u")
        .replace("ỳ", "y").replace("ý", "y").replace("ỵ", "y").replace("ỷ", "y").replace("ỹ", "y")
    )


def resolve_intent(message: str) -> Literal["weather", "forecast", "air_quality", "heat", "all_cities", "incidents", "ward", "school", "list_schools", "general"]:
    text = strip_diacritics(message)
    if any(word in text for word in ("lo trinh", "duong di", "cach di", "di den", "di toi")):
        if any(word in text for word in ("truong", "school", "campus", "cao dang", "dai hoc")):
            return "school"
    if "duy tan" in text and any(address in text for address in (
        "hoa khanh nam", "254 nguyen van linh", "137 nguyen van linh", "nguyen van linh"
    )):
        return "school"
    if any(word in text for word in (
        "liet ke", "danh sach", "bao nhieu truong", "tat ca truong",
        "cac truong dai hoc", "cac cao dang", "cac truong cao dang",
        "trong danh muc dia diem",
    )) and any(word in text for word in ("truong", "cao dang", "dai hoc", "co so", "campus")):
        return "list_schools"
    if any(word in text for word in ("ngap", "un tac", "su co", "doan duong", "tuyen duong", "ket xe", "xe ket", "keo dai", "tac duong", "traffic", "flood")):
        if any(word in text for word in ("truong", "school", "campus", "cao dang", "dai hoc")):
            return "school"
        return "incidents"
    if any(word in text for word in ("truong", "school", "campus", "cao dang", "dai hoc")):
        return "school"
    if any(word in text for word in ("phuong", "xa", "dac khu", "quan")):
        return "ward"
    if any(word in text for word in ("ca 3 thanh pho", "ba thanh pho", "tat ca thanh pho", "3 thanh pho", "ca ba", "ha noi va da nang", "ha noi da nang tp", "cac khu vuc", "khu vuc o")):
        return "all_cities"
    if any(word in text for word in ("nong", "heat", "nhiet do cao", "nang nong", "chiu nong")):
        return "heat"
    if any(word in text for word in ("du bao", "ngay mai", "tuan toi", "bao nhieu gio", "forecast")):
        return "forecast"
    if any(word in text for word in ("mua", "troi", "nhiet", "gio", "do am", "thoi tiet", "weather")):
        return "weather"
    if any(word in text for word in ("aqi", "khong khi", "pm2", "pm10", "bui", "o nhiem")):
        return "air_quality"
    return "general"


def resolve_flood_scope(message: str, classification: dict) -> str:
    scope = classification.get("scope")
    if scope in {"current", "baseline"}:
        return scope

    text = strip_diacritics(message)
    if any(word in text for word in (
        "khu vuc nao hay ngap",
        "cho nao hay ngap",
        "hay ngap",
        "hay bi ngap",
        "danh muc ngap",
        "nguy co ngap",
        "nhung cho thuong ngap",
        "khu vuc ngap lut",
        "noi nao hay ngap",
    )):
        return "baseline"
    if any(word in text for word in (
        "hien tai", "hien nay", "dang ngap", "hom nay", "luc nay",
        "bay gio", "tinh trang hien tai", "co ngap khong",
    )):
        return "current"
    return "current"


def parse_report_time(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed
    except (TypeError, ValueError):
        return None


def filter_flood_incidents(items: list[dict], scope: str) -> list[dict]:
    now = datetime.now(timezone.utc)
    filtered = []
    for item in items:
        record_type = item.get("record_type", "confirmed_report")
        title = str(item.get("title", "")).lower()
        if record_type == "baseline_risk" or "nguy cơ ngập" in title:
            is_baseline = True
        else:
            is_baseline = False

        if scope == "baseline":
            if is_baseline:
                filtered.append(item)
            continue

        if is_baseline:
            continue
        report_time = parse_report_time(
            item.get("flood_confirmed_at") or item.get("created_at")
        )
        if report_time and now - report_time.astimezone(timezone.utc) <= timedelta(hours=24):
            filtered.append(item)
    return filtered


def point_in_ring(longitude: float, latitude: float, ring: list[list[float]]) -> bool:
    inside = False
    for index in range(len(ring)):
        start = ring[index]
        end = ring[(index + 1) % len(ring)]
        if (start[1] > latitude) != (end[1] > latitude):
            crossing_x = (end[0] - start[0]) * (latitude - start[1]) / (end[1] - start[1]) + start[0]
            if longitude < crossing_x:
                inside = not inside
    return inside


def point_in_geometry(longitude: float, latitude: float, geometry: dict | None) -> bool:
    if not geometry:
        return False
    geometry_type = geometry.get("type")
    coordinates = geometry.get("coordinates")
    if geometry_type == "Polygon":
        return point_in_ring(longitude, latitude, coordinates[0])
    if geometry_type == "MultiPolygon":
        return any(
            point_in_ring(longitude, latitude, polygon[0])
            for polygon in coordinates
        )
    return False


def aqi_warning(aqi) -> str:
    try:
        value = float(aqi)
    except (TypeError, ValueError):
        return "Chưa có dữ liệu AQI."
    if value <= 50:
        return "AQI tốt"
    if value <= 100:
        return "AQI trung bình"
    if value <= 150:
        return "AQI nhóm nhạy cảm cần thận trọng"
    if value <= 200:
        return "AQI xấu"
    if value <= 300:
        return "AQI rất xấu"
    return "AQI nguy hại"


def temperature_warning(temperature) -> str:
    try:
        value = float(temperature)
    except (TypeError, ValueError):
        return "Chưa có dữ liệu nhiệt độ."
    if value >= 35:
        return "Cảnh báo nắng nóng nguy cơ cao"
    if value >= 32:
        return "Cảnh báo nắng nóng mức cao"
    return "Nhiệt độ bình thường"


async def fetch_weather(lat: float, lon: float, forecast: bool) -> dict:
    path = "/api/v1/weather/forecast" if forecast else "/api/v1/weather/current"
    params = {"lat": lat, "lon": lon}
    if not forecast:
        params["fetch_new"] = "true"
    async with httpx.AsyncClient(timeout=12.0) as client:
        response = await client.get(f"{settings.ENVIRONMENT_SERVICE_URL}{path}", params=params)
        response.raise_for_status()
        return response.json()


async def fetch_air_quality(lat: float, lon: float) -> dict:
    async with httpx.AsyncClient(timeout=12.0) as client:
        response = await client.get(
            f"{settings.ENVIRONMENT_SERVICE_URL}/api/v1/air-quality/location",
            params={"lat": lat, "lon": lon, "radius": 50, "limit": 10},
        )
        response.raise_for_status()
        return response.json()


async def fetch_traffic(city_id: str) -> dict:
    async with httpx.AsyncClient(timeout=12.0) as client:
        response = await client.get(
            f"{settings.WEB_APP_URL}/api/traffic",
            params={"city": city_id},
        )
        if response.status_code != 200:
            return {"configured": False, "items": []}
        return response.json()


async def fetch_route(origin: str, latitude: float, longitude: float) -> dict:
    async with httpx.AsyncClient(timeout=15.0) as client:
        try:
            response = await client.get(
                f"{settings.WEB_APP_URL}/api/traffic",
                params={
                    "from": origin,
                    "to_lat": str(latitude),
                    "to_lon": str(longitude),
                },
            )
            data = response.json()
        except Exception:
            data = {}

        if data.get("found"):
            data["origin_text"] = origin
            data["destination_coordinates"] = {"lat": latitude, "lon": longitude}
            return data

        normalized_origin = re.sub(
            r"\b(phường|xã|quận)\s+",
            "",
            origin,
            flags=re.IGNORECASE,
        ).replace("  ", " ").strip()
        geocode_queries = [
            f"{origin}, Đà Nẵng, Vietnam",
            f"{normalized_origin}, Đà Nẵng, Vietnam",
            f"{origin}, Thanh Khê, Đà Nẵng, Vietnam",
            f"{normalized_origin}, Thanh Khê, Đà Nẵng, Vietnam",
        ]

        geocoded = None
        for query in geocode_queries:
            try:
                geocode_response = await client.get(
                    "https://nominatim.openstreetmap.org/search",
                    params={
                        "q": query,
                        "format": "json",
                        "limit": 1,
                        "countrycodes": "vn",
                    },
                    headers={"User-Agent": "GreenEduMap/1.0"},
                )
                if geocode_response.status_code != 200:
                    continue
                results = geocode_response.json()
                if results:
                    geocoded = results[0]
                    break
            except Exception:
                continue

        if not geocoded:
            maps_url = (
                "https://www.google.com/maps/dir/?api=1"
                f"&origin={quote(origin)}"
                f"&destination={latitude},{longitude}"
            )
            return {
                "configured": True,
                "found": False,
                "origin_text": origin,
                "destination_coordinates": {"lat": latitude, "lon": longitude},
                "message": "Không tìm thấy điểm xuất phát.",
                "maps_url": maps_url,
            }

        try:
            origin_lat = float(geocoded["lat"])
            origin_lon = float(geocoded["lon"])
            route_response = await client.get(
                f"https://router.project-osrm.org/route/v1/driving/"
                f"{origin_lon},{origin_lat};{longitude},{latitude}"
                "?alternatives=false&steps=true&overview=full&geometries=geojson",
            )
            if route_response.status_code != 200:
                raise httpx.HTTPError("OSRM route request failed")
            route_data = route_response.json()
            route = (route_data.get("routes") or [None])[0]
            if not route:
                raise httpx.HTTPError("OSRM returned no route")

            instructions = []
            turn_names = {
                "left": "rẽ trái",
                "right": "rẽ phải",
                "slight left": "rẽ nhẹ sang trái",
                "slight right": "rẽ nhẹ sang phải",
                "sharp left": "rẽ gấp sang trái",
                "sharp right": "rẽ gấp sang phải",
                "straight": "đi thẳng",
                "uturn": "quay đầu",
            }
            for leg in route.get("legs", []):
                for step in leg.get("steps", []):
                    maneuver = step.get("maneuver") or {}
                    maneuver_type = maneuver.get("type") or "continue"
                    modifier = maneuver.get("modifier") or ""
                    action = "Tiếp tục"
                    if maneuver_type == "depart":
                        action = "Bắt đầu"
                    elif maneuver_type == "arrive":
                        action = "Điểm đến"
                    elif maneuver_type == "turn":
                        action = turn_names.get(modifier, "Rẽ").capitalize()
                    elif maneuver_type == "continue":
                        action = "Đi thẳng" if modifier in ("", "straight") else turn_names.get(modifier, "Tiếp tục").capitalize()
                    elif maneuver_type == "merge":
                        action = "Nhập làn"
                    elif maneuver_type == "fork":
                        action = "Chọn nhánh"
                    elif maneuver_type == "on ramp":
                        action = "Đi lên đường cao tốc"
                    elif maneuver_type == "off ramp":
                        action = "Đi ra khỏi đường cao tốc"
                    elif maneuver_type in ("roundabout", "rotary"):
                        action = "Đi vào vòng xoay"
                    elif maneuver_type == "end of road":
                        action = f"Đến ngã rẽ và {turn_names.get(modifier, 'tiếp tục')}"

                    road = step.get("name")
                    distance = step.get("distance")
                    distance_text = ""
                    if isinstance(distance, (int, float)):
                        distance_text = (
                            f" khoảng {distance / 1000:.1f} km"
                            if distance >= 1000
                            else f" khoảng {round(distance)} m"
                        )
                    instructions.append(
                        f"{action}{f' trên {road}' if road else ''}{distance_text}"
                    )

            maps_url = (
                "https://www.google.com/maps/dir/?api=1"
                f"&origin={quote(origin)}"
                f"&destination={latitude},{longitude}"
            )
            return {
                "configured": True,
                "found": True,
                "origin_text": origin,
                "origin": {
                    "address": geocoded.get("display_name"),
                    "lat": origin_lat,
                    "lon": origin_lon,
                },
                "destination": {"lat": latitude, "lon": longitude},
                "destination_coordinates": {"lat": latitude, "lon": longitude},
                "summary": {
                    "lengthInMeters": route.get("distance"),
                    "travelTimeInSeconds": route.get("duration"),
                },
                "instructions": instructions,
                "geometry": route.get("geometry"),
                "maps_url": maps_url,
            }
        except Exception:
            maps_url = (
                "https://www.google.com/maps/dir/?api=1"
                f"&origin={quote(origin)}"
                f"&destination={latitude},{longitude}"
            )
            return {
                "configured": True,
                "found": False,
                "origin_text": origin,
                "destination_coordinates": {"lat": latitude, "lon": longitude},
                "message": "Không thể lấy tuyến đường lúc này.",
                "maps_url": maps_url,
            }


def extract_route_origin(message: str) -> str:
    text = message.strip()
    match = re.search(r"(?:từ|tu|from)\s+(.+?)\s+(?:đến|den|to)\s+", text, flags=re.IGNORECASE)
    if match:
        return match.group(1).strip()
    return ""


async def fetch_school_list(city_id: str) -> list[dict]:
    async with httpx.AsyncClient(timeout=12.0) as client:
        response = await client.get(
            f"{settings.WEB_APP_URL}/data/cities/{city_id}.geojson"
        )
        response.raise_for_status()
        places = response.json()
    schools = []
    for feature in places.get("features", []):
        properties = feature.get("properties", {})
        if properties.get("kind") == "university":
            longitude, latitude = feature["geometry"]["coordinates"]
            schools.append({
                "name": properties.get("name", ""),
                "latitude": latitude,
                "longitude": longitude,
            })
    return sorted(
        (school for school in schools if school["name"]),
        key=lambda school: school["name"].lower(),
    )


async def fetch_public_incidents(lat: float, lon: float, category: str | None = None) -> dict:
    radius = 0.25
    params = {
        "west": lon - radius,
        "east": lon + radius,
        "south": lat - radius,
        "north": lat + radius,
    }
    if category:
        params["category"] = category
    async with httpx.AsyncClient(timeout=12.0) as client:
        response = await client.get(
            f"{settings.AUTH_SERVICE_URL}/api/v1/user-data/incidents/public",
            params=params,
        )
        response.raise_for_status()
        return response.json()


def strip_bilingual_headers(text: str) -> str:
    text = re.sub(
        r"(?im)^\s*(?:\*\*)?(?:Tiếng Việt|English)(?:\*\*)?:?\s*$",
        "",
        text,
    )
    return re.sub(r"\n{3,}", "\n\n", text).strip()


async def call_gemini(message: str, context: dict) -> str:
    if not settings.GEMINI_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="GreenBot chưa được cấu hình. Hãy đặt GEMINI_API_KEY.",
        )

    system = (
        "Bạn là GreenBot, trợ lý môi trường của GreenEduMap. "
        "Chỉ sử dụng dữ liệu trong mục CONTEXT. Không tự thêm số liệu, thời gian hoặc nguồn. "
        "Trả lời ngắn gọn bằng tiếng Việt. Nêu rõ đây là dữ liệu quan trắc hay dự báo. "
        "Luôn trả lời theo hai phần: phần tiếng Việt đặt trước, sau đó là phần tiếng Anh đặt dưới. "
        "Phần tiếng Anh phải rõ ràng, tự nhiên, dùng ngữ pháp chuẩn, từ vựng vừa phải và câu ngắn đến trung bình. "
        "Phần tiếng Anh phải trả lời đầy đủ như phần tiếng Việt: dịch tất cả số liệu, thời gian, địa điểm, mức độ cảnh báo và kết luận; không được thay bằng câu mô tả chung chung. "
        "Dịch chính xác ý nghĩa của phần tiếng Việt, không bổ sung dữ liệu hoặc kết luận mới. "
        "Không đặt tiêu đề 'Tiếng Việt:' hoặc 'English:' trước các phần nội dung. "
        "Nếu câu hỏi hoặc dữ liệu không liên quan, vẫn trả lời theo hai ngôn ngữ mà không thêm tiêu đề."
        "Diễn đạt tự nhiên, có thể dùng các cách hỏi khác nhau nhưng giữ đúng ý nghĩa dữ liệu. "
        "Khi nêu thời gian, viết theo định dạng dd/MM/yyyy HH:mm:ss. "
        "Không ghi ISO dạng 2026-12-13T18:20:12.106091. "
        "Nếu CONTEXT có flood_scope='current', chỉ nói tình trạng ngập/ưu tắc hiện tại từ báo cáo xác nhận thực tế; "
        "không liệt kê dữ liệu record_type='baseline_risk'. "
        "Nếu CONTEXT có flood_scope='baseline', chỉ liệt kê danh mục khu vực/nguy cơ ngập nền và ghi rõ đó là nguy cơ nền, không phải tình trạng đang ngập. "
        "Nếu CONTEXT không có dữ liệu phù hợp, nói rõ rằng chưa có dữ liệu."
        "Nếu CONTEXT có route, hãy trình bày lộ trình đi đến trường theo từng bước, kèm quãng đường và thời gian dự kiến. "
        "Nếu CONTEXT có traffic_items hoặc school_incidents, nêu rõ tuyến/đoạn đường đang ùn tắc hoặc ngập và tránh đưa ra tuyến thay thế nếu CONTEXT không cung cấp."
    )
    payload = {
        "system_instruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": f"Câu hỏi: {message}\n\nCONTEXT:\n{context}"}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 600},
    }
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.GEMINI_MODEL}:generateContent"
    )
    async with httpx.AsyncClient(timeout=30.0) as client:
        try:
            response = await client.post(url, params={"key": settings.GEMINI_API_KEY}, json=payload)
            response.raise_for_status()
        except httpx.TimeoutException as exc:
            raise HTTPException(
                status_code=504,
                detail="Gemini phản hồi quá chậm. Dữ liệu nội bộ vẫn có thể được dùng.",
            ) from exc
        except httpx.HTTPStatusError as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Gemini không thể xử lý yêu cầu ({exc.response.status_code}).",
            ) from exc
        body = response.json()

    for candidate in body.get("candidates", []):
        for part in candidate.get("content", {}).get("parts", []):
            if part.get("text"):
                return strip_bilingual_headers(part["text"])
    raise HTTPException(status_code=502, detail="Gemini không trả lời được.")


async def classify_request(message: str) -> dict:
    if not settings.GEMINI_API_KEY:
        return {}

    prompt = (
        "Phân tích câu hỏi tiếng Việt của người dùng thành JSON duy nhất, không markdown. "
        "Các intent hợp lệ: weather, forecast, air_quality, heat, all_cities, incidents, ward, school, list_schools, general. "
        "Trường city chỉ dùng da_nang, ha_noi, ho_chi_minh hoặc null. "
        "Trường ward là tên phường/xã nếu câu hỏi nêu rõ địa điểm, bỏ tiền tố Phường/Xã nếu có thể. "
        "Trường school là tên trường hoặc cơ sở cụ thể nếu câu hỏi nêu rõ; ví dụ 'Đại học Duy Tân', 'Hòa Khánh Nam', '254 Nguyễn Văn Linh'. "
        "Trường origin là điểm xuất phát nếu câu hỏi có dạng 'từ ... đến trường ...'; trường needs_route là true cho câu hỏi đường đi, lộ trình hoặc cách đi đến trường. "
        "Trường needs_flood và needs_traffic là true/false cho câu hỏi ngập và ùn tắc. "
        "Trường needs_weather, needs_air_quality và needs_forecast là true/false. "
        "Trường scope dùng 'current' hoặc 'baseline' cho câu ngập. "
        "incidents dùng cho ngập, ùn tắc, giao thông, sự cố, đoạn đường. "
        "ward dùng cho câu hỏi môi trường tại một phường/xã. "
        "school dùng cho câu hỏi thời tiết hoặc ngập tại một trường, trường đại học hoặc cao đẳng. "
        "Với incidents ngập, trường scope là 'baseline' cho câu hỏi 'khu vực nào hay ngập/danh mục/nguy cơ', "
        "còn là 'current' cho câu hỏi 'hiện tại/đang/hôm nay/có ngập không'. "
        "Không đoán số liệu. Chỉ phân loại ý định.\n"
        f"Câu hỏi: {message}"
    )
    payload = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0,
            "maxOutputTokens": 200,
            "responseMimeType": "application/json",
        },
    }
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.GEMINI_MODEL}:generateContent"
    )
    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            response = await client.post(
                url,
                params={"key": settings.GEMINI_API_KEY},
                json=payload,
            )
            response.raise_for_status()
        body = response.json()
        text = ""
        for candidate in body.get("candidates", []):
            for part in candidate.get("content", {}).get("parts", []):
                if part.get("text"):
                    text += part["text"]
        parsed = json.loads(text.strip().strip("`"))
        return parsed if isinstance(parsed, dict) else {}
    except (httpx.HTTPError, json.JSONDecodeError, ValueError):
        return {}


def format_english_fallback(city: str, intent: str, context: dict) -> str:
    data = context.get("data")

    if intent == "list_schools":
        schools = context.get("schools", [])
        if not schools:
            return f"No university or college was found in the data directory for {city}."
        lines = [f"List of universities and colleges in {city}:"]
        for index, school in enumerate(sorted(schools, key=lambda item: item["name"]), 1):
            lines.append(
                f"{index}. {school['name']} "
                f"({school['latitude']:.6f}, {school['longitude']:.6f})"
            )
        return "\n".join(lines)

    if intent == "all_cities":
        cities = context.get("cities", [])
        if not cities:
            return "Weather data for the three cities could not be retrieved."
        lines = ["Weather conditions in the three cities:"]
        for item in cities:
            payload = item.get("weather", {})
            nested_weather = payload.get("weather", {})
            description = nested_weather.get("description") or payload.get("weather_description")
            temperature = payload.get("temperature")
            humidity = payload.get("humidity")
            line = f"- {item['city']}: {description or 'no weather description'}, "
            line += f"temperature {temperature if temperature is not None else 'not available'}"
            if temperature is not None:
                line += "°C"
            line += f", humidity {humidity if humidity is not None else 'not available'}"
            if humidity is not None:
                line += "%"
            line += "."
            if temperature is not None:
                if temperature >= 35:
                    line += " High heat alert: very high risk."
                elif temperature >= 32:
                    line += " Heat alert."
            lines.append(line)
        return "\n".join(lines)

    if intent == "heat":
        payload = data if isinstance(data, dict) else {}
        temperature = payload.get("temperature")
        humidity = payload.get("humidity")
        if temperature is None:
            return f"No recent temperature reading is available for {city}."
        if temperature >= 35:
            level = "Very high heat alert"
        elif temperature >= 32:
            level = "High heat alert"
        else:
            level = "Normal temperature"
        return (
            f"{level} in {city}: temperature {temperature}°C"
            + (f", humidity {humidity}%." if humidity is not None else ".")
        )

    if intent == "incidents":
        incidents = data.get("items", []) if isinstance(data, dict) else []
        location_name = context.get("ward") or city
        scope = context.get("flood_scope", "current")
        if not incidents:
            if scope == "baseline":
                return f"No baseline flood-risk areas are listed for {location_name} in the current data."
            return f"No confirmed real-time flood reports are available near {location_name}."
        lines = (
            [f"Baseline flood-risk areas near {location_name}:"]
            if scope == "baseline"
            else [f"Verified real-time flood reports near {location_name}:"]
        )
        for item in incidents[:10]:
            category = item.get("category", "incident")
            title = item.get("title", "No title")
            severity = item.get("severity")
            location = f"{item.get('latitude')}, {item.get('longitude')}"
            lines.append(
                f"- {category}: {title}"
                + (f" — severity {severity}" if severity else "")
                + f" (coordinates {location})"
            )
        return "\n".join(lines)

    if intent == "school":
        if context.get("tool_error"):
            return context["tool_error"]
        campuses = data.get("campuses", []) if isinstance(data, dict) else []
        if not campuses:
            return "No school was found in the location directory."
        lines = []
        for campus in campuses[:20]:
            weather = campus.get("weather", {})
            nested = weather.get("weather", {})
            description = nested.get("description") or weather.get("weather_description")
            temperature = weather.get("temperature")
            humidity = weather.get("humidity")
            line = (
                f"- {campus['school']}: {description or 'no weather description'}, "
                f"temperature {temperature if temperature is not None else 'not available'}"
                f"{'°C' if temperature is not None else ''}, "
                f"humidity {humidity if humidity is not None else 'not available'}"
                f"{'%' if humidity is not None else ''}"
            )
            if campus.get("ward"):
                line += f", located in {campus['ward']}"
            air = campus.get("air_quality", {})
            records = air.get("data", []) if isinstance(air, dict) else []
            if records:
                latest_aqi = records[0].get("aqi")
                line += f". AQI: {latest_aqi if latest_aqi is not None else 'not available'}"
            else:
                line += ". AQI data is not available"
            line += "."
            lines.append(line)
        text = "\n".join(lines)
        incident_items = context.get("school_incidents", [])
        if incident_items:
            text += "\nRelated flood or incident warnings: " + "; ".join(
                item.get("flood_road") or item.get("title", "Incident")
                for item in incident_items[:5]
            ) + "."
        else:
            text += "\nNo confirmed real-time flood report is available near these locations."
        if context.get("traffic_asked"):
            if context.get("traffic_configured"):
                traffic_items = context.get("traffic_items", [])
                if traffic_items:
                    text += "\nTraffic congestion: " + "; ".join(
                        item.get("from") or item.get("title") or "Traffic incident"
                        for item in traffic_items[:5]
                    ) + "."
                else:
                    text += "\nNo traffic congestion has been confirmed by the traffic source."
            else:
                text += "\nThe traffic data source has not been configured."
        route = context.get("route")
        if route:
            if route.get("found"):
                summary = route.get("summary", {})
                length = summary.get("lengthInMeters")
                travel = summary.get("travelTimeInSeconds")
                route_details = []
                if length is not None:
                    route_details.append(f"distance {round(length / 1000, 1)} km")
                if travel is not None:
                    route_details.append(f"estimated travel time {round(travel / 60)} minutes")
                text += "\nRoute: " + (", ".join(route_details) + "." if route_details else "Route found.")
                instructions = route.get("instructions", [])
                if instructions:
                    text += "\nDirections:\n" + "\n".join(
                        f"{index}. {translate_route_instruction(instruction)}"
                        for index, instruction in enumerate(instructions[:20], 1)
                    )
            else:
                text += "\n" + (route.get("message") or "Route information is not available.")
                if route.get("maps_url"):
                    text += f"\nOpen directions: {route['maps_url']}"
        return text

    if intent == "ward":
        ward = data.get("ward") if isinstance(data, dict) else None
        weather = data.get("weather", {}) if isinstance(data, dict) else {}
        if not ward:
            return "The ward could not be found in the administrative directory."
        nested = weather.get("weather", {})
        description = nested.get("description") or weather.get("weather_description")
        temperature = weather.get("temperature")
        humidity = weather.get("humidity")
        result = (
            f"{ward}: {description or 'no weather description'}, "
            f"temperature {temperature if temperature is not None else 'not available'}"
            f"{'°C' if temperature is not None else ''}, "
            f"humidity {humidity if humidity is not None else 'not available'}"
            f"{'%' if humidity is not None else ''}"
        )
        if weather.get("observation_time"):
            result += f". Observation time: {format_observation_time(weather.get('observation_time'))}."
        else:
            result += "."
        return result

    if not data:
        return f"GreenEduMap does not currently have suitable data for {city}. Please try again later."

    if intent == "weather":
        weather = data.get("weather", {})
        description = weather.get("description") or data.get("weather_description")
        temperature = data.get("temperature")
        humidity = data.get("humidity")
        rain = data.get("rain_1h")
        observed = data.get("observation_time")
        details = []
        if description:
            details.append(description)
        if temperature is not None:
            details.append(f"temperature {temperature}°C")
        if humidity is not None:
            details.append(f"humidity {humidity}%")
        if rain is not None:
            details.append(f"1-hour rainfall {rain} mm")
        result = f"Weather conditions in {city}: " + (", ".join(details) + "." if details else "insufficient data.")
        if observed:
            result += f" Observation time: {format_observation_time(observed)}."
        return result

    if intent == "forecast":
        forecast = data.get("list", data if isinstance(data, list) else [])
        if isinstance(forecast, list) and forecast:
            first = forecast[0]
            weather = first.get("weather", [{}])[0] if isinstance(first, dict) else {}
            rain = first.get("rain", {}).get("3h") if isinstance(first, dict) else None
            description = weather.get("description") if weather else None
            return (
                f"The next forecast for {city}: "
                f"{description or 'no weather description'}"
                f"{f', approximately {rain} mm of rain' if rain is not None else ''}."
            )

    if intent == "air_quality":
        records = data.get("data", []) if isinstance(data, dict) else []
        if records:
            latest = records[0]
            values = []
            for key, label in (("aqi", "AQI"), ("pm25", "PM2.5"), ("pm10", "PM10")):
                if latest.get(key) is not None:
                    values.append(f"{label} {latest[key]}")
            measured = latest.get("measurement_date")
            return (
                f"Air quality near {city}: {', '.join(values) if values else 'no readings available'}."
                + (f" Measurement time: {format_observation_time(measured)}." if measured else "")
            )

    return f"Suitable data is not currently available to answer the question about {city}."


def format_bilingual_fallback(vietnamese: str, city: str, intent: str, context: dict) -> str:
    english = format_english_fallback(city, intent, context)
    return f"{vietnamese}\n\n{english}"


def format_data_fallback(message: str, city: str, intent: str, context: dict) -> str:
    data = context.get("data")
    if intent == "list_schools":
        schools = context.get("schools", []) if isinstance(context, dict) else []
        if not schools:
            return f"Không tìm thấy trường đại học hoặc cao đẳng trong danh mục dữ liệu của {city}."
        lines = [f"Danh sách trường đại học và cao đẳng tại {city}:"]
        for index, school in enumerate(school_data := sorted(schools, key=lambda item: item["name"]), 1):
            lines.append(
                f"{index}. {school['name']} "
                f"({school['latitude']:.6f}, {school['longitude']:.6f})"
            )
        return "\n".join(lines)
    if intent == "all_cities":
        cities = context.get("cities", [])
        if not cities:
            return "Hiện chưa lấy được dữ liệu thời tiết cho cả ba thành phố."
        lines = ["Tình hình ba thành phố:"]
        for item in cities:
            payload = item.get("weather", {})
            nested_weather = payload.get("weather", {})
            description = nested_weather.get("description") or payload.get("weather_description")
            temperature = payload.get("temperature")
            humidity = payload.get("humidity")
            warning = ""
            if temperature is not None:
                if temperature >= 35:
                    warning = " — cảnh báo nắng nóng nguy cơ cao"
                elif temperature >= 32:
                    warning = " — cảnh báo nắng nóng"
            line = f"- {item['city']}: "
            line += f"{translate_weather_description(description) if description else 'chưa có mô tả'}, nhiệt độ {temperature if temperature is not None else 'chưa có'}"
            if temperature is not None:
                line += "°C"
            line += f", độ ẩm {humidity if humidity is not None else 'chưa có'}"
            if humidity is not None:
                line += "%"
            line += f".{warning}"
            lines.append(line)
        return "\n".join(lines)

    if intent == "heat":
        payload = data if isinstance(data, dict) else {}
        temperature = payload.get("temperature")
        humidity = payload.get("humidity")
        if temperature is None:
            return f"Chưa có số liệu nhiệt độ mới cho {city}."
        if temperature >= 35:
            level = "Cảnh báo nắng nóng nguy cơ cao"
        elif temperature >= 32:
            level = "Cảnh báo nắng nóng mức cao"
        else:
            level = "Nhiệt độ ở mức bình thường"
        return (
            f"{level} tại {city}: nhiệt độ {temperature}°C"
            + (f", độ ẩm {humidity}%." if humidity is not None else ".")
        )

    if intent == "incidents":
        incidents = data.get("items", []) if isinstance(data, dict) else []
        location_name = context.get("ward") or city
        scope = context.get("flood_scope", "current")
        if not incidents:
            if scope == "baseline":
                return f"Hiện không có danh mục nguy cơ ngập nền cho {location_name} trong dữ liệu."
            return f"Hiện không có báo cáo ngập đã xác nhận trong tình trạng thời gian thực gần {location_name}."
        lines = (
            [f"Danh mục khu vực nguy cơ ngập nền gần {location_name}:"]
            if scope == "baseline"
            else [f"Báo cáo ngập thời gian thực đã duyệt gần {location_name}:"]
        )
        for item in incidents[:10]:
            category = item.get("category", "sự cố")
            title = item.get("title", "Không có tiêu đề")
            severity = item.get("severity")
            location = f"{item.get('latitude')}, {item.get('longitude')}"
            lines.append(
                f"- {category}: {title}"
                + (f" — mức {severity}" if severity else "")
                + f" (tọa độ {location})"
            )
        return "\n".join(lines)

    if intent == "school":
        if context.get("tool_error"):
            return context["tool_error"]
        campuses = data.get("campuses", []) if isinstance(data, dict) else []
        if not campuses:
            return "Không tìm thấy trường trong danh mục địa điểm."
        lines = []
        for campus in campuses[:20]:
            weather = campus.get("weather", {})
            nested = weather.get("weather", {})
            description = nested.get("description") or weather.get("weather_description")
            temperature = weather.get("temperature")
            humidity = weather.get("humidity")
            ward = campus.get("ward")
            line = (
                f"- {campus['school']}: "
                f"{translate_weather_description(description) if description else 'chưa có mô tả thời tiết'}, "
                f"nhiệt độ {temperature if temperature is not None else 'chưa có'}"
                f"{'°C' if temperature is not None else ''}, "
                f"độ ẩm {humidity if humidity is not None else 'chưa có'}"
                f"{'%' if humidity is not None else ''}"
            )
            if ward:
                line += f", thuộc {ward}"
            air = campus.get("air_quality", {})
            records = air.get("data", []) if isinstance(air, dict) else []
            if records:
                latest_aqi = records[0].get("aqi")
                line += f". {aqi_warning(latest_aqi)}"
                if latest_aqi is not None:
                    line += f" ({latest_aqi})"
            else:
                line += ". Chưa có dữ liệu AQI"
            line += f". {temperature_warning(temperature)}."
            lines.append(line)
        text = "\n".join(lines)
        incident_items = context.get("school_incidents", [])
        if incident_items:
            text += "\nCó cảnh báo ngập/sự cố liên quan: " + "; ".join(
                item.get("flood_road") or item.get("title", "Sự cố")
                for item in incident_items[:5]
            ) + "."
        else:
            text += "\nHiện không có báo cáo ngập thời gian thực xác nhận gần các cơ sở."
        if context.get("traffic_asked"):
            if context.get("traffic_configured"):
                traffic_items = context.get("traffic_items", [])
                if traffic_items:
                    text += "\nTình trạng ùn tắc: " + "; ".join(
                        item.get("from") or item.get("title") or "Sự cố giao thông"
                        for item in traffic_items[:5]
                    ) + "."
                else:
                    text += "\nHiện không có sự cố ùn tắc được nguồn giao thông xác nhận."
            else:
                text += "\nNguồn dữ liệu ùn tắc chưa được cấu hình."
        route = context.get("route")
        if route:
            if route.get("found"):
                summary = route.get("summary", {})
                length = summary.get("lengthInMeters")
                travel = summary.get("travelTimeInSeconds")
                route_details = []
                if length is not None:
                    route_details.append(f"quãng đường khoảng {round(length / 1000, 1)} km")
                if travel is not None:
                    route_details.append(f"thời gian đi dự kiến {round(travel / 60)} phút")
                text += "\nLộ trình: " + (", ".join(route_details) + "." if route_details else "Đã tìm thấy tuyến.")
                instructions = route.get("instructions", [])
                if instructions:
                    text += "\nHướng đi:\n" + "\n".join(
                        f"{index}. {instruction}"
                        for index, instruction in enumerate(instructions[:20], 1)
                    )
            else:
                text += "\n" + (route.get("message") or "Chưa có thông tin lộ trình.")
                if route.get("maps_url"):
                    text += f"\nMở bản đồ chỉ đường: {route['maps_url']}"
        return text

    if intent == "ward":
        ward = data.get("ward") if isinstance(data, dict) else None
        weather = data.get("weather", {}) if isinstance(data, dict) else {}
        if not ward:
            return "Không tìm thấy phường/xã trong danh mục hành chính."
        nested = weather.get("weather", {})
        description = nested.get("description") or weather.get("weather_description")
        temperature = weather.get("temperature")
        humidity = weather.get("humidity")
        return (
            f"{ward}: "
            f"{translate_weather_description(description) if description else 'chưa có mô tả'}, nhiệt độ "
            f"{temperature if temperature is not None else 'chưa có'}"
            f"{'°C' if temperature is not None else ''}, độ ẩm "
            f"{humidity if humidity is not None else 'chưa có'}"
            f"{'%' if humidity is not None else ''}"
            f"{'. Thời điểm quan trắc: ' + format_observation_time(weather.get('observation_time')) + '.' if weather.get('observation_time') else '.'}"
        )

    if not data:
        return f"Hiện GreenEduMap chưa lấy được dữ liệu phù hợp cho {city}. Vui lòng thử lại sau."

    if intent == "weather":
        weather = data.get("weather", {})
        description = weather.get("description") or data.get("weather_description")
        temperature = data.get("temperature")
        humidity = data.get("humidity")
        rain = data.get("rain_1h")
        observed = data.get("observation_time")
        parts = [f"Tình hình thời tiết tại {city}"]
        if description:
            parts.append(translate_weather_description(description))
        if temperature is not None:
            parts.append(f"nhiệt độ {temperature}°C")
        if humidity is not None:
            parts.append(f"độ ẩm {humidity}%")
        if rain is not None:
            parts.append(f"lượng mưa 1 giờ {rain} mm")
        result = ": " + ", ".join(parts[1:]) + "." if len(parts) > 1 else " chưa có đủ số liệu."
        if observed:
            result += f" Thời điểm quan trắc: {format_observation_time(observed)}."
        return parts[0] + result

    if intent == "forecast":
        forecast = data.get("list", data if isinstance(data, list) else [])
        if isinstance(forecast, list) and forecast:
            first = forecast[0]
            weather = first.get("weather", [{}])[0] if isinstance(first, dict) else {}
            rain = first.get("rain", {}).get("3h") if isinstance(first, dict) else None
            description = weather.get("description") if weather else None
            return (
                f"Dự báo gần nhất tại {city}: "
                f"{translate_weather_description(description) if description else 'chưa có mô tả thời tiết'}"
                f"{f' lượng mưa khoảng {rain} mm' if rain is not None else ''}."
            )

    if intent == "air_quality":
        records = data.get("data", []) if isinstance(data, dict) else []
        if records:
            latest = records[0]
            values = []
            for key, label in (("aqi", "AQI"), ("pm25", "PM2.5"), ("pm10", "PM10")):
                if latest.get(key) is not None:
                    values.append(f"{label} {latest[key]}")
            measured = latest.get("measurement_date")
            return (
                f"Chỉ số không khí gần {city}: {', '.join(values) if values else 'chưa có số liệu'}."
                + (f" Thời điểm đo: {format_observation_time(measured)}." if measured else "")
            )

    return f"Hiện chưa có dữ liệu phù hợp để trả lời câu hỏi về {city}."


@app.get("/health")
async def health():
    return {"status": "healthy", "gemini_configured": bool(settings.GEMINI_API_KEY)}


@app.post("/api/v1/ai/chat", response_model=ChatResponse)
async def chat(request: ChatRequest):
    classification = await classify_request(request.message)
    classified_intent = classification.get("intent")
    fallback_intent = resolve_intent(request.message)
    intent = classified_intent if classified_intent in {
        "weather", "forecast", "air_quality", "heat", "all_cities", "incidents", "ward", "school", "list_schools", "general"
    } else fallback_intent
    if classified_intent == "general" and fallback_intent != "general":
        intent = fallback_intent

    city_name, lat, lon = resolve_city(request.message, request.city)
    classified_city = classification.get("city")
    if classified_city == "ha_noi":
        city_name, lat, lon = "Hà Nội", 21.0278, 105.8342
    elif classified_city == "ho_chi_minh":
        city_name, lat, lon = "TP. Hồ Chí Minh", 10.7769, 106.7009
    elif classified_city == "da_nang":
        city_name, lat, lon = "Đà Nẵng", 16.0678, 108.2208

    ward_hint = classification.get("ward")
    ward_query = f"{request.message} {ward_hint}" if ward_hint else request.message
    school_hint = classification.get("school")
    school_query = f"{request.message} {school_hint}" if school_hint else request.message
    sources: list[dict] = []
    context: dict = {"city": city_name, "coordinates": {"lat": lat, "lon": lon}}

    try:
        if intent == "list_schools":
            classified_request_city = {
                "ha_noi": "Hà Nội",
                "ho_chi_minh": "TP. Hồ Chí Minh",
                "da_nang": "Đà Nẵng",
            }.get(classified_city)
            city_id = resolve_city_id(ward_query, request.city or classified_request_city)
            schools = await fetch_school_list(city_id)
            city_name = {
                "hanoi": "Hà Nội",
                "hcm": "TP. Hồ Chí Minh",
                "danang": "Đà Nẵng",
            }[city_id]
            context["tool"] = "school_directory"
            context["city"] = city_name
            context["schools"] = schools
            data = {"schools": schools}
            context["data"] = data
            sources.append({
                "name": "Danh mục trường/cao đẳng OSM",
                "city": city_name,
                "count": len(schools),
            })
        elif intent == "school":
            city_id = resolve_city_id(school_query, request.city)
            data = await fetch_school_weather(city_id, school_query)
            campuses = data["campuses"]
            lat = data["latitude"]
            lon = data["longitude"]
            city_name = {
                "hanoi": "Hà Nội",
                "hcm": "TP. Hồ Chí Minh",
                "danang": "Đà Nẵng",
            }[data["city_id"]]
            context["tool"] = "school_location_lookup"
            context["city"] = city_name
            context["coordinates"] = {"lat": lat, "lon": lon}
            context["ward"] = data.get("ward")
            context["data"] = data

            text = strip_diacritics(request.message)
            wants_flood = bool(classification.get("needs_flood")) or any(
                word in text for word in ("ngap", "flood")
            )
            wants_traffic = bool(classification.get("needs_traffic")) or any(
                word in text for word in ("un tac", "ket xe", "xe ket", "traffic")
            )
            wants_route = bool(classification.get("needs_route")) or any(
                word in text for word in ("tu ", "from ", "lo trinh", "duong di", "cach di", "di den", "di toi")
            )
            if wants_route:
                origin = classification.get("origin") or extract_route_origin(request.message)
                if origin:
                    route_data = await fetch_route(origin, lat, lon)
                    context["route"] = route_data
                else:
                    context["route"] = {
                        "configured": False,
                        "found": False,
                        "message": "Thiếu hoặc chưa xác định được điểm xuất phát.",
                    }
            else:
                context["route"] = None
            school_incidents = []
            if wants_flood:
                incident_data = await fetch_public_incidents(lat, lon, "flood")
                flood_scope = resolve_flood_scope(request.message, classification)
                items = incident_data.get("items", []) if isinstance(incident_data, dict) else []
                if wants_flood:
                    items = filter_flood_incidents(items, flood_scope)
                    if data.get("ward_geometry"):
                        items = [
                            item for item in items
                            if point_in_geometry(
                                float(item["longitude"]),
                                float(item["latitude"]),
                                data["ward_geometry"],
                            )
                        ]
                context["school_incidents"] = items
                context["flood_scope"] = flood_scope
                data["incidents"] = items
            else:
                context["school_incidents"] = []

            if wants_traffic:
                traffic_data = await fetch_traffic(data["city_id"])
                traffic_items = traffic_data.get("items", []) if traffic_data.get("configured") else []
                context["traffic_configured"] = traffic_data.get("configured", False)
                context["traffic_items"] = traffic_items[:20]
                context["traffic_asked"] = True
            else:
                context["traffic_asked"] = False

            sources.append({
                "name": "Danh mục trường OSM, OpenWeather và báo cáo công khai",
                "city": city_name,
                "school": data["school"],
                "ward": data.get("ward"),
                "coordinates": {"lat": lat, "lon": lon},
            })
        elif intent == "ward":
            classified_request_city = {
                "ha_noi": "Hà Nội",
                "ho_chi_minh": "TP. Hồ Chí Minh",
                "da_nang": "Đà Nẵng",
            }.get(classified_city)
            city_id = resolve_city_id(ward_query, request.city or classified_request_city)
            data = await fetch_ward_weather(city_id, ward_query)
            if data["city_id"] == "hanoi":
                city_name, lat, lon = "Hà Nội", 21.0278, 105.8342
            elif data["city_id"] == "hcm":
                city_name, lat, lon = "TP. Hồ Chí Minh", 10.7769, 106.7009
            else:
                city_name, lat, lon = "Đà Nẵng", 16.0678, 108.2208
            context["tool"] = "ward_administrative_lookup"
            context["city"] = city_name
            context["coordinates"] = {"lat": lat, "lon": lon}
            context["data"] = data
            sources.append({
                "name": "Danh mục phường/xã và OpenWeather",
                "city": city_name,
                "ward": data["ward"],
                "coordinates": data["anchor"],
            })
        elif intent == "all_cities":
            city_items = [
                ("Hà Nội", 21.0278, 105.8342),
                ("Đà Nẵng", 16.0678, 108.2208),
                ("TP. Hồ Chí Minh", 10.7769, 106.7009),
            ]
            weather_items = []
            for name, latitude, longitude in city_items:
                item = await fetch_weather(latitude, longitude, False)
                weather_items.append({"city": name, "weather": item})
                sources.append({
                    "name": "Dữ liệu thời tiết database/OpenWeather",
                    "city": name,
                    "coordinates": {"lat": latitude, "lon": longitude},
                })
            context["tool"] = "all_cities_current_weather"
            context["cities"] = weather_items
        elif intent in {"weather", "forecast", "heat"}:
            data = await fetch_weather(lat, lon, intent == "forecast")
            context["tool"] = "weather_forecast" if intent == "forecast" else "current_weather"
            context["data"] = data
            sources.append({
                "name": "OpenWeather" if intent == "forecast" else "Dữ liệu thời tiết database/OpenWeather",
                "city": city_name,
                "coordinates": {"lat": lat, "lon": lon},
            })
        elif intent == "incidents":
            text = strip_diacritics(request.message)
            category = "flood" if any(word in text for word in ("ngap", "flood")) else (
                "traffic" if any(word in text for word in ("un tac", "ket xe", "xe ket", "tac duong", "traffic")) else None
            )
            if ward_hint or any(word in text for word in ("phuong", "xa", "dac khu", "quan")):
                classified_request_city = {
                    "ha_noi": "Hà Nội",
                    "ho_chi_minh": "TP. Hồ Chí Minh",
                    "da_nang": "Đà Nẵng",
                }.get(classified_city)
                city_id = resolve_city_id(ward_query, request.city or classified_request_city)
                ward_data = await fetch_ward_weather(city_id, ward_query)
                lat = ward_data["anchor"]["lat"]
                lon = ward_data["anchor"]["lon"]
                context["ward"] = ward_data["ward"]
                context["ward_geometry"] = ward_data["geometry"]
                if ward_data["city_id"] == "hanoi":
                    city_name = "Hà Nội"
                elif ward_data["city_id"] == "hcm":
                    city_name = "TP. Hồ Chí Minh"
                else:
                    city_name = "Đà Nẵng"
                context["city"] = city_name
                context["coordinates"] = {"lat": lat, "lon": lon}
            else:
                try:
                    classified_request_city = {
                        "ha_noi": "Hà Nội",
                        "ho_chi_minh": "TP. Hồ Chí Minh",
                        "da_nang": "Đà Nẵng",
                    }.get(classified_city)
                    city_id = resolve_city_id(ward_query, request.city or classified_request_city)
                    ward_data = await fetch_ward_weather(city_id, ward_query)
                    lat = ward_data["anchor"]["lat"]
                    lon = ward_data["anchor"]["lon"]
                    context["ward"] = ward_data["ward"]
                    context["ward_geometry"] = ward_data["geometry"]
                    if ward_data["city_id"] == "hanoi":
                        city_name = "Hà Nội"
                    elif ward_data["city_id"] == "hcm":
                        city_name = "TP. Hồ Chí Minh"
                    else:
                        city_name = "Đà Nẵng"
                    context["city"] = city_name
                    context["coordinates"] = {"lat": lat, "lon": lon}
                except LookupError:
                    pass
            data = await fetch_public_incidents(lat, lon, category)
            flood_scope = resolve_flood_scope(request.message, classification) if category == "flood" else "current"
            if category == "flood" and isinstance(data, dict):
                items = filter_flood_incidents(data.get("items", []), flood_scope)
                if context.get("ward_geometry"):
                    items = [
                        item for item in items
                        if point_in_geometry(
                            float(item["longitude"]),
                            float(item["latitude"]),
                            context["ward_geometry"],
                        )
                    ]
                data["items"] = items
            context["tool"] = "approved_public_incidents"
            context["flood_scope"] = flood_scope
            context["data"] = data
            sources.append({
                "name": "Báo cáo cộng đồng đã duyệt",
                "city": city_name,
                "coordinates": {"lat": lat, "lon": lon},
            })
        elif intent == "air_quality":
            data = await fetch_air_quality(lat, lon)
            context["tool"] = "air_quality"
            context["data"] = data
            sources.append({"name": "OpenAQ/database chất lượng không khí", "city": city_name})
    except httpx.HTTPStatusError as exc:
        context["tool_error"] = exc.response.text
    except LookupError as exc:
        context["tool_error"] = str(exc)

    try:
        reply = await call_gemini(request.message, normalize_context_times(context))
    except HTTPException:
        reply = format_data_fallback(request.message, city_name, intent, context)
        reply = format_bilingual_fallback(reply, city_name, intent, context)
    return ChatResponse(
        reply=reply,
        city=city_name,
        intent=intent,
        sources=sources,
        route=context.get("route"),
    )
