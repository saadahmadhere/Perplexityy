from fastapi import APIRouter, Depends, HTTPException, Response

from ..auth import get_current_user
from ..schemas import AuthUser, ConversationDetail, HistoryListResponse, Message, Source
from ..services.supabase import (
    delete_conversation,
    get_conversation_detail,
    get_history_list,
)

router = APIRouter()


@router.get("/history", response_model=HistoryListResponse)
async def list_history(
    page: int = 1,
    limit: int = 20,
    user: AuthUser = Depends(get_current_user),
):
    data = await get_history_list(user.user_id, page, limit)
    return data


@router.get("/history/{conversation_id}", response_model=ConversationDetail)
async def get_history(
    conversation_id: str,
    user: AuthUser = Depends(get_current_user),
):
    data = await get_conversation_detail(conversation_id, user.user_id)
    if not data:
        raise HTTPException(status_code=404, detail="Conversation not found")

    messages = []
    for msg in data["messages"]:
        sources = None
        if msg.get("sources"):
            sources = [Source(**s) for s in msg["sources"]]
        messages.append(
            Message(
                id=msg["id"],
                role=msg["role"],
                content=msg["content"],
                sources=sources,
                created_at=msg["created_at"],
            )
        )

    return ConversationDetail(id=data["id"], title=data["title"], messages=messages)


@router.delete("/history/{conversation_id}", status_code=204)
async def remove_history(
    conversation_id: str,
    user: AuthUser = Depends(get_current_user),
):
    deleted = await delete_conversation(conversation_id, user.user_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return Response(status_code=204)
