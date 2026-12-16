import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { LockKeyhole } from 'lucide-react'
import { apiRequest } from '../../api/client'
import { Dialog } from '../../components/overlays/Dialog'
import { Button } from '../../components/ui/Button'
import { useToast } from '../../components/feedback/ToastProvider'

interface ParentModeSession { token: string; expiresAt: string }
interface ParentModeContextValue {
  active: boolean
  token: string | null
  expiresAt: string | null
  openUnlock: () => void
  lock: () => Promise<void>
}

const ParentModeContext = createContext<ParentModeContextValue | null>(null)

export function ParentModeProvider({ children }: { children: ReactNode }) {
  const { showToast } = useToast()
  const [session, setSession] = useState<ParentModeSession | null>(() => {
    const stored = sessionStorage.getItem('househub.parentMode')
    if (!stored) return null
    try {
      const parsed = JSON.parse(stored) as ParentModeSession
      return new Date(parsed.expiresAt) > new Date() ? parsed : null
    } catch {
      return null
    }
  })
  const [unlockOpen, setUnlockOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const clearSession = useCallback(() => {
    setSession(null)
    sessionStorage.removeItem('househub.parentMode')
  }, [])

  const closeUnlock = useCallback(() => {
    setUnlockOpen(false)
    setError(null)
  }, [])

  const openUnlock = useCallback(() => {
    setPin('')
    setError(null)
    setUnlockOpen(true)
  }, [])

  useEffect(() => {
    if (!session) return
    const delay = Math.max(new Date(session.expiresAt).getTime() - Date.now(), 0)
    const timeout = window.setTimeout(clearSession, delay)
    return () => window.clearTimeout(timeout)
  }, [clearSession, session])

  const unlock = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const nextSession = await apiRequest<ParentModeSession>('/api/parent-mode/unlock', {
        method: 'POST',
        body: JSON.stringify({ pin }),
      })
      setSession(nextSession)
      sessionStorage.setItem('househub.parentMode', JSON.stringify(nextSession))
      setPin('')
      closeUnlock()
      showToast(`Parent Mode is active until ${new Date(nextSession.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`, 'success')
    } catch {
      setError('That PIN was not recognised.')
    } finally {
      setBusy(false)
    }
  }

  const lock = useCallback(async () => {
    if (session?.token) {
      await apiRequest<void>('/api/parent-mode/lock', {
        method: 'POST',
        parentModeToken: session.token,
      }).catch(() => undefined)
    }
    clearSession()
    showToast('Parent Mode locked.', 'info')
  }, [clearSession, session?.token, showToast])

  const value = useMemo<ParentModeContextValue>(() => ({
    active: Boolean(session),
    token: session?.token ?? null,
    expiresAt: session?.expiresAt ?? null,
    openUnlock,
    lock,
  }), [lock, openUnlock, session])

  return (
    <ParentModeContext.Provider value={value}>
      {children}
      <Dialog
        open={unlockOpen}
        onClose={closeUnlock}
        title="Enter Parent Mode"
        description="Unlock protected actions for the configured session. You can lock again at any time."
        className="parent-mode-dialog"
        keyboardAware
      >
        <form className="stack" onSubmit={unlock}>
          <label className="field">
            <span>Parent PIN</span>
            <input
              autoFocus
              inputMode="numeric"
              pattern="[0-9]*"
              enterKeyHint="done"
              autoComplete="off"
              maxLength={8}
              value={pin}
              onChange={(event) => setPin(event.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              aria-describedby={error ? 'pin-error' : undefined}
            />
          </label>
          {error && <p className="field-error" id="pin-error">{error}</p>}
          <Button type="submit" icon={<LockKeyhole size={18} />} busy={busy} disabled={pin.length < 4}>
            Unlock protected actions
          </Button>
          <p className="form-hint">Use the household PIN configured on the House Hub server.</p>
        </form>
      </Dialog>
    </ParentModeContext.Provider>
  )
}

export function useParentMode() {
  const context = useContext(ParentModeContext)
  if (!context) throw new Error('useParentMode must be used inside ParentModeProvider')
  return context
}
