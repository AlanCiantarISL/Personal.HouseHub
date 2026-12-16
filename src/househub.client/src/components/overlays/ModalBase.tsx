import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion, useReducedMotion } from 'motion/react'

let openModalCount = 0

interface ModalBaseProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  panelClassName: string
  labelledBy: string
  keyboardAware?: boolean
}

export function ModalBase({ open, onClose, children, panelClassName, labelledBy, keyboardAware = false }: ModalBaseProps) {
  const reduced = useReducedMotion()
  const backdropRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return
    const priorElement = document.activeElement as HTMLElement | null
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
      if (event.key !== 'Tab') return
      const panel = panelRef.current
      if (!panel) return
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )).filter((element) => element.getClientRects().length > 0)
      const first = focusable[0]
      const last = focusable.at(-1)
      if (!first) {
        event.preventDefault()
        panel.focus()
      } else if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    openModalCount += 1
    document.body.classList.add('has-modal')
    window.requestAnimationFrame(() => {
      const panel = panelRef.current
      if (!panel || panel.contains(document.activeElement)) return
      const firstFocusable = panel.querySelector<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      )
      ;(firstFocusable ?? panel).focus()
    })

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      openModalCount = Math.max(0, openModalCount - 1)
      if (openModalCount === 0) document.body.classList.remove('has-modal')
      priorElement?.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open || !keyboardAware || !window.visualViewport) return

    const viewport = window.visualViewport
    const panel = panelRef.current
    const keepFocusedControlVisible = () => {
      const activeElement = document.activeElement
      if (
        !panel
        || !(activeElement instanceof HTMLElement)
        || !panel.contains(activeElement)
        || !activeElement.matches('input, select, textarea')
      ) return

      window.requestAnimationFrame(() => {
        activeElement.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      })
    }
    const updateVisibleViewport = () => {
      const backdrop = backdropRef.current
      if (!backdrop) return
      backdrop.style.setProperty('--modal-viewport-height', `${viewport.height}px`)
      backdrop.style.setProperty('--modal-viewport-top', `${viewport.offsetTop}px`)
      backdrop.style.setProperty('--modal-viewport-width', `${viewport.width}px`)
      backdrop.style.setProperty('--modal-viewport-left', `${viewport.offsetLeft}px`)
      keepFocusedControlVisible()
    }

    updateVisibleViewport()
    viewport.addEventListener('resize', updateVisibleViewport)
    viewport.addEventListener('scroll', updateVisibleViewport)
    panel?.addEventListener('focusin', keepFocusedControlVisible)

    return () => {
      viewport.removeEventListener('resize', updateVisibleViewport)
      viewport.removeEventListener('scroll', updateVisibleViewport)
      panel?.removeEventListener('focusin', keepFocusedControlVisible)
    }
  }, [keyboardAware, open])

  if (!open) return null

  return createPortal(
    <motion.div
      ref={backdropRef}
      className={`modal-backdrop${keyboardAware ? ' modal-backdrop--keyboard-aware' : ''}`}
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose()
      }}
    >
      <motion.div
        ref={panelRef}
        className={panelClassName}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        initial={reduced ? false : { opacity: 0, y: 18, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', damping: 28, stiffness: 340 }}
      >
        {children}
      </motion.div>
    </motion.div>,
    document.body,
  )
}
