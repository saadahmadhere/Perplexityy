import hashlib
import threading

from cachetools import TTLCache

tavily_cache: TTLCache = TTLCache(maxsize=512, ttl=1800)   # 30 min
guardrails_cache: TTLCache = TTLCache(maxsize=512, ttl=600) # 10 min
_lock = threading.Lock()


def cache_key_tavily(query: str) -> str:
    return query.lower().strip()


def cache_key_guardrails(query: str) -> str:
    return hashlib.sha1(query.encode()).hexdigest()


def get_tavily(query: str):
    from .config import settings
    if settings.cache_disabled:
        return None
    with _lock:
        return tavily_cache.get(cache_key_tavily(query))


def set_tavily(query: str, value) -> None:
    from .config import settings
    if settings.cache_disabled:
        return
    with _lock:
        tavily_cache[cache_key_tavily(query)] = value


def get_guardrails(query: str):
    from .config import settings
    if settings.cache_disabled:
        return None
    with _lock:
        return guardrails_cache.get(cache_key_guardrails(query))


def set_guardrails(query: str, value: str) -> None:
    from .config import settings
    if settings.cache_disabled:
        return
    with _lock:
        guardrails_cache[cache_key_guardrails(query)] = value
