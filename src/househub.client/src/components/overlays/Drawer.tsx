import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { ModalBase } from './ModalBase'

interface DrawerProps {
  open: boolean
  onClose: () => void
  title: string
  eyebrow?: string
  className?: string
  bodyClassName?: string
  keyboardAware?: boolean
  children: ReactNode
}

export function Drawer({
  open,
  onClose,
  title,
  eyebrow = 'Quick action',
  className = '',
  bodyClassName = '',
  keyboardAware = true,
  children,
}: DrawerProps) {
  const titleId = `drawer-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return (
    <ModalBase
      open={open}
      onClose={onClose}
      panelClassName={`drawer ${className}`.trim()}
      labelledBy={titleId}
      keyboardAware={keyboardAware}
    >
      <header className="overlay-header">
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h2 id={titleId}>{title}</h2>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Close drawer">
          <X size={22} />
        </button>
      </header>
      <div className={`overlay-body ${bodyClassName}`.trim()}>{children}</div>
    </ModalBase>
  )
}
