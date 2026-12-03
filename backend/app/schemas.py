from enum import Enum
from pydantic import BaseModel, Field


class Source(BaseModel):
    title: str
    url: str
    snippet: str
    favicon: str | None = None


class SearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=500)
    conversation_id: str | None = None


class MessageRole(str, Enum):
    user = "user"
    assistant = "assistant"


class Message(BaseModel):
    id: str
    role: MessageRole
    content: str
    sources: list[Source] | None = None
    created_at: str


class ConversationSummary(BaseModel):
    id: str
    title: str
    snippet: str
    turn_count: int
    created_at: str
    updated_at: str


class ConversationDetail(BaseModel):
    id: str
    title: str
    messages: list[Message]


class HistoryListResponse(BaseModel):
    conversations: list[ConversationSummary]
    total: int
    page: int
    has_more: bool


class AuthUser(BaseModel):
    user_id: str
    email: str
