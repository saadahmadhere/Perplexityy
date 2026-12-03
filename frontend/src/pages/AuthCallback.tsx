import { useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { supabase } from '../lib/supabase'

interface LocationState {
  next?: string
}

export default function AuthCallback() {
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    async function exchange() {
      try {
        const { error } = await supabase.auth.exchangeCodeForSession(window.location.href)
        if (error) throw error
        const state = location.state as LocationState | null
        const next = state?.next ?? '/'
        navigate(next, { replace: true })
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Authentication failed'
        toast.error(msg)
        navigate('/login', { replace: true })
      }
    }

    void exchange()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="bg-[#1a1a1a] min-h-screen flex items-center justify-center">
      <div className="animate-pulse text-gray-400 text-sm">Completing sign-in...</div>
    </div>
  )
}
