import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { useStreamingSearch } from '../hooks/useStreamingSearch'
import SearchInput from '../components/SearchInput'
import MessageThread from '../components/MessageThread'
import SourcePill from '../components/SourcePill'
import type { Message, Source, ConversationDetail } from '../types'
import { API_BASE } from '../lib/api'
import { supabase } from '../lib/supabase'

interface LocationState {
  initialQuery?: string
}

function isValidUUID(str: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str)
}

export default function Search() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const location = useLocation()


  const { search, isLoading, sources, streamingContent, conversationId, followUpQuestions, error, reset } =
    useStreamingSearch()

  const [messages, setMessages] = useState<Message[]>([])
  const [activeSources, setActiveSources] = useState<Source[]>([])
  const [turnCount, setTurnCount] = useState(0)
  const [currentConvId, setCurrentConvId] = useState<string | null>(null)

  // Track whether we've processed the done event for the current stream
  const streamingContentRef = useRef('')
  const activeSourcesRef = useRef<Source[]>([])
  const doneHandledRef = useRef(false)

  // Sync refs for use in effects
  streamingContentRef.current = streamingContent
  activeSourcesRef.current = activeSources

  // On mount: load existing conversation or kick off initial query
  useEffect(() => {
    const state = location.state as LocationState | null
    const initialQuery = state?.initialQuery

    if (id && isValidUUID(id)) {
      // Load existing conversation
      loadConversation(id)
    } else if (initialQuery) {
      // New conversation from Home page
      const userMsg: Message = {
        id: crypto.randomUUID(),
        role: 'user',
        content: initialQuery,
        sources: null,
        created_at: new Date().toISOString(),
      }
      setMessages([userMsg])
      setTurnCount(1)
      search(initialQuery, null)
      doneHandledRef.current = false
      // Clear state so back navigation doesn't re-trigger
      navigate(location.pathname, { replace: true, state: {} })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Update activeSources when sources arrive
  useEffect(() => {
    if (sources.length > 0) {
      setActiveSources(sources)
    }
  }, [sources])

  // Handle done event: conversationId becomes non-null when stream finishes
  useEffect(() => {
    if (conversationId && !isLoading && !doneHandledRef.current && streamingContentRef.current) {
      doneHandledRef.current = true

      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: streamingContentRef.current,
        sources: activeSourcesRef.current.length > 0 ? [...activeSourcesRef.current] : null,
        created_at: new Date().toISOString(),
        status: 'complete',
      }
      setMessages(prev => [...prev, assistantMsg])
      setTurnCount(prev => prev + 1)
      setCurrentConvId(conversationId)

      // Update URL to real conversation ID
      if (id === 'new' || !id) {
        navigate(`/c/${conversationId}`, { replace: true })
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, isLoading])

  // Surface errors as toasts
  useEffect(() => {
    if (error) {
      toast.error(error)
    }
  }, [error])

  async function loadConversation(convId: string) {
    try {
      const {
        data: { session: s },
      } = await supabase.auth.getSession()
      const headers: Record<string, string> = {}
      if (s?.access_token) headers['Authorization'] = `Bearer ${s.access_token}`

      const res = await fetch(`${API_BASE}/api/history/${convId}`, { headers })
      if (!res.ok) {
        if (res.status === 404) {
          toast.error('Conversation not found')
          navigate('/')
          return
        }
        throw new Error(`HTTP ${res.status}`)
      }
      const data: ConversationDetail = await res.json()
      setMessages(data.messages)
      setTurnCount(data.messages.filter(m => m.role === 'user').length)
      setCurrentConvId(convId)
      // Set activeSources to last assistant message's sources
      const lastAssistant = [...data.messages].reverse().find(m => m.role === 'assistant')
      if (lastAssistant?.sources) setActiveSources(lastAssistant.sources)
    } catch {
      toast.error('Failed to load conversation')
      navigate('/')
    }
  }

  function handleFollowUp(query: string) {
    if (turnCount >= 6) return
    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: query,
      sources: null,
      created_at: new Date().toISOString(),
    }
    setMessages(prev => [...prev, userMsg])
    setTurnCount(prev => prev + 1)
    setActiveSources([])
    doneHandledRef.current = false
    reset()
    search(query, currentConvId)
  }

  const maxTurnsReached = turnCount >= 6

  return (
    <div className="bg-[#1a1a1a] min-h-screen">
      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* Top bar */}
        <div className="flex items-center gap-3 mb-6">
          <button
            type="button"
            onClick={() => { reset(); navigate('/') }}
            className="flex items-center gap-1.5 text-gray-400 hover:text-white transition-colors text-sm"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="w-4 h-4"
            >
              <path
                fillRule="evenodd"
                d="M17 10a.75.75 0 01-.75.75H5.612l4.158 3.96a.75.75 0 11-1.04 1.08l-5.5-5.25a.75.75 0 010-1.08l5.5-5.25a.75.75 0 111.04 1.08L5.612 9.25H16.25A.75.75 0 0117 10z"
                clipRule="evenodd"
              />
            </svg>
            New search
          </button>
        </div>

        {/* Two-column layout on desktop */}
        <div className="flex gap-6">
          {/* Left column — conversation */}
          <div className="flex-1 min-w-0 lg:max-w-[65%] flex flex-col gap-6">
            <MessageThread
              messages={messages}
              streamingContent={streamingContent}
              isLoading={isLoading}
              activeSources={activeSources}
            />

            {/* Follow-up questions chips */}
            {!isLoading && followUpQuestions.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-gray-400 text-xs font-medium uppercase tracking-wide">
                  Related questions
                </p>
                <div className="flex flex-wrap gap-2">
                  {followUpQuestions.map((q, i) => (
                    <button
                      key={i}
                      type="button"
                      disabled={maxTurnsReached}
                      onClick={() => handleFollowUp(q)}
                      className="bg-[#242424] border border-[#333] rounded-full px-4 py-2 text-sm text-gray-300 hover:border-teal-400/50 hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Error state with retry */}
            {error && !isLoading && (
              <div className="flex items-center gap-3 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-3">
                <span>⚠ {error}</span>
                <button
                  type="button"
                  onClick={() => {
                    const lastUser = [...messages].reverse().find(m => m.role === 'user')
                    if (lastUser) {
                      doneHandledRef.current = false
                      reset()
                      search(lastUser.content, currentConvId)
                    }
                  }}
                  className="ml-auto text-teal-400 hover:text-teal-300 underline"
                >
                  Retry
                </button>
              </div>
            )}

            {/* Sticky follow-up input */}
            <div className="sticky bottom-4 mt-2">
              {maxTurnsReached ? (
                <div className="bg-[#242424] border border-[#333] rounded-xl px-4 py-3 text-gray-500 text-sm text-center">
                  Max conversation length reached
                </div>
              ) : (
                <SearchInput
                  onSubmit={handleFollowUp}
                  isLoading={isLoading}
                  placeholder="Ask a follow-up..."
                  maxRows={2}
                />
              )}
            </div>
          </div>

          {/* Right column — sources panel (desktop only) */}
          <div className="hidden lg:block w-[35%] flex-shrink-0">
            <div className="sticky top-6">
              <p className="text-gray-400 text-xs font-medium uppercase tracking-wide mb-3">
                Sources
              </p>
              {isLoading && activeSources.length === 0 ? (
                <p className="text-gray-500 text-sm">Sources loading...</p>
              ) : activeSources.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {activeSources.map((source, i) => (
                    <SourcePill key={source.url + i} source={source} index={i + 1} />
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
