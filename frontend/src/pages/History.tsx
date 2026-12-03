import { useEffect, useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '../hooks/useAuth'
import HistoryItem from '../components/HistoryItem'
import type { ConversationSummary, HistoryListResponse } from '../types'
import { API_BASE } from '../lib/api'
import { supabase } from '../lib/supabase'

export default function History() {
  const { user, loading: authLoading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [filterText, setFilterText] = useState('')
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [fetchLoading, setFetchLoading] = useState(false)

  // Auth guard
  useEffect(() => {
    if (!authLoading && !user) {
      navigate(`/login?next=${encodeURIComponent(location.pathname)}`)
    }
  }, [user, authLoading, navigate, location.pathname])

  useEffect(() => {
    if (user) {
      fetchHistory(1, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  async function fetchHistory(pageNum: number, replace = false) {
    if (fetchLoading) return
    setFetchLoading(true)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const headers: Record<string, string> = {}
      if (session?.access_token) headers['Authorization'] = `Bearer ${session.access_token}`

      const res = await fetch(`${API_BASE}/api/history?page=${pageNum}&limit=20`, { headers })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)

      const data: HistoryListResponse = await res.json()
      setConversations(prev => (replace ? data.conversations : [...prev, ...data.conversations]))
      setPage(data.page)
      setHasMore(data.has_more)
    } catch {
      toast.error('Failed to load history')
    } finally {
      setFetchLoading(false)
    }
  }

  async function handleDelete(id: string) {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const headers: Record<string, string> = {}
      if (session?.access_token) headers['Authorization'] = `Bearer ${session.access_token}`

      const res = await fetch(`${API_BASE}/api/history/${id}`, {
        method: 'DELETE',
        headers,
      })
      if (!res.ok && res.status !== 204) throw new Error(`HTTP ${res.status}`)

      setConversations(prev => prev.filter(c => c.id !== id))
      toast.success('Search deleted')
    } catch {
      toast.error('Failed to delete conversation')
    }
  }

  const filtered = conversations.filter(c =>
    c.title.toLowerCase().includes(filterText.toLowerCase()),
  )

  if (authLoading) {
    return (
      <div className="bg-[#1a1a1a] min-h-screen flex items-center justify-center">
        <div className="animate-pulse text-gray-400">Loading...</div>
      </div>
    )
  }

  if (!user) return null

  return (
    <div className="bg-[#1a1a1a] min-h-screen px-4 py-8">
      <div className="max-w-[720px] mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-white">Search History</h1>
          <Link to="/" className="text-gray-400 hover:text-white transition-colors text-sm">
            ← Home
          </Link>
        </div>

        {/* Filter */}
        <div className="mb-6">
          <input
            type="text"
            value={filterText}
            onChange={e => setFilterText(e.target.value)}
            placeholder="Filter by title..."
            className="w-full bg-[#242424] border border-[#333] rounded-xl px-4 py-3 text-white placeholder-gray-400 text-sm focus:ring-2 focus:ring-teal-400 focus:outline-none"
          />
        </div>

        {/* List */}
        {fetchLoading && conversations.length === 0 ? (
          <div className="space-y-3">
            {[1, 2, 3].map(i => (
              <div key={i} className="animate-pulse bg-[#242424] rounded-xl h-16" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-gray-400 text-sm text-center py-12">
            {filterText ? 'No matching searches.' : 'Your search history will appear here.'}
          </p>
        ) : (
          <div className="space-y-3">
            {filtered.map(conv => (
              <HistoryItem key={conv.id} conversation={conv} onDelete={handleDelete} />
            ))}
          </div>
        )}

        {/* Load more */}
        {hasMore && !filterText && (
          <div className="mt-6 text-center">
            <button
              type="button"
              disabled={fetchLoading}
              onClick={() => fetchHistory(page + 1)}
              className="bg-[#242424] border border-[#333] rounded-xl px-6 py-2.5 text-sm text-gray-300 hover:border-teal-400/50 hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {fetchLoading ? 'Loading...' : 'Load more'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
