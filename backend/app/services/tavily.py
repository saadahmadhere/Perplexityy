import logging
import urllib.parse

from langchain_community.tools.tavily_search import TavilySearchResults

from ..cache import get_tavily, set_tavily
from ..config import settings
from ..schemas import Source

logger = logging.getLogger(__name__)


_tool = TavilySearchResults(
    max_results=settings.tavily_max_results,
    include_raw_content=True,
    name="tavily_search",
    tavily_api_key=settings.tavily_api_key,
)


async def search_web(query: str) -> list[Source]:
    cached = get_tavily(query)
    if cached is not None:
        return cached

    raw_results = await _tool.ainvoke({"query": query})

    sources: list[Source] = []
    for result in raw_results:
        url = result.get("url", "")
        snippet = (result.get("content") or "")[:800]

        # Use Tavily's favicon if available; otherwise build from domain
        favicon = result.get("favicon")
        if not favicon and url:
            domain = urllib.parse.urlparse(url).netloc
            favicon = f"https://www.google.com/s2/favicons?domain={domain}"

        sources.append(
            Source(
                title=result.get("title", ""),
                url=url,
                snippet=snippet,
                favicon=favicon,
            )
        )

    set_tavily(query, sources)
    return sources
