import json
import logging
from typing import AsyncIterator

from langchain_core.messages import HumanMessage, SystemMessage, AIMessage
from langchain_groq import ChatGroq
from langsmith import traceable

from ..config import settings
from ..prompts import build_messages
from ..schemas import Source

logger = logging.getLogger(__name__)


async def stream_answer(
    query: str,
    sources: list[Source],
    memories: list[str],
    history: list[dict],
) -> AsyncIterator[str]:
    llm = ChatGroq(
        model=settings.groq_model,
        temperature=0.2,
        max_tokens=800,
        name="answer_generation",
        api_key=settings.groq_api_key,
    )

    raw_messages = build_messages(query, sources, memories, history)

    # Convert dicts to LangChain message objects
    lc_messages = []
    for msg in raw_messages:
        role = msg["role"]
        content = msg["content"]
        if role == "system":
            lc_messages.append(SystemMessage(content=content))
        elif role == "user":
            lc_messages.append(HumanMessage(content=content))
        elif role == "assistant":
            lc_messages.append(AIMessage(content=content))

    async for chunk in llm.astream(lc_messages):
        if isinstance(chunk.content, str) and chunk.content:
            yield chunk.content


@traceable(run_type="llm", name="generate_followups")
async def generate_followups(
    query: str,
    answer: str,
    sources: list[Source],
) -> list[str]:
    try:
        llm = ChatGroq(
            model=settings.groq_model,
            temperature=0.7,
            max_tokens=200,
            name="generate_followups",
            api_key=settings.groq_api_key,
        )
        prompt = (
            f"Given this question and answer, generate exactly 3 follow-up questions.\n"
            f"Rules: each question must be ≤12 words, distinct topics, return only a JSON array of 3 strings.\n\n"
            f"Question: {query}\n\nAnswer: {answer}\n\nOutput (JSON array only):"
        )
        response = await llm.ainvoke([HumanMessage(content=prompt)])
        return json.loads(response.content.strip())
    except Exception:
        logger.exception("generate_followups failed")
        return []


@traceable(run_type="llm", name="judge_answer")
async def judge_answer(
    query: str,
    answer: str,
    sources: list[Source],
) -> dict | None:
    try:
        llm = ChatGroq(
            model=settings.groq_model,
            temperature=0,
            max_tokens=50,
            name="judge_answer",
            api_key=settings.groq_api_key,
        )
        sources_text = "\n".join(
            f"[{i+1}] {s.title}: {s.snippet}" for i, s in enumerate(sources)
        )
        prompt = (
            f"Score this answer on two dimensions and return only valid JSON.\n\n"
            f"Question: {query}\n\nSources:\n{sources_text}\n\nAnswer: {answer}\n\n"
            f"Output ONLY: {{\"relevance\": <1-5>, \"groundedness\": <1-5>}}\n"
            f"relevance: does the answer address the question? (1=completely off-topic, 5=directly answers)\n"
            f"groundedness: is every claim supported by the cited sources? (1=contradicts sources, 5=fully supported)"
        )
        response = await llm.ainvoke([HumanMessage(content=prompt)])
        scores = json.loads(response.content.strip())

        # Validate both values are ints 1-5
        rel = scores.get("relevance")
        grd = scores.get("groundedness")
        if not (isinstance(rel, int) and isinstance(grd, int)):
            return None
        if not (1 <= rel <= 5 and 1 <= grd <= 5):
            return None

        # Attach scores to LangSmith as feedback if client is available
        try:
            from langsmith import Client
            ls_client = Client()
            # run_id is not easily available here without threading it through;
            # scores are stored to DB via update_assistant_message regardless
            _ = ls_client  # client available for future feedback attachment
        except Exception:
            pass

        return scores
    except Exception:
        logger.exception("judge_answer failed")
        return None
