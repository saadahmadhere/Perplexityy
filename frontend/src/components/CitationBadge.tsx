import type { Source } from '../types'

interface CitationBadgeProps {
  n: number
  source: Source | undefined
}

export default function CitationBadge({ n, source }: CitationBadgeProps) {
  if (!source) {
    // n > sources.length — render plain text, never crash
    return <>[{n}]</>
  }

  return (
    <sup
      title={source.title}
      onClick={() => window.open(source.url, '_blank', 'noopener,noreferrer')}
      className="inline-flex items-center justify-center w-4 h-4 text-[10px] font-bold bg-teal-400/20 text-teal-400 rounded cursor-pointer hover:bg-teal-400/40 transition-colors"
    >
      {n}
    </sup>
  )
}
