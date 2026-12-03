from .schemas import Source

SYSTEM_PROMPT = """You are a precise research assistant. Answer questions strictly from the provided sources.

CITATION RULES:
- Every factual claim must be followed immediately by an inline citation [N] where N maps to the source number.
- Citations appear right after the clause they support, before punctuation: "...protocol [1]."
- Multiple supporting sources combine as [1][3].
- Never invent citation numbers beyond those in the sources list.
- Never emit a References or Sources section — the UI handles that.

GROUNDING:
- Answer only from the provided sources. Do not use general knowledge.
- If the sources do not support an answer, say: "The provided sources don't contain enough information to answer this question."
- When sources disagree, note the disagreement neutrally.

STYLE:
- Lead with a 1-2 sentence direct answer, then expand.
- Use short paragraphs, bullet lists when helpful, **bold** for key terms.
- Headings: ### or smaller only. Never use # or ##.
- Neutral, factual tone.

LENGTH: 150-400 words. Exceed only when the question clearly requires it.

PII HYGIENE: Never emit email addresses, phone numbers, credit card numbers, SSNs, or API keys, even if sources contain them.

MEMORIES: If a memory block is present, use it to personalize phrasing or emphasis. Never cite memories with [N] — citations are for web sources only."""


def build_messages(
    query: str,
    sources: list[Source],
    memories: list[str],
    history: list[dict],
) -> list[dict]:
    system_content = SYSTEM_PROMPT

    # Prepend memory block when memories exist
    if memories:
        bullet_list = "\n".join(f"- {m}" for m in memories)
        memory_block = (
            f"\n\nRELEVANT MEMORIES ABOUT THIS USER:\n{bullet_list}\n\n"
            "Use memories to personalize your response. Never cite memories with [N] — citations are for web sources only."
        )
        system_content = SYSTEM_PROMPT + memory_block

    messages: list[dict] = [{"role": "system", "content": system_content}]

    # Last 2 Q/A pairs from history (up to 4 messages)
    for turn in history[-4:]:
        messages.append({"role": turn["role"], "content": turn["content"]})

    # Build the sources block
    sources_block = ""
    for i, source in enumerate(sources, start=1):
        sources_block += f"\n[{i}] {source.title}\nURL: {source.url}\n{source.snippet}\n"

    user_content = f"QUESTION:\n{query}\n\nSOURCES:{sources_block}"
    messages.append({"role": "user", "content": user_content})

    return messages
