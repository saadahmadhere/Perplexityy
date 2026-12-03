import { useRef, useCallback, KeyboardEvent } from 'react'

interface SearchInputProps {
  onSubmit: (query: string) => void
  isLoading: boolean
  placeholder?: string
  maxRows?: number
}

export default function SearchInput({
  onSubmit,
  isLoading,
  placeholder = 'Ask anything...',
  maxRows = 4,
}: SearchInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const autoGrow = useCallback(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    const lineHeight = 24 // px, matches text-base line-height
    const maxHeight = lineHeight * maxRows
    el.style.height = Math.min(el.scrollHeight, maxHeight) + 'px'
  }, [maxRows])

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  function submit() {
    const el = textareaRef.current
    if (!el) return
    const query = el.value.trim()
    if (!query || isLoading) return
    el.value = ''
    el.style.height = 'auto'
    onSubmit(query)
  }

  return (
    <div className="relative w-full">
      <textarea
        ref={textareaRef}
        rows={1}
        disabled={isLoading}
        placeholder={placeholder}
        onInput={autoGrow}
        onKeyDown={handleKeyDown}
        className={[
          'w-full resize-none overflow-hidden',
          'bg-[#242424] border border-[#333] rounded-xl',
          'text-white placeholder-gray-400',
          'px-4 py-3 pr-12 text-base leading-6',
          'focus:ring-2 focus:ring-teal-400 focus:outline-none',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          'transition-all duration-150',
        ].join(' ')}
        style={{ maxHeight: `${maxRows * 24 + 24}px` }}
      />
      <button
        type="button"
        disabled={isLoading}
        onClick={submit}
        aria-label="Submit search"
        className={[
          'absolute right-3 bottom-3',
          'flex items-center justify-center',
          'w-7 h-7 rounded-lg',
          'bg-teal-400 text-[#1a1a1a]',
          'hover:bg-teal-300 transition-colors',
          'disabled:opacity-50 disabled:cursor-not-allowed',
        ].join(' ')}
      >
        {/* Right-pointing arrow SVG */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 20 20"
          fill="currentColor"
          className="w-4 h-4"
        >
          <path
            fillRule="evenodd"
            d="M3 10a.75.75 0 01.75-.75h10.638L10.23 5.29a.75.75 0 111.04-1.08l5.5 5.25a.75.75 0 010 1.08l-5.5 5.25a.75.75 0 11-1.04-1.08l4.158-3.96H3.75A.75.75 0 013 10z"
            clipRule="evenodd"
          />
        </svg>
      </button>
    </div>
  )
}
