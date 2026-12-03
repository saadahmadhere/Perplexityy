import type { Message, Source } from '../types'
import AnswerMessage from './AnswerMessage'
import SourcePill from './SourcePill'

interface MessageThreadProps {
  messages: Message[]
  streamingContent: string
  isLoading: boolean
  activeSources: Source[]
}

function SkeletonLoader() {
  return (
    <div className="mt-4">
      <div className="animate-pulse space-y-3">
        <div className="h-4 bg-[#333] rounded w-3/4" />
        <div className="h-4 bg-[#333] rounded w-1/2" />
        <div className="h-4 bg-[#333] rounded w-2/3" />
      </div>
      <p className="text-gray-400 text-sm mt-3">Searching the web...</p>
    </div>
  )
}

function SourcesRow({ sources }: { sources: Source[] }) {
  if (sources.length === 0) return null
  return (
    <div className="flex flex-wrap gap-2 mb-3">
      {sources.map((source, i) => (
        <SourcePill key={source.url + i} source={source} index={i + 1} />
      ))}
    </div>
  )
}

export default function MessageThread({
  messages,
  streamingContent,
  isLoading,
  activeSources,
}: MessageThreadProps) {
  const isStreamingNow = isLoading && streamingContent.length > 0
  const isSearching = isLoading && streamingContent.length === 0 && activeSources.length === 0
  const hasSourcesOnly = isLoading && streamingContent.length === 0 && activeSources.length > 0

  return (
    <div className="space-y-6">
      {messages.map(message => (
        <div key={message.id}>
          {message.role === 'user' ? (
            /* User message — right-aligned */
            <div className="flex justify-end">
              <div className="bg-[#242424] border border-[#333] rounded-xl px-4 py-3 max-w-[80%] text-white text-sm">
                {message.content}
              </div>
            </div>
          ) : (
            /* Completed assistant message */
            <div>
              {/* Mobile: horizontal scroll sources row */}
              {message.sources && message.sources.length > 0 && (
                <div className="lg:hidden overflow-x-auto pb-2 mb-3">
                  <div className="flex gap-2 w-max">
                    {message.sources.map((source, i) => (
                      <SourcePill key={source.url + i} source={source} index={i + 1} />
                    ))}
                  </div>
                </div>
              )}
              <AnswerMessage
                content={message.content}
                sources={message.sources ?? []}
                isStreaming={false}
              />
            </div>
          )}
        </div>
      ))}

      {/* Live streaming state */}
      {isLoading && (
        <div>
          {isSearching && <SkeletonLoader />}

          {hasSourcesOnly && (
            <div>
              {/* Mobile sources row for streaming */}
              <div className="lg:hidden overflow-x-auto pb-2 mb-3">
                <div className="flex gap-2 w-max">
                  {activeSources.map((source, i) => (
                    <SourcePill key={source.url + i} source={source} index={i + 1} />
                  ))}
                </div>
              </div>
              <p className="text-gray-400 text-sm">Reading sources...</p>
            </div>
          )}

          {isStreamingNow && (
            <div>
              {/* Mobile sources row for streaming */}
              <div className="lg:hidden overflow-x-auto pb-2 mb-3">
                <div className="flex gap-2 w-max">
                  {activeSources.map((source, i) => (
                    <SourcePill key={source.url + i} source={source} index={i + 1} />
                  ))}
                </div>
              </div>
              <AnswerMessage
                content={streamingContent}
                sources={activeSources}
                isStreaming={true}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
