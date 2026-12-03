from fastapi import Header, HTTPException
from jose import jwt, JWTError

from .config import settings
from .schemas import AuthUser


async def get_current_user(authorization: str = Header(None)) -> AuthUser:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Invalid or missing credentials")

    token = authorization.removeprefix("Bearer ").strip()
    try:
        payload = jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
        )
        return AuthUser(user_id=payload["sub"], email=payload.get("email", ""))
    except (JWTError, KeyError):
        raise HTTPException(status_code=401, detail="Invalid or missing credentials")
