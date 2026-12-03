import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Source } from '../types'
import CitationBadge from './CitationBadge'

interface AnswerMessageProps {
  content: string
  sources: Source[]
  isStreaming: boolean
}

function renderWithCitations(content: string, sources: Source[]) {
  // Split on [N] citation patterns. Odd-indexed segments are citation numbers.
  const parts = content.split(/\[(\d+)\]/)
  return parts.map((part, i) => {
    if (i % 2 === 1) {
      const n = parseInt(part, 10)
      return <CitationBadge key={i} n={n} source={sources[n - 1]} />
    }
    // Empty text segments: skip to avoid empty <ReactMarkdown> calls
    if (!part) return null
    return (
      <ReactMarkdown key={i} remarkPlugins={[remarkGfm]}>
        {part}
      </ReactMarkdown>
    )
  })
}

export default function AnswerMessage({ content, sources, isStreaming }: AnswerMessageProps) {
  return (
    <div className="prose prose-invert prose-sm max-w-none text-white">
      {renderWithCitations(content, sources)}
      {isStreaming && (
        <span className="animate-pulse text-teal-400 font-bold ml-0.5">▍</span>
      )}
    </div>
  )
}
