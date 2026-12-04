from functools import lru_cache

import httpx
from fastapi import Header, HTTPException
from jose import JWTError, jwt

from .config import settings
from .schemas import AuthUser


@lru_cache(maxsize=1)
def _get_jwk_key() -> dict:
    url = f"{settings.supabase_url}/auth/v1/.well-known/jwks.json"
    r = httpx.get(url, timeout=10)
    r.raise_for_status()
    keys = r.json()["keys"]
    for k in keys:
        if k.get("alg") in ("ES256", "RS256"):
            return k
    return keys[0]


async def get_current_user(authorization: str = Header(None)) -> AuthUser:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Invalid or missing credentials")

    token = authorization.removeprefix("Bearer ").strip()
    try:
        key = _get_jwk_key()
        payload = jwt.decode(
            token,
            key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
        )
        return AuthUser(user_id=payload["sub"], email=payload.get("email", ""))
    except (JWTError, KeyError):
        raise HTTPException(status_code=401, detail="Invalid or missing credentials")
