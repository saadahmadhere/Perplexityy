import { useMemo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Components } from 'react-markdown'
import type { Source } from '../types'
import CitationBadge from './CitationBadge'

interface AnswerMessageProps {
  content: string
  sources: Source[]
  isStreaming: boolean
}

function inlineCitations(text: string, sources: Source[]) {
  const parts = text.split(/\[(\d+)\]/)
  if (parts.length === 1) return text
  return parts.map((part, i) => {
    if (i % 2 === 1) {
      const n = parseInt(part, 10)
      return <CitationBadge key={i} n={n} source={sources[n - 1]} />
    }
    return part || null
  })
}

function processChildren(children: React.ReactNode, sources: Source[]): React.ReactNode {
  return Array.isArray(children)
    ? children.map((child, i) =>
        typeof child === 'string'
          ? <span key={i}>{inlineCitations(child, sources)}</span>
          : child
      )
    : typeof children === 'string'
      ? inlineCitations(children, sources)
      : children
}

function makeComponents(sources: Source[]): Components {
  return {
    p: ({ children }) => <p>{processChildren(children, sources)}</p>,
    li: ({ children }) => <li>{processChildren(children, sources)}</li>,
    h1: ({ children }) => <h1>{processChildren(children, sources)}</h1>,
    h2: ({ children }) => <h2>{processChildren(children, sources)}</h2>,
    h3: ({ children }) => <h3>{processChildren(children, sources)}</h3>,
  }
}

export default function AnswerMessage({ content, sources, isStreaming }: AnswerMessageProps) {
  const components = useMemo(() => makeComponents(sources), [sources])

  return (
    <div className="prose prose-invert prose-sm max-w-none text-white">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {content}
      </ReactMarkdown>
      {isStreaming && (
        <span className="animate-pulse text-teal-400 font-bold ml-0.5">▍</span>
      )}
    </div>
  )
}
