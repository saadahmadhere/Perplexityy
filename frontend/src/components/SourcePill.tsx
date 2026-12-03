import type { Source } from '../types'

interface SourcePillProps {
  source: Source
  index: number
}

export default function SourcePill({ source, index }: SourcePillProps) {
  let hostname = ''
  try {
    hostname = new URL(source.url).hostname.replace('www.', '')
  } catch {
    hostname = source.url
  }

  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      title={source.title}
      className="bg-[#242424] border border-[#333] rounded-full px-3 py-1 text-sm text-gray-300 flex items-center gap-1.5 hover:border-teal-400/50 transition-colors no-underline flex-shrink-0"
    >
      {/* Index circle */}
      <span className="inline-flex items-center justify-center w-4 h-4 text-[10px] font-bold bg-teal-400/20 text-teal-400 rounded-full flex-shrink-0">
        {index}
      </span>
      {/* Favicon */}
      {source.favicon && (
        <img
          src={source.favicon}
          alt=""
          className="w-3 h-3 flex-shrink-0"
          onError={e => {
            e.currentTarget.style.display = 'none'
          }}
        />
      )}
      {/* Domain */}
      <span className="truncate max-w-[120px]">{hostname}</span>
    </a>
  )
}
