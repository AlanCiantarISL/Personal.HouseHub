import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LockKeyhole } from 'lucide-react'
import { apiRequest, ApiError } from '../../api/client'
import { Dialog } from '../../components/overlays/Dialog'
import { Button } from '../../components/ui/Button'
import { useToast } from '../../components/feedback/ToastProvider'

interface ParentModeSession { token: string; expiresAt: string }
interface ParentModeContextValue {
  active: boolean
  token: string | null
  expiresAt: string | null
  openUnlock: () => void
  /** Continue to the requested form after unlock. Never submit the form automatically. */
  openProtected: (open: () => void) => void
  lock: () => Promise<void>
}

const ParentModeContext = createContext<ParentModeContextValue | null>(null)
const sessionKey = 'househub.parentMode'

function readSession(): ParentModeSession | null {
  try {
    const stored = sessionStorage.getItem(sessionKey)
    if (!stored) return null
    const session = JSON.parse(stored) as ParentModeSession
    return session.token && Date.parse(session.expiresAt) > Date.now() ? session : null
  } catch {
    return null
  }
}

export function ParentModeProvider({ children }: { children: ReactNode }) {
  const { showToast } = useToast()
  const cache = useQueryClient()
  const [session, setSession] = useState(readSession)
  const [unlockOpen, setUnlockOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const nextForm = useRef<(() => void) | null>(null)
  const attempt = useRef<AbortController | null>(null)

  const clearSession = useCallback(() => {
    setSession(null)
    sessionStorage.removeItem(sessionKey)
    cache.removeQueries({ queryKey: ['medicines'] })
  }, [cache])

  const closeUnlock = useCallback(() => {
    attempt.current?.abort()
    attempt.current = null
    nextForm.current = null
    setPin('')
    setBusy(false)
    setUnlockOpen(false)
    setError(null)
  }, [])

  const openUnlock = useCallback(() => {
    setPin('')
    setError(null)
    setUnlockOpen(true)
  }, [])

  const openProtected = useCallback((open: () => void) => {
    if (session && Date.parse(session.expiresAt) > Date.now()) {
      open()
    } else {
      nextForm.current = open
      openUnlock()
    }
  }, [openUnlock, session])

  useEffect(() => {
    if (!session) return
    const expires = Date.parse(session.expiresAt)
    const check = () => { if (Date.now() >= expires) clearSession() }
    const timer = window.setTimeout(clearSession, Math.max(expires - Date.now(), 0))
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
    }
  }, [clearSession, session])

  const unlock = async (event: React.FormEvent) => {
    event.preventDefault()
    if (attempt.current || pin.length < 4) return
    const request = new AbortController()
    attempt.current = request
    setBusy(true)
    setError(null)
    try {
      const next = await apiRequest<ParentModeSession>('/api/parent-mode/unlock', {
        method: 'POST', signal: request.signal, body: JSON.stringify({ pin }),
      })
      if (request.signal.aborted) return
      const open = nextForm.current
      sessionStorage.setItem(sessionKey, JSON.stringify(next))
      setSession(next)
      closeUnlock()
      open?.()
    } catch (reason) {
      if (request.signal.aborted) return
      setError(reason instanceof ApiError && [400, 401, 403].includes(reason.status)
        ? 'That PIN was not recognised. Try again.'
        : 'Could not unlock. Check your connection and try again.')
    } finally {
      if (attempt.current === request) {
        attempt.current = null
        setBusy(false)
      }
    }
  }

  const lock = useCallback(async () => {
    // Hide private content straight away, even if the request has to wait on the network.
    clearSession()
    if (session?.token) {
      try {
        await apiRequest<void>('/api/parent-mode/lock', { method: 'POST', parentModeToken: session.token })
      } catch {
        showToast('Locked here. The server could not confirm the end of this session.', 'info')
        return
      }
    }
    showToast('Parent Mode locked.', 'info')
  }, [clearSession, session?.token, showToast])

  const value = useMemo<ParentModeContextValue>(() => ({
    active: Boolean(session), token: session?.token ?? null, expiresAt: session?.expiresAt ?? null,
    openUnlock, openProtected, lock,
  }), [lock, openUnlock, openProtected, session])

  return <ParentModeContext.Provider value={value}>
    {children}
    <Dialog open={unlockOpen} onClose={closeUnlock} title="Enter Parent Mode" className="parent-mode-dialog" keyboardAware>
      <form className="stack" onSubmit={unlock}>
        <label className="field">
          <span>Parent PIN</span>
          <input type="password" autoFocus inputMode="numeric" pattern="[0-9]*" enterKeyHint="done"
            autoComplete="off" maxLength={8} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
            placeholder="••••" aria-describedby={error ? 'pin-error' : undefined} />
        </label>
        {error && <p className="field-error" id="pin-error" role="alert">{error}</p>}
        <Button type="submit" icon={<LockKeyhole size={18} />} busy={busy} disabled={pin.length < 4}>
          Unlock protected actions
        </Button>
        <p className="form-hint">Use the lock at the top when you’re done.</p>
      </form>
    </Dialog>
  </ParentModeContext.Provider>
}

export function useParentMode() {
  const context = useContext(ParentModeContext)
  if (!context) throw new Error('useParentMode must be used inside ParentModeProvider')
  return context
}
