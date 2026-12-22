import hmac
from datetime import datetime, timedelta, timezone
from typing import Annotated
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import APIKeyHeader, OAuth2PasswordBearer
from pwdlib import PasswordHash

from ..models import User
from .config import settings
from .db import DB

hasher = PasswordHash.recommended()
DUMMY_HASH = hasher.hash("dummy-password")
oauth2 = OAuth2PasswordBearer(tokenUrl="token")
device_header = APIKeyHeader(name="X-Device-Key", auto_error=False)


def create_token(user_id: UUID) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expire_minutes)
    return jwt.encode({"sub": str(user_id), "exp": exp}, settings.jwt_secret, "HS256")


def current_user(token: Annotated[str, Depends(oauth2)], db: DB) -> User:
    error = HTTPException(401, "Credenciais inválidas", {"WWW-Authenticate": "Bearer"})
    try:
        data = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"],
                          options={"require": ["sub", "exp"]})
        user_id = UUID(data["sub"])
    except (jwt.InvalidTokenError, ValueError):
        raise error
    user = db.get(User, user_id)  # tenant e perfil vêm do banco, não do token
    if not user or not user.active:
        raise error
    return user


CurrentUser = Annotated[User, Depends(current_user)]


def require(role: str):
    def check(user: CurrentUser) -> User:
        if user.role != role:
            raise HTTPException(403, "Acesso negado")
        return user
    return check


Driver = Annotated[User, Depends(require("DRIVER"))]
Manager = Annotated[User, Depends(require("MANAGER"))]


def device_auth(key: Annotated[str | None, Depends(device_header)]) -> None:
    if not key or not hmac.compare_digest(key.encode(), settings.device_key.encode()):
        raise HTTPException(401, "Dispositivo não autorizado")
