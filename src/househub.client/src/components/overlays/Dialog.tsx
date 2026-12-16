import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { ModalBase } from './ModalBase'

interface DialogProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  className?: string
  keyboardAware?: boolean
}

export function Dialog({ open, onClose, title, description, children, className = '', keyboardAware = false }: DialogProps) {
  const titleId = `dialog-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <ModalBase open={open} onClose={onClose} panelClassName={`dialog ${className}`.trim()} labelledBy={titleId} keyboardAware={keyboardAware}>
      <header className="overlay-header">
        <div>
          <p className="eyebrow">House Hub</p>
          <h2 id={titleId}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Close dialog">
          <X size={22} />
        </button>
      </header>
      <div className="overlay-body">{children}</div>
    </ModalBase>
  )
}
