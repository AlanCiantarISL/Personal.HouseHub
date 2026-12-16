import type { HTMLAttributes, ReactNode } from 'react'

interface CardProps extends HTMLAttributes<HTMLElement> {
  children: ReactNode
  as?: 'article' | 'section' | 'div'
}

export function Card({ children, as: Component = 'article', className = '', ...props }: CardProps) {
  return (
    <Component className={`card ${className}`} {...props}>
      {children}
    </Component>
  )
}

interface CardHeaderProps {
  eyebrow?: string
  title: string
  action?: ReactNode
}

export function CardHeader({ eyebrow, title, action }: CardHeaderProps) {
  return (
    <header className="card-header">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
      </div>
      {action}
    </header>
  )
}

