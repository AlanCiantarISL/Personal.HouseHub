import { CircleAlert, Minus, Plus, RefreshCw, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Pantry } from './usePantry'
import '../../styles/pantry.css'

export function EmptyShelf({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="grocer-empty">
      <Icon aria-hidden="true" size={30} />
      <strong>{title}</strong>
      {children}
    </div>
  )
}

export function WaitingForPantry({ page, pantry }: { page: string; pantry: Pantry }) {
  return <section className="grocer-page" aria-busy={pantry.loading}>
    <h1>{page}</h1>
    {pantry.loading
      ? <p role="status">Getting the household list…</p>
      : <EmptyShelf icon={CircleAlert} title="We couldn’t load your household list.">
          <p>Check your connection and try again.</p>
          <button type="button" className="grocer-btn" onClick={pantry.refresh}><RefreshCw size={17} /> Try again</button>
        </EmptyShelf>}
  </section>
}

export function SaveNotice({ pantry }: { pantry: Pantry }) {
  if (!pantry.unconfirmed) return null
  return <div className="grocer-alert" role="alert">
    <span>We couldn’t confirm that change. Refresh and check before trying again.</span>
    <button type="button" className="grocer-btn" onClick={pantry.refresh}><RefreshCw size={17} /> Refresh</button>
  </div>
}

export function Stepper({ value, label, onChange, disabled, inputLabel, id }: {
  value: number
  label: string
  onChange: (value: number) => void
  disabled?: boolean
  inputLabel?: string
  id?: string
}) {
  return <div className="grocer-step">
    <button type="button" aria-label={'One fewer ' + label} disabled={disabled || value <= 1} onClick={() => onChange(value - 1)}><Minus size={18}/></button>
    {inputLabel
      ? <input id={id} aria-label={inputLabel} min="1" required type="number" step="1" inputMode="numeric" disabled={disabled}
          value={value || ''} onChange={(event) => onChange(Number(event.target.value))} />
      : <strong>{value}</strong>}
    <button type="button" aria-label={'One more ' + label} disabled={disabled} onClick={() => onChange(value + 1)}><Plus size={18}/></button>
  </div>
}
