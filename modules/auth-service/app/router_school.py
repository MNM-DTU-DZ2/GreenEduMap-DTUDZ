from datetime import datetime, timezone
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import Column, DateTime, ForeignKey, String, select
from sqlalchemy.dialects.postgresql import JSONB, UUID as PgUUID
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import Base, get_db
from app.dependencies import require_role
from app.models import User

router = APIRouter(prefix="/api/v1/user-data", tags=["School"])
School = Annotated[User, Depends(require_role("school"))]
Database = Annotated[AsyncSession, Depends(get_db)]


class SchoolItem(Base):
    __tablename__ = "school_items"
    id = Column(PgUUID(as_uuid=True), primary_key=True, default=uuid4)
    owner = Column(PgUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    payload = Column(JSONB, nullable=False)
    updated = Column(DateTime(timezone=True), nullable=False)


class Entry(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    id: UUID | None = None
    kind: Literal["activity", "course"]
    title: str = Field(min_length=3, max_length=120)
    description: str = Field(min_length=5, max_length=2000)
    status: Literal["planned", "indoor", "postponed", "done", "cancelled", "draft", "published"]
    campus: str = Field(default="", max_length=180)
    starts: datetime | None = None
    lessons: list[Annotated[str, Field(min_length=3, max_length=4000)]] = Field(default_factory=list, max_length=30)

    @model_validator(mode="after")
    def validate_kind(self):
        if self.kind == "activity":
            if not self.campus or not self.starts or not self.starts.tzinfo or self.status in {"draft", "published"} or self.lessons:
                raise ValueError("Invalid activity")
        elif self.status not in {"draft", "published"} or not self.lessons:
            raise ValueError("Invalid course")
        return self


def serialize(row):
    return {**row.payload, "id": str(row.id), "updated": row.updated.isoformat()}


@router.get("/school")
async def school_entries(user: School, db: Database):
    rows = await db.scalars(select(SchoolItem).where(SchoolItem.owner == user.id).order_by(SchoolItem.updated.desc()))
    return [serialize(row) for row in rows]


@router.post("/school")
async def save_entry(entry: Entry, user: School, db: Database):
    if entry.id:
        row = await db.scalar(select(SchoolItem).where(SchoolItem.id == entry.id, SchoolItem.owner == user.id).with_for_update())
        if not row or row.payload["kind"] != entry.kind:
            raise HTTPException(404, "Không tìm thấy mục này.")
    else:
        row = SchoolItem(owner=user.id)
        db.add(row)
    row.payload = entry.model_dump(mode="json", exclude={"id"})
    row.updated = datetime.now(timezone.utc)
    await db.commit()
    return serialize(row)


@router.get("/published-courses")
async def published_courses(db: Database):
    query = select(SchoolItem).join(User, User.id == SchoolItem.owner).where(
        User.is_active.is_(True), User.role == "school", SchoolItem.payload["kind"].astext == "course",
        SchoolItem.payload["status"].astext == "published").order_by(SchoolItem.updated.desc())
    return [serialize(row) for row in await db.scalars(query)]
