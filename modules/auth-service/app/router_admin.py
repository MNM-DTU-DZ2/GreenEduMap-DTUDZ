from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import cast, func, literal, or_, select, union_all
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.dependencies import require_role
from app.models import AdminAuditEvent, User
from app.models_user_data import UserContribution
from app.router_incidents import INCIDENT_TYPE, timestamp
from app.schemas import UserRole

router = APIRouter(prefix="/api/v1/user-data/admin", tags=["Admin"],
                   dependencies=[Depends(require_role("admin"))])
Database = Annotated[AsyncSession, Depends(get_db)]
AuditAction = Literal["register", "login", "report", "approved", "rejected", "archived", "flood_reconfirmed"]
reports = UserContribution.type == INCIDENT_TYPE


@router.get("/overview")
async def overview(db: Database):
    roles = (await db.execute(select(User.role, func.count()).group_by(User.role))).all()
    active = await db.scalar(select(func.count()).select_from(User).where(User.is_active.is_(True)))
    statuses = (await db.execute(select(UserContribution.status, func.count())
                                 .where(reports).group_by(UserContribution.status))).all()
    recent = (await db.execute(select(UserContribution.id, UserContribution.title, UserContribution.status,
                                      UserContribution.created_at).where(reports)
                               .order_by(UserContribution.created_at.desc(), UserContribution.id.desc()).limit(8))).all()
    return {"roles": dict(roles), "active_users": active, "incident_statuses": dict(statuses),
            "recent_incidents": [dict(id=str(row.id), title=row.title, status=row.status,
                                      created_at=timestamp(row.created_at)) for row in recent]}


@router.get("/users")
async def users(db: Database, role: UserRole | None = None, active: bool | None = None,
                q: str = Query("", max_length=100), offset: int = Query(0, ge=0),
                limit: int = Query(25, ge=1, le=100)):
    query = select(User.id, User.username, User.full_name, User.email, User.phone, User.role, User.is_active,
                   User.created_at, User.last_login)
    if role is not None:
        query = query.where(User.role == role.value)
    if active is not None:
        query = query.where(User.is_active.is_(active))
    if q.strip():
        query = query.where(or_(*(field.icontains(q.strip(), autoescape=True)
                                  for field in (User.full_name, User.email, User.username, User.phone))))
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    rows = (await db.execute(query.order_by(User.created_at.desc(), User.id.desc()).offset(offset).limit(limit))).all()
    return {"total": total, "items": [dict(row._mapping, id=str(row.id), created_at=timestamp(row.created_at),
                                          last_login=timestamp(row.last_login)) for row in rows]}


# Registration and report submission timestamps are already stored with the records.
timeline = union_all(
    select(User.id.label("id"), literal("register").label("action"), User.id.label("actor_id"),
           cast(None, UUID(as_uuid=True)).label("target_id"), User.created_at.label("created_at")),
    select(UserContribution.id, literal("report"), UserContribution.user_id,
           UserContribution.id, UserContribution.created_at).where(reports),
    select(AdminAuditEvent.id, AdminAuditEvent.action, AdminAuditEvent.actor_id,
           AdminAuditEvent.target_id, AdminAuditEvent.created_at),
).subquery()


@router.get("/logs")
async def logs(db: Database, action: AuditAction | None = None, offset: int = Query(0, ge=0),
               limit: int = Query(25, ge=1, le=100)):
    query = select(timeline, User.username, UserContribution.title).select_from(timeline)
    query = query.outerjoin(User, User.id == timeline.c.actor_id)
    query = query.outerjoin(UserContribution, UserContribution.id == timeline.c.target_id)
    if action is not None:
        query = query.where(timeline.c.action == action)
    rows = (await db.execute(query.order_by(timeline.c.created_at.desc(), timeline.c.id.desc(), timeline.c.action)
                             .offset(offset).limit(limit + 1))).all()
    return {"has_more": len(rows) > limit,
            "items": [dict(id=f"{row.action}:{row.id}", action=row.action, actor=row.username, title=row.title,
                           target_id=str(row.target_id) if row.target_id else None, created_at=timestamp(row.created_at))
                      for row in rows[:limit]]}
