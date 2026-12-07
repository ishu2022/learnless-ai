"""Central Notes Library endpoint: all summaries and notes owned by the user."""

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.dependencies import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.summary import VideoSummaryRead
from app.services import summary_service

router = APIRouter(prefix="/notes", tags=["notes"])


@router.get("", response_model=list[VideoSummaryRead])
async def list_my_notes(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[VideoSummaryRead]:
    """List all generated summaries and notes across the signed-in user's courses."""
    return await summary_service.list_user_notes(db, current_user)
