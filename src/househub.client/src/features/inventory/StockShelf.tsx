import { CalendarDays, Check, ChevronRight, Minus, Plus, ShoppingBasket } from 'lucide-react'
import { getInventoryStatus, type InventoryFilter, type InventoryItem } from '../../lib/inventory-prototype'
import { dateToCheck, stockDateLabel } from '../../lib/stock-dates'
import { ProductMark } from './GroceryArt'

export function StockFilters({ items, today, active, onChange }: {
  items: InventoryItem[]
  today: number
  active: InventoryFilter
  onChange: (value: InventoryFilter) => void
}) {
  const values = {
    all: items.length,
    low: items.filter((item) => getInventoryStatus(item) === 'low').length,
    out: items.filter((item) => item.quantity === 0).length,
    dates: items.filter((item) => dateToCheck(item, today)).length,
  }
  const filters: [InventoryFilter, string][] = [['all', 'All items'], ['low', 'Low'], ['out', 'Out'], ['dates', 'Check dates']]
  return <section className="stock-filters" aria-label="Inventory filters">
    {filters.map(([id, label]) => <button key={id} type="button" className={'stock-filter stock-filter--' + id}
      aria-pressed={id === active} onClick={() => onChange(active === id ? 'all' : id)}>
      <strong>{values[id]}</strong><span>{label}</span>
    </button>)}
  </section>
}

export function StockCard({ item, today, highlight, onList, disabled, onEdit, onCount, onAdd }: {
  item: InventoryItem
  today: number
  highlight: boolean
  onList: boolean
  disabled: boolean
  onEdit: () => void
  onCount: (delta: number) => void
  onAdd: () => void
}) {
  const status = getInventoryStatus(item)
  const info = [item.brand, item.packageSize, item.category].filter(Boolean).join(' · ')
  return <article className={'inventory-item stock-card stock-card--' + status + (highlight ? ' is-highlighted' : '')}
    data-inventory-id={item.id}>
    <button className="stock-card__detail" type="button" onClick={onEdit} aria-label={'Edit ' + item.name}>
      <ProductMark item={item} />
      <span className="grocer-product">
        <strong>{item.name}</strong>
        <small>{info}</small>
        {item.expiresOn && item.quantity > 0 && <small className={dateToCheck(item, today) ? 'stock-date is-due' : 'stock-date'}>
          <CalendarDays size={14} /> {stockDateLabel(item.expiresOn, today)}
        </small>}
      </span>
      <ChevronRight className="stock-card__arrow" size={18} />
    </button>
    <div className="stock-card__actions">
      <div className="grocer-step" role="group" aria-label={item.name + ' in stock'}>
        <button type="button" disabled={disabled || item.quantity <= 0} onClick={() => onCount(-1)}
          aria-label={'Use one ' + item.name}><Minus size={18}/></button>
        <strong>{item.quantity} <span>{item.unit}</span></strong>
        <button type="button" disabled={disabled} onClick={() => onCount(1)}
          aria-label={'Add one ' + item.name}><Plus size={18}/></button>
      </div>
      <button type="button" className={'stock-card__list' + (onList ? ' is-added' : '')}
        aria-label={onList ? item.name + ' on shopping list' : 'Add ' + item.name + ' to shopping list'}
        disabled={disabled || onList} onClick={onAdd}>
        {onList ? <><Check size={17} /> On list</> : <><ShoppingBasket size={17} /> Add to list</>}
      </button>
    </div>
    {status !== 'stocked' && <span className="stock-state">{status === 'out' ? 'Out' : 'Low'}</span>}
  </article>
}
