import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, Info, TriangleAlert, X } from 'lucide-react'

type ToastKind = 'success' | 'info' | 'error'
interface Toast { id: number; message: string; kind: ToastKind; icon?: ReactNode }
interface ToastContextValue { showToast: (message: string, kind?: ToastKind, icon?: ReactNode) => void }

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const showToast = useCallback((message: string, kind: ToastKind = 'info', icon?: ReactNode) => {
    const id = Date.now() + Math.random()
    setToasts((current) => [...current, { id, message, kind, icon }])
    window.setTimeout(() => dismiss(id), 4000)
  }, [dismiss])

  const value = useMemo(() => ({ showToast }), [showToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" aria-live="polite">
        <AnimatePresence>
          {toasts.map((toast) => {
            return (
              <motion.div
                key={toast.id}
                className={`toast toast--${toast.kind}`}
                initial={{ opacity: 0, x: 32 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 24 }}
              >
                {toast.icon ?? (toast.kind === 'success' ? <Check size={19} /> : toast.kind === 'error' ? <TriangleAlert size={19} /> : <Info size={19} />)}
                <span>{toast.message}</span>
                <button onClick={() => dismiss(toast.id)} aria-label="Dismiss message"><X size={17} /></button>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used inside ToastProvider')
  return context
}
