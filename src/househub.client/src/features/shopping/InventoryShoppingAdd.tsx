import { useId, useRef, useState, type FormEvent } from 'react'
import { Plus, Search, X } from 'lucide-react'
import type { InventoryItem } from '../../lib/inventory-prototype'
import { exactShoppingProducts, searchShoppingProducts, type ShoppingProductDraft } from '../../lib/shopping-add'
import { isHiddenInStore, type ShopTarget } from '../../lib/shops'
import { ProductMark } from '../inventory/GroceryArt'
import { Stepper } from '../inventory/PantryUI'
import '../../styles/shopping-add.css'

export function InventoryShoppingAdd({ items, categories, onAdd, target, autoFocus = false, disabled = false }: {
  items: InventoryItem[]
  categories: string[]
  onAdd: (draft: ShoppingProductDraft) => void | Promise<boolean>
  target?: ShopTarget
  autoFocus?: boolean
  disabled?: boolean
}) {
  const hint = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [notSaved, setNotSaved] = useState(false)
  const [quantity, setQuantity] = useState(1)
  const [category, setCategory] = useState('')
  const query = name.trim()
  const matches = searchShoppingProducts(items, query)
  const exact = query ? exactShoppingProducts(items, query) : []
  const unavailable = (item: InventoryItem) => Boolean(target && isHiddenInStore(item, target.storeId))
  const blocked = disabled || saving
  const valid = Number.isSafeInteger(quantity) && quantity > 0

  const clear = () => {
    setNotSaved(false)
    setName('')
    setQuantity(1)
    setCategory('')
    inputRef.current?.focus()
  }

  const add = async (source?: InventoryItem) => {
    if (!query || disabled || pending.current || !valid || (source && unavailable(source))) return
    pending.current = true
    setSaving(true)
    setNotSaved(false)
    try {
      const confirmed = await onAdd({
        name: source?.name ?? query, quantity, sourceItemId: source?.id,
        category, itemId: crypto.randomUUID(), lineId: crypto.randomUUID(),
      })
      if (confirmed === false) setNotSaved(true)
      else clear()
    } catch {
      setNotSaved(true)
    } finally {
      pending.current = false
      setSaving(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (exact.length <= 1) void add(exact[0])
  }

  return <form className="market-find" onSubmit={submit}>
    <div className="market-find__bar">
      <Search size={20} aria-hidden="true" />
      <input ref={inputRef} aria-label="Find or add an item" placeholder="Find or add an item" value={name}
        onChange={(event) => { setNotSaved(false); setName(event.target.value) }}
        onKeyDown={(event) => {
          // A partial search is not consent to create another product.
          if (event.key === 'Enter' && matches.length && !exact.length) event.preventDefault()
          if (event.key === 'Escape' && query) { event.preventDefault(); event.stopPropagation(); clear() }
        }} autoFocus={autoFocus} autoComplete="off" enterKeyHint="done" maxLength={200} readOnly={blocked} aria-describedby={query ? hint : undefined} />
      {name && <button aria-label="Clear item search" disabled={saving} type="button" onClick={clear}><X size={19} /></button>}
    </div>
    {query && <>
      {exact.length === 1 && <button type="submit" hidden disabled={blocked || !valid || unavailable(exact[0]!)}>Add</button>}
      <div className="market-find__qty">
        <label htmlFor={hint + '-count'}>How many?</label>
        <Stepper label={query} inputLabel="Quantity" id={hint + '-count'} value={quantity} onChange={setQuantity} disabled={blocked} />
      </div>
      {notSaved && <p className="field-error" role="alert">Couldn’t confirm this addition. Check the shared list before retrying.</p>}
      <p className="market-find__hint" role="status" id={hint}>
        {exact.length > 1 ? 'Pick the right brand or size.' : matches.length ? 'From your inventory' : 'Not in your inventory yet.'}
      </p>
      {matches.length > 0 && <ul className="market-find__results">
        {matches.slice(0, 20).map((item) => <li key={item.id}>
          <button type="button" onClick={() => add(item)} disabled={blocked || unavailable(item) || !valid}>
            <ProductMark item={item} />
            <span><strong>{item.name}</strong><small>{unavailable(item) ? 'Only sold at another shop'
              : [item.brand, item.packageSize, item.category, item.quantity + ' at home'].filter(Boolean).join(' · ')}</small></span>
            <Plus size={19} aria-hidden="true" /><span className="sr-only">Add {item.name} to shopping</span>
          </button>
        </li>)}
      </ul>}
      {matches.length > 20 && <p className="market-find__hint">Keep typing to narrow your search.</p>}
      {!exact.length && <div className="market-find__new">
        <label className="field"><span>Category for new product</span>
          <select value={category} onChange={(event) => setCategory(event.target.value)} disabled={blocked}>
            <option value="">Default category</option>{categories.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <button className="grocer-btn grocer-btn--primary" disabled={blocked || !valid}>
          <Plus size={18}/><span>Create “{query}” and add to list</span>
        </button>
        <small>Starts at zero in Inventory. Buying it updates your stock.</small>
      </div>}
    </>}
  </form>
}
