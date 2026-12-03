import asyncio
import logging

from supabase import create_client

from .config import settings

logger = logging.getLogger(__name__)

_client = create_client(settings.supabase_url, settings.supabase_service_role_key)


class RateLimitExceeded(Exception):
    pass


async def check_and_increment_rate_limit(user_id: str) -> int:
    def _call():
        return _client.rpc(
            "increment_rate_limit",
            {"p_user_id": user_id, "p_limit": settings.rate_limit_per_day},
        ).execute()

    try:
        result = await asyncio.to_thread(_call)
        return result.data
    except Exception as exc:
        err_str = str(exc)
        if "P0001" in err_str or "rate_limit_exceeded" in err_str:
            raise RateLimitExceeded("Daily search limit reached") from exc
        raise
