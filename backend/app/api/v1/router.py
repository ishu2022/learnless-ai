from fastapi import APIRouter

from app.api.v1.endpoints import auth, chat, courses, health, study, summaries, transcripts

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(courses.router)
api_router.include_router(transcripts.router)
api_router.include_router(summaries.router)
api_router.include_router(study.router)
api_router.include_router(chat.router)