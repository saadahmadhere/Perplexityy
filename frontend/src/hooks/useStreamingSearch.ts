import { useState, useCallback, useRef } from 'react'
import { fetchEventSource } from '@microsoft/fetch-event-source'
import type { Source } from '../types'
import { API_BASE } from '../lib/api'
import { supabase } from '../lib/supabase'

export function useStreamingSearch() {
  const [isLoading, setIsLoading] = useState(false)
  const [sources, setSources] = useState<Source[]>([])
  const [streamingContent, setStreamingContent] = useState('')
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [followUpQuestions, setFollowUpQuestions] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const reset = useCallback(() => {
    abortRef.current?.abort()
    setIsLoading(false)
    setSources([])
    setStreamingContent('')
    setConversationId(null)
    setFollowUpQuestions([])
    setError(null)
  }, [])

  const search = useCallback(async (query: string, convId?: string | null) => {
    abortRef.current?.abort()
    const ctrl = new AbortController()
    abortRef.current = ctrl

    setIsLoading(true)
    setSources([])
    setStreamingContent('')
    setFollowUpQuestions([])
    setError(null)

    // Get JWT from Supabase session if available
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const token = session?.access_token

    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token) headers['Authorization'] = `Bearer ${token}`

    try {
      await fetchEventSource(`${API_BASE}/api/search`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ query, conversation_id: convId ?? null }),
        signal: ctrl.signal,
        // Keep streaming when tab hidden
        openWhenHidden: true,

        async onopen(response) {
          if (response.status === 429) {
            setError("You've reached your 10 searches/day limit")
            setIsLoading(false)
            ctrl.abort()
            return
          }
          if (!response.ok) {
            setError('Connection error, please retry')
            setIsLoading(false)
            ctrl.abort()
          }
        },

        onmessage(ev) {
          if (ev.event === 'sources') {
            setSources(JSON.parse(ev.data) as Source[])
          } else if (ev.event === 'token') {
            const { text } = JSON.parse(ev.data) as { text: string }
            setStreamingContent(prev => prev + text)
          } else if (ev.event === 'done') {
            const payload = JSON.parse(ev.data) as {
              message_id: string
              conversation_id: string
              follow_up_questions?: string[]
            }
            setConversationId(payload.conversation_id)
            setFollowUpQuestions(payload.follow_up_questions ?? [])
            setIsLoading(false)
          } else if (ev.event === 'error') {
            const payload = JSON.parse(ev.data) as { code?: string; message?: string }
            setError(payload.message ?? 'The model is unavailable, please try again.')
            setIsLoading(false)
          }
        },

        onerror(err) {
          if ((err as Error).name !== 'AbortError') {
            setError('Connection error, please retry')
          }
          setIsLoading(false)
          throw err // stop retrying
        },

        onclose() {
          setIsLoading(false)
        },
      })
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== 'AbortError') {
        setError('Connection error, please retry')
      }
      setIsLoading(false)
    }
  }, [])

  return {
    search,
    isLoading,
    sources,
    streamingContent,
    conversationId,
    followUpQuestions,
    error,
    reset,
  }
}
