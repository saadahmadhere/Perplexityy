import asyncio
import logging

from supabase import create_client

from ..config import settings

logger = logging.getLogger(__name__)

# Service-role client singleton for all DB writes
_client = create_client(settings.supabase_url, settings.supabase_service_role_key)


async def create_conversation(user_id: str, title: str) -> str:
    def _insert():
        result = (
            _client.table("conversations")
            .insert({"user_id": user_id, "title": title})
            .execute()
        )
        return result.data[0]["id"]

    return await asyncio.to_thread(_insert)


async def insert_user_message(conversation_id: str, user_id: str, content: str) -> str:
    def _insert():
        result = (
            _client.table("messages")
            .insert(
                {
                    "conversation_id": conversation_id,
                    "user_id": user_id,
                    "role": "user",
                    "content": content,
                    "status": "complete",
                }
            )
            .execute()
        )
        return result.data[0]["id"]

    return await asyncio.to_thread(_insert)


async def insert_assistant_message(
    conversation_id: str,
    user_id: str,
    content: str,
    sources: list[dict],
    status: str,
    rewritten_query: str,
) -> str:
    def _insert():
        result = (
            _client.table("messages")
            .insert(
                {
                    "conversation_id": conversation_id,
                    "user_id": user_id,
                    "role": "assistant",
                    "content": content,
                    "sources": sources,
                    "status": status,
                    "rewritten_query": rewritten_query,
                }
            )
            .execute()
        )
        return result.data[0]["id"]

    return await asyncio.to_thread(_insert)


async def update_assistant_message(
    message_id: str, quality_score: dict | None
) -> None:
    def _update():
        _client.table("messages").update(
            {"quality_score": quality_score}
        ).eq("id", message_id).execute()

    await asyncio.to_thread(_update)


async def get_conversation_history(conversation_id: str, limit: int = 4) -> list[dict]:
    def _fetch():
        result = (
            _client.table("messages")
            .select("role, content, sources")
            .eq("conversation_id", conversation_id)
            .order("created_at", desc=False)
            .limit(limit)
            .execute()
        )
        return result.data

    rows = await asyncio.to_thread(_fetch)
    return [
        {"role": row["role"], "content": row["content"], "sources": row.get("sources")}
        for row in rows
    ]


async def get_history_list(user_id: str, page: int, limit: int) -> dict:
    offset = (page - 1) * limit

    def _fetch():
        # Fetch conversations ordered by most recently updated
        convs = (
            _client.table("conversations")
            .select("id, title, created_at, updated_at")
            .eq("user_id", user_id)
            .order("updated_at", desc=True)
            .range(offset, offset + limit - 1)
            .execute()
        )

        # Count total for pagination
        total_result = (
            _client.table("conversations")
            .select("id", count="exact")
            .eq("user_id", user_id)
            .execute()
        )
        total = total_result.count or 0

        summaries = []
        for conv in convs.data:
            # Get first assistant message for snippet
            first_msg = (
                _client.table("messages")
                .select("content")
                .eq("conversation_id", conv["id"])
                .eq("role", "assistant")
                .order("created_at", desc=False)
                .limit(1)
                .execute()
            )
            snippet = ""
            if first_msg.data:
                snippet = first_msg.data[0]["content"][:150]

            # Count user messages for turn_count
            turn_count_result = (
                _client.table("messages")
                .select("id", count="exact")
                .eq("conversation_id", conv["id"])
                .eq("role", "user")
                .execute()
            )
            turn_count = turn_count_result.count or 0

            summaries.append(
                {
                    "id": conv["id"],
                    "title": conv["title"],
                    "snippet": snippet,
                    "turn_count": turn_count,
                    "created_at": conv["created_at"],
                    "updated_at": conv["updated_at"],
                }
            )

        return {"conversations": summaries, "total": total}

    result = await asyncio.to_thread(_fetch)
    has_more = offset + limit < result["total"]

    return {
        "conversations": result["conversations"],
        "total": result["total"],
        "page": page,
        "has_more": has_more,
    }


async def get_conversation_detail(
    conversation_id: str, user_id: str
) -> dict | None:
    def _fetch():
        # maybe_single() returns None data instead of raising when no rows found
        conv = (
            _client.table("conversations")
            .select("id, title")
            .eq("id", conversation_id)
            .eq("user_id", user_id)
            .maybe_single()
            .execute()
        )
        if not conv.data:
            return None

        msgs = (
            _client.table("messages")
            .select("id, role, content, sources, created_at")
            .eq("conversation_id", conversation_id)
            .order("created_at", desc=False)
            .execute()
        )

        return {
            "id": conv.data["id"],
            "title": conv.data["title"],
            "messages": msgs.data,
        }

    return await asyncio.to_thread(_fetch)


async def delete_conversation(conversation_id: str, user_id: str) -> bool:
    def _delete():
        # Check ownership first
        check = (
            _client.table("conversations")
            .select("id")
            .eq("id", conversation_id)
            .eq("user_id", user_id)
            .execute()
        )
        if not check.data:
            return False

        _client.table("conversations").delete().eq("id", conversation_id).execute()
        return True

    return await asyncio.to_thread(_delete)
