from contextlib import asynccontextmanager
from typing import AsyncGenerator, Dict, Any
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.database import init_db
from app.api.rooms import router as rooms_router
from app.api.auth import router as auth_router
from app.api.youtube import router as youtube_router
from app.api.google_drive import router as google_drive_router
from app.api.social import router as social_router
from app.api.reports import router as reports_router
from app.ws.rooms import ws_router

@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Gerenciador de ciclo de vida do serviço HTTP."""
    init_db()
    yield

def create_app() -> FastAPI:
    """Fábrica de inicialização da instância FastAPI com middlewares e rotas."""
    application = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        debug=settings.DEBUG,
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    application.include_router(rooms_router)
    application.include_router(auth_router)
    application.include_router(youtube_router)
    application.include_router(google_drive_router)
    application.include_router(social_router)
    application.include_router(reports_router)
    application.include_router(ws_router)

    @application.get("/", tags=["Healthcheck"])
    async def root_healthcheck() -> Dict[str, Any]:
        """Verificação de integridade operacional do serviço."""
        return {
            "message": settings.APP_NAME,
            "version": settings.APP_VERSION,
            "status": "ok",
        }

    return application

app = create_app()
