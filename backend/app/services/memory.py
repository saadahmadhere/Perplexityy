import asyncio
import logging

from langsmith import traceable
from mem0 import MemoryClient

from ..config import settings

logger = logging.getLogger(__name__)

_mem0_client = MemoryClient(api_key=settings.mem0_api_key)


@traceable(run_type="retriever", name="mem0_search")
async def search_memories(user_id: str, query: str, limit: int = 5) -> list[str]:
    try:
        def _search():
            return _mem0_client.search(query=query, user_id=user_id, limit=limit)

        results = await asyncio.to_thread(_search)
        return [r["memory"] for r in results if r.get("memory")]
    except Exception:
        logger.warning("mem0 search failed — degrading silently")
        return []


@traceable(run_type="tool", name="mem0_store")
async def store_conversation(user_id: str, query: str, answer: str) -> None:
    try:
        messages = [
            {"role": "user", "content": query},
            {"role": "assistant", "content": answer},
        ]

        def _add():
            return _mem0_client.add(messages=messages, user_id=user_id)

        await asyncio.to_thread(_add)
    except Exception:
        logger.warning("mem0 store failed — degrading silently")
