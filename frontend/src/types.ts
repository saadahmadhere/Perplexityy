export interface Source {
  title: string
  url: string
  snippet: string
  favicon?: string
}

export type MessageRole = 'user' | 'assistant'
export type MessageStatus = 'streaming' | 'complete' | 'error'

export interface Message {
  id: string
  role: MessageRole
  content: string
  sources: Source[] | null
  created_at: string
  status?: MessageStatus // frontend-only: not in API response
}

export interface ConversationSummary {
  id: string
  title: string
  snippet: string
  turn_count: number
  created_at: string
  updated_at: string
}

export interface ConversationDetail {
  id: string
  title: string
  messages: Message[]
}

export interface HistoryListResponse {
  conversations: ConversationSummary[]
  total: number
  page: number
  has_more: boolean
}
