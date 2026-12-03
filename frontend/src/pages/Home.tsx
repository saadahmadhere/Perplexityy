import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import SearchInput from '../components/SearchInput'
import LoginModal from '../components/LoginModal'
import { useAuth } from '../hooks/useAuth'

const EXAMPLE_QUERIES = [
  'What is the Model Context Protocol?',
  'How does React Server Components work?',
  'Latest news about AI agents',
  'What is RAG in LLMs?',
]

export default function Home() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [showModal, setShowModal] = useState(false)
  const [pendingQuery, setPendingQuery] = useState<string | null>(null)

  function handleSubmit(query: string) {
    if (!user) {
      setPendingQuery(query)
      setShowModal(true)
      return
    }
    navigate('/c/new', { state: { initialQuery: query } })
  }

  function handleModalSuccess() {
    setShowModal(false)
    if (pendingQuery) {
      navigate('/c/new', { state: { initialQuery: pendingQuery } })
      setPendingQuery(null)
    }
  }

  function handleModalClose() {
    setShowModal(false)
    setPendingQuery(null)
  }

  return (
    <div className="bg-[#1a1a1a] min-h-screen flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-2xl flex flex-col items-center gap-8">
        {/* Logo */}
        <div className="text-center">
          <h1 className="text-4xl font-bold text-white tracking-tight">Radiant Creek</h1>
          <p className="text-gray-400 mt-2 text-base">AI-powered search</p>
        </div>

        {/* Search input */}
        <div className="w-full">
          <SearchInput onSubmit={handleSubmit} isLoading={false} placeholder="Ask anything..." maxRows={4} />
        </div>

        {/* Example query chips */}
        <div className="flex flex-wrap gap-2 justify-center w-full">
          {EXAMPLE_QUERIES.map(query => (
            <button
              key={query}
              type="button"
              onClick={() => handleSubmit(query)}
              className="bg-[#242424] border border-[#333] rounded-full px-4 py-2 text-sm text-gray-300 hover:border-teal-400/50 hover:text-white transition-colors"
            >
              {query}
            </button>
          ))}
        </div>

        {/* Auth nudge */}
        {!user && (
          <p className="text-gray-500 text-sm">
            <Link to="/login" className="text-teal-400 hover:text-teal-300 transition-colors">
              Sign in
            </Link>{' '}
            to save searches
          </p>
        )}
      </div>

      {showModal && (
        <LoginModal onClose={handleModalClose} onSuccess={handleModalSuccess} />
      )}
    </div>
  )
}
