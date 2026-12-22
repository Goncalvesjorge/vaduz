import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from .api.routes import router
from .core.config import settings

app = FastAPI(title="API - Telemetria Veicular & Combustível")
log = logging.getLogger("telemetria")


@app.exception_handler(IntegrityError)
def integrity_error(request: Request, exc: IntegrityError):
    log.warning("Conflito de integridade em %s", request.url.path)
    return JSONResponse({"detail": "Conflito de dados"}, 409)


@app.exception_handler(SQLAlchemyError)
def database_error(request: Request, exc: SQLAlchemyError):
    log.error("Erro de banco em %s", request.url.path, exc_info=exc)
    return JSONResponse({"detail": "Erro interno"}, 500)


app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins,
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(router)
