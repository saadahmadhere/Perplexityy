from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .routes.history import router as history_router
from .routes.search import router as search_router

app = FastAPI(title="Radiant Creek API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(search_router, prefix="/api")
app.include_router(history_router, prefix="/api")


@app.get("/health")
async def health():
    return {"status": "ok", "env": settings.env}
