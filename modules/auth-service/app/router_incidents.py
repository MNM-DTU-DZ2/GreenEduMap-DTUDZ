from datetime import datetime, timezone
import base64
import binascii
from io import BytesIO
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from PIL import Image, ImageOps
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import Text, cast, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.dependencies import get_current_active_user, require_role
from app.models import AdminAuditEvent, IncidentNotification, User
from app.models_user_data import UserContribution

router = APIRouter(prefix="/api/v1/user-data/incidents", tags=["Incidents"])
INCIDENT_TYPE = "incident_report"
CATEGORIES = Literal["rain", "flood", "waste", "pollution", "infrastructure", "traffic", "other"]
SEVERITIES = Literal["low", "moderate", "high", "critical"]
incident_rows = select(UserContribution).where(UserContribution.type == INCIDENT_TYPE)
incident_list = select(
    UserContribution.id, UserContribution.title, UserContribution.latitude, UserContribution.longitude,
    UserContribution.created_at, UserContribution.updated_at, UserContribution.description,
    UserContribution.status, UserContribution.reviewed_at,
    UserContribution.data.op("-")(cast("photo", Text)).label("data"),
).where(UserContribution.type == INCIDENT_TYPE)


class IncidentInput(BaseModel):
    id: UUID
    category: CATEGORIES
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=100)]
    description: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=1200)]
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    accuracy: float | None = Field(None, gt=0, le=1000, allow_inf_nan=False)
    location_source: Literal["gps", "manual"] = "gps"
    severity: SEVERITIES | None = None
    photo: str | None = Field(None, max_length=900_000)


class Decision(BaseModel):
    status: Literal["approved", "rejected", "archived", "reconfirmed"]
    reason: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""
    severity: SEVERITIES | None = None
    publish_photo: bool = False
    flood_road: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)] | None = None


def prepare_photo(encoded: str | None):
    if encoded is None:
        return None
    try:
        contents = base64.b64decode(encoded, validate=True)
        with Image.open(BytesIO(contents), formats=["JPEG", "PNG", "WEBP"]) as image:
            if image.width * image.height > 12_000_000:
                raise ValueError("too many pixels")
            clean = ImageOps.exif_transpose(image).convert("RGB")
            clean.thumbnail((1200, 1200))
            output = BytesIO()
            clean.save(output, format="JPEG", quality=77)
        return base64.b64encode(output.getvalue()).decode("ascii")
    except (OSError, ValueError, binascii.Error, Image.DecompressionBombError):
        raise HTTPException(422, "Ảnh chưa hợp lệ. Hãy chọn ảnh JPEG, PNG hoặc WebP nhỏ hơn.")


def timestamp(value):
    if value is None:
        return None
    return value.replace(tzinfo=value.tzinfo or timezone.utc).isoformat()


def public_incident(row):
    flood = row.data["category"] == "flood"
    return dict(id=str(row.id), category=row.data["category"], title=row.title,
                latitude=float(row.latitude), longitude=float(row.longitude),
                severity=row.data.get("severity"), has_photo=bool(row.data.get("publish_photo")),
                created_at=timestamp(row.created_at), flood_road=row.data.get("flood_road"),
                flood_confirmed_at=timestamp(row.reviewed_at) if flood and row.status == "approved" else None,
                flood_accuracy=row.data.get("accuracy") if flood else None)


def private_incident(row):
    return dict(public_incident(row), description=row.description, has_photo=bool(row.data.get("has_photo")),
                status=row.status, accuracy=row.data["accuracy"], location_source=row.data.get("location_source", "gps"),
                reason=row.data.get("reason"), reviewed_at=timestamp(row.reviewed_at),
                flood_confirmation_note=row.data.get("flood_confirmation_note"))


@router.post("", status_code=201)
async def submit_report(report: IncidentInput, user: Annotated[User, Depends(get_current_active_user)],
                        db: AsyncSession = Depends(get_db)):
    manual = report.location_source == "manual"
    if manual != (report.accuracy is None) or (report.latitude == 0 and report.longitude == 0):
        raise HTTPException(422, "Tọa độ hoặc nguồn vị trí không hợp lệ.")
    if not manual and report.accuracy > 30:
        raise HTTPException(422, "Sai số GPS vượt 30 m. Hãy đo lại hoặc chọn điểm trên bản đồ.")
    photo = prepare_photo(report.photo)
    statement = insert(UserContribution).values(
        id=report.id, user_id=user.id, type=INCIDENT_TYPE, status="pending", is_public=False,
        title=report.title, description=report.description, latitude=report.latitude,
        longitude=report.longitude,
        location=f"SRID=4326;POINT({report.longitude} {report.latitude})",
        data={"category": report.category, "accuracy": report.accuracy, "location_source": report.location_source,
              "severity": report.severity, "photo": photo, "has_photo": bool(photo)},
    ).on_conflict_do_nothing(index_elements=[UserContribution.id])
    await db.execute(statement)
    result = await db.execute(incident_rows.where(UserContribution.id == report.id, UserContribution.user_id == user.id))
    row = result.scalar_one_or_none()
    if row is None:
        raise HTTPException(409, "Mã báo cáo đã được sử dụng.")
    if abs(float(row.latitude)-report.latitude)>0.000001 or abs(float(row.longitude)-report.longitude)>0.000001:
        raise HTTPException(409, "Mã báo cáo đã gắn với vị trí khác. Kiểm tra lịch sử trước khi gửi lại.")
    response = private_incident(row)
    await db.commit()
    return response


@router.get("/mine")
async def my_reports(user: Annotated[User, Depends(get_current_active_user)], db: AsyncSession = Depends(get_db),
                     offset: int = Query(0, ge=0)):
    result = await db.execute(incident_list.where(UserContribution.user_id == user.id)
                              .order_by(UserContribution.created_at.desc(), UserContribution.id).offset(offset).limit(51))
    rows = result.all()
    return {"items": [private_incident(row) for row in rows[:50]], "has_more": len(rows) > 50}


@router.get("/notifications")
async def my_notifications(user: Annotated[User, Depends(get_current_active_user)],
                           db: AsyncSession = Depends(get_db), offset: int = Query(0, ge=0),
                           limit: int = Query(30, ge=1, le=50)):
    notification = IncidentNotification
    owned = notification.user_id == user.id
    rows = (await db.scalars(select(notification).where(owned)
                            .order_by(notification.created_at.desc(), notification.id.desc())
                            .offset(offset).limit(limit + 1))).all()
    unread = await db.scalar(select(func.count()).select_from(notification)
                             .where(owned, notification.read_at.is_(None)))
    return {
        "items": [dict(id=str(row.id), report_id=str(row.report_id), title=row.title, status=row.status,
                       reason=row.reason, created_at=timestamp(row.created_at), read_at=timestamp(row.read_at))
                  for row in rows[:limit]],
        "has_more": len(rows) > limit,
        "unread": unread,
    }


@router.patch("/notifications/{notification_id}/read")
async def read_notification(notification_id: UUID, user: Annotated[User, Depends(get_current_active_user)],
                            db: AsyncSession = Depends(get_db)):
    notification = IncidentNotification
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    read_at = await db.scalar(update(notification)
                              .where(notification.id == notification_id, notification.user_id == user.id)
                              .values(read_at=func.coalesce(notification.read_at, now))
                              .returning(notification.read_at))
    if read_at is None:
        raise HTTPException(404, "Không tìm thấy thông báo.")
    await db.commit()
    return {"read_at": timestamp(read_at)}


@router.get("/public")
async def public_reports(db: AsyncSession = Depends(get_db),
                         category: CATEGORIES | None = None,
                         west: float = Query(-180, ge=-180, le=180), east: float = Query(180, ge=-180, le=180),
                         south: float = Query(-90, ge=-90, le=90), north: float = Query(90, ge=-90, le=90)):
    query = incident_list.where(
        UserContribution.status == "approved", UserContribution.is_public.is_(True),
        UserContribution.latitude.between(south, north), UserContribution.longitude.between(west, east),
    )
    if category:
        query = query.where(UserContribution.data["category"].astext == category)
    result = await db.execute(query.order_by(func.coalesce(UserContribution.reviewed_at, UserContribution.created_at).desc(),
                                             UserContribution.id.desc()).limit(500))
    return {"items": [public_incident(row) for row in result]}


@router.get("/moderation")
async def moderation_queue(admin: Annotated[User, Depends(require_role("admin"))],
                           db: AsyncSession = Depends(get_db),
                           status: Literal["pending", "approved", "rejected", "archived"] = "pending",
                           category: CATEGORIES | None = None,
                           offset: int = Query(0, ge=0)):
    query = incident_list.where(UserContribution.status == status)
    if category:
        query = query.where(UserContribution.data["category"].astext == category)
    result = await db.execute(query
                              .order_by(UserContribution.created_at.desc(), UserContribution.id).offset(offset).limit(51))
    rows = result.all()
    return {"items": [private_incident(row) for row in rows[:50]], "has_more": len(rows) > 50}


@router.patch("/moderation/{report_id}")
async def moderate_report(report_id: UUID, decision: Decision,
                          admin: Annotated[User, Depends(require_role("admin"))],
                          db: AsyncSession = Depends(get_db)):
    if decision.status in {"rejected", "archived", "reconfirmed"} and not decision.reason:
        raise HTTPException(422, "Vui lòng nhập lý do.")
    row = await db.scalar(incident_rows.where(UserContribution.id == report_id).with_for_update())
    if row is None:
        raise HTTPException(404, "Không tìm thấy báo cáo.")
    if decision.status == "reconfirmed":
        if row.status != "approved" or not row.is_public or row.data["category"] != "flood":
            raise HTTPException(409, "Chỉ xác nhận lại báo cáo ngập đã công khai.")
        if decision.flood_road and (row.data.get("accuracy") is None or row.data["accuracy"] > 60):
            raise HTTPException(422, "Thiếu GPS hoặc sai số vượt 60 m. Chưa đủ để xác nhận tên đường.")
        row.reviewed_by = admin.id
        row.reviewed_at = datetime.now(timezone.utc).replace(tzinfo=None)
        row.data = {**row.data, "flood_confirmation_note": decision.reason,
                    "severity": decision.severity or row.data.get("severity")}
        if decision.flood_road:
            row.data["flood_road"] = decision.flood_road
        db.add(AdminAuditEvent(action="flood_reconfirmed", actor_id=admin.id, target_id=row.id, created_at=row.reviewed_at))
        result = private_incident(row)
        await db.commit()
        return result
    if row.status == "archived" or (decision.status != "archived" and row.status != "pending"):
        raise HTTPException(409, "Báo cáo đã được xử lý.")
    if decision.flood_road:
        if decision.status != "approved" or row.data["category"] != "flood":
            raise HTTPException(422, "Chỉ xác nhận tên đường khi duyệt báo cáo ngập.")
        if (row.data.get("accuracy") is None or row.data["accuracy"] > 60):
            raise HTTPException(422, "Thiếu GPS hoặc sai số vượt 60 m. Có thể duyệt cảnh báo điểm nhưng chưa đủ để đánh dấu đường.")
    row.status = decision.status
    row.is_public = decision.status == "approved"
    row.reviewed_by = admin.id
    row.reviewed_at = datetime.now(timezone.utc).replace(tzinfo=None)
    row.data = {**row.data, "reason": decision.reason or None,
                "severity": decision.severity or row.data.get("severity"),
                "publish_photo": decision.status == "approved" and decision.publish_photo and bool(row.data.get("photo"))}
    if decision.flood_road:
        row.data["flood_road"] = decision.flood_road
    db.add(IncidentNotification(report_id=row.id, user_id=row.user_id, title=row.title,
                                status=row.status, reason=decision.reason or None, created_at=row.reviewed_at))
    db.add(AdminAuditEvent(action=row.status, actor_id=admin.id, target_id=row.id, created_at=row.reviewed_at))
    result = private_incident(row)
    await db.commit()
    return result


@router.get("/moderation/{report_id}")
async def moderation_detail(report_id: UUID, admin: Annotated[User, Depends(require_role("admin"))],
                            db: AsyncSession = Depends(get_db)):
    row = (await db.execute(incident_list.where(UserContribution.id == report_id))).one_or_none()
    if row is None:
        raise HTTPException(404, "Không tìm thấy báo cáo.")
    return private_incident(row)


async def photo_response(db, report_id, public):
    query = incident_rows.where(UserContribution.id == report_id)
    if public:
        query = query.where(UserContribution.status == "approved", UserContribution.is_public.is_(True))
    row = await db.scalar(query)
    if row is None or not row.data.get("photo") or (public and not row.data.get("publish_photo")):
        raise HTTPException(404, "Không tìm thấy ảnh.")
    return Response(base64.b64decode(row.data["photo"]), media_type="image/jpeg",
                    headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})


@router.get("/public/{report_id}/photo")
async def public_photo(report_id: UUID, db: AsyncSession = Depends(get_db)):
    return await photo_response(db, report_id, True)


@router.get("/moderation/{report_id}/photo")
async def moderation_photo(report_id: UUID, admin: Annotated[User, Depends(require_role("admin"))],
                           db: AsyncSession = Depends(get_db)):
    return await photo_response(db, report_id, False)
