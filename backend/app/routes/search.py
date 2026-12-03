import asyncio
import json
import logging
import time
from typing import AsyncIterator

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse

from ..auth import get_current_user
from ..rate_limit import RateLimitExceeded, check_and_increment_rate_limit
from ..schemas import AuthUser, SearchRequest, Source
from ..services.guardrails_llm import classify_query
from ..services.guardrails_regex import scan_input, scan_output
from ..services.groq import generate_followups, judge_answer, stream_answer
from ..services.memory import search_memories, store_conversation
from ..services.supabase import (
    create_conversation,
    get_conversation_history,
    insert_assistant_message,
    insert_user_message,
    update_assistant_message,
)
from ..services.tavily import search_web
from ..config import settings

logger = logging.getLogger(__name__)

router = APIRouter()

_LABEL_TO_MSG = {
    "UNSAFE": "Query contains content that cannot be processed",
    "OFF_TOPIC": "Please ask a specific question to search the web",
    "PROMPT_INJECTION": "Your query appears to contain instructions aimed at the AI system. Please rephrase.",
}


def sse(event: str, data) -> str:
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


async def _rewrite_query(query: str) -> str:
    from langchain_groq import ChatGroq
    from langchain_core.messages import HumanMessage, SystemMessage

    try:
        llm = ChatGroq(
            model=settings.groq_model,
            temperature=0.1,
            max_tokens=30,
            name="rewrite_query",
            api_key=settings.groq_api_key,
        )
        system = "Convert the user's question into concise web search keywords. Output only the keywords — ≤10 words, no quotes, no trailing punctuation. Strip filler phrases. Preserve proper nouns, technical terms, and acronyms."
        response = await llm.ainvoke(
            [SystemMessage(content=system), HumanMessage(content=query)]
        )
        rewritten = response.content.strip()
        # Fall through if output is empty or too long
        if not rewritten or len(rewritten.split()) > 10:
            return query
        return rewritten
    except Exception:
        logger.warning("rewrite_query failed — using original")
        return query


async def _search_generator(
    query: str,
    user: AuthUser,
    conversation_id: str | None,
) -> AsyncIterator[str]:
    full_answer = ""
    message_id: str | None = None
    final_conversation_id = conversation_id
    rewritten_query = query
    sources: list[Source] = []
    stream_started = False

    try:
        rewritten_query = await _rewrite_query(query)
        memories = await search_memories(user.user_id, rewritten_query)
        sources = await search_web(rewritten_query)

        # Fetch conversation history for multi-turn context
        history: list[dict] = []
        if final_conversation_id:
            history = await get_conversation_history(final_conversation_id, limit=4)
        else:
            # New conversation — create the row
            final_conversation_id = await create_conversation(
                user.user_id, query[:80]
            )

        await insert_user_message(final_conversation_id, user.user_id, query)

        # Emit sources before streaming tokens
        yield sse("sources", [s.model_dump() for s in sources])
        stream_started = True

        last_ping = time.monotonic()

        async for chunk in stream_answer(rewritten_query, sources, memories, history):
            full_answer += chunk
            # Emit keepalive ping every ~15s
            now = time.monotonic()
            if now - last_ping >= 15:
                yield ": ping\n\n"
                last_ping = now
            yield sse("token", {"text": chunk})

    except Exception as exc:
        logger.exception("search pipeline error")
        yield sse("error", {"code": "pipeline_error", "message": str(exc)})
        # Still fall through to finally for partial persistence

    finally:
        if stream_started and final_conversation_id:
            scan_result = scan_output(full_answer)
            cleaned_answer = scan_result.cleaned

            status = "complete" if full_answer else "partial"
            try:
                message_id = await insert_assistant_message(
                    conversation_id=final_conversation_id,
                    user_id=user.user_id,
                    content=cleaned_answer,
                    sources=[s.model_dump() for s in sources],
                    status=status,
                    rewritten_query=rewritten_query,
                )
            except Exception:
                logger.exception("failed to persist assistant message")
                message_id = None

            # Lightweight groundedness check — log if no citation found
            import re
            if sources and not re.search(r"\[\d+\]", cleaned_answer):
                logger.warning(
                    "ungrounded_answer",
                    extra={
                        "conversation_id": final_conversation_id,
                        "message_id": message_id,
                    },
                )

            # Follow-ups before done event (awaited — goes into done payload)
            followups: list[str] = []
            try:
                followups = await generate_followups(query, cleaned_answer, sources)
            except Exception:
                logger.exception("generate_followups error")

            yield sse(
                "done",
                {
                    "message_id": message_id or "",
                    "conversation_id": final_conversation_id or "",
                    "follow_up_questions": followups,
                },
            )

            # Fire-and-forget background tasks
            if message_id:
                async def _background():
                    try:
                        scores = await judge_answer(query, cleaned_answer, sources)
                        await update_assistant_message(message_id, scores)
                    except Exception:
                        logger.exception("judge_answer background error")
                    try:
                        await store_conversation(user.user_id, query, cleaned_answer)
                    except Exception:
                        logger.exception("store_conversation background error")

                asyncio.create_task(_background())


@router.post("/search")
async def search(
    body: SearchRequest,
    user: AuthUser = Depends(get_current_user),
):
    # Layer A — input regex sweep
    scan = scan_input(body.query)
    if scan.blocked:
        raise HTTPException(status_code=400, detail=scan.block_reason)

    # Layer B — LLM classifier (operates on redacted text)
    label = await classify_query(scan.redacted_text)
    if label != "SAFE":
        msg = _LABEL_TO_MSG.get(label, "Query cannot be processed")
        raise HTTPException(status_code=400, detail=msg)

    # Rate limit — check and increment before opening stream
    try:
        await check_and_increment_rate_limit(user.user_id)
    except RateLimitExceeded:
        raise HTTPException(status_code=429, detail="Daily search limit reached")

    headers = {
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
    }

    return StreamingResponse(
        _search_generator(scan.redacted_text, user, body.conversation_id),
        media_type="text/event-stream",
        headers=headers,
    )
