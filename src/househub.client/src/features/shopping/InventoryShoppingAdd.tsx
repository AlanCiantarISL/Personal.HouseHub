import { useId, useState, type FormEvent } from 'react'
import { PackageOpen, Plus } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import type { InventoryItem } from '../../lib/inventory-prototype'
import { exactShoppingProducts, searchShoppingProducts, type ShoppingProductDraft } from '../../lib/shopping-add'
import { isHiddenInStore, type ShopTarget } from '../../lib/shops'
import '../../styles/shopping-add.css'

export function InventoryShoppingAdd({ items, categories, onAdd, target, autoFocus = false, disabled = false }: {
  items: InventoryItem[]
  categories: string[]
  onAdd: (draft: ShoppingProductDraft) => void | Promise<boolean>
  target?: ShopTarget
  autoFocus?: boolean
  disabled?: boolean
}) {
  const id = useId()
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [notSaved, setNotSaved] = useState(false)
  const [quantity, setQuantity] = useState('1')
  const [category, setCategory] = useState('')
  const query = name.trim()
  const matches = searchShoppingProducts(items, query)
  const exactMatches = query ? exactShoppingProducts(items, query) : []
  const exact = exactMatches[0]
  const chooseProduct = exactMatches.length > 1
  const unavailable = (item: InventoryItem) => Boolean(target && isHiddenInStore(item, target.storeId))

  const add = async (source?: InventoryItem) => {
    const count = Number(quantity)
    if (!query || disabled || saving || (source && unavailable(source))) return
    if (!Number.isSafeInteger(count) || count < 1) return
    setSaving(true)
    setNotSaved(false)
    try {
      const confirmed = await onAdd({
        name: source?.name ?? query, quantity: count, sourceItemId: source?.id,
        category, itemId: crypto.randomUUID(), lineId: crypto.randomUUID(),
      })
      if (confirmed === false) {
        setNotSaved(true)
        return
      }
      setName('')
      setQuantity('1')
      setCategory('')
    } catch {
      setNotSaved(true)
    } finally {
      setSaving(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!chooseProduct) void add(exact)
  }

  return <form className="inventory-shopping-add" onSubmit={submit}>
    <div className="inventory-shopping-add__fields">
      <label className="field"><span>Find or add an item</span><input id={`${id}-name`} value={name} onChange={(event) => { setNotSaved(false); setName(event.target.value) }}
        onKeyDown={(event) => {
          // A partial search with visible matches is not consent to create another product.
          if (event.key === 'Enter' && matches.length && !exact) event.preventDefault()
        }} placeholder="Milk, nappies, bin bags…" autoFocus={autoFocus} autoComplete="off" enterKeyHint="done" maxLength={200} disabled={disabled || saving} aria-describedby={`${id}-hint`} /></label>
      <label className="field"><span>Quantity</span><input type="number" min="1" step="1" inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value)} disabled={disabled || saving} /></label>
    </div>
    <p id={`${id}-hint`} className="inventory-shopping-add__hint">Choose an existing product or type a new one.</p>
    {query && <>
      <p className="inventory-shopping-add__hint" role="status">{matches.length ? `${matches.length} inventory ${matches.length === 1 ? 'match' : 'matches'}` : 'No inventory matches yet.'}</p>
      <ul className="inventory-shopping-add__results">
        {matches.slice(0, 20).map((item) => <li key={item.id}>
          <button type="button" onClick={() => add(item)} disabled={disabled || saving || unavailable(item) || !Number.isSafeInteger(Number(quantity)) || Number(quantity) < 1}>
            <span className="inventory-shopping-add__image" aria-hidden="true">{item.photoUrl ? <img src={item.photoUrl} alt="" /> : <PackageOpen size={22} />}</span>
            <span><strong>{item.name}</strong><small>{unavailable(item) ? 'Only sold at another shop' : [item.brand, item.packageSize, item.category, `${item.quantity} ${item.unit} at home`].filter(Boolean).join(' · ')}</small></span>
            <Plus size={19} /><span className="sr-only">Add {item.name} to shopping</span>
          </button>
        </li>)}
      </ul>
      {matches.length > 20 && <p className="inventory-shopping-add__hint">Showing the first 20. Keep typing to narrow your search.</p>}
      {!exact && <label className="field"><span>Category for new product</span><select value={category} onChange={(event) => setCategory(event.target.value)} disabled={disabled || saving}><option value="">Default category</option>{categories.map((value) => <option key={value}>{value}</option>)}</select></label>}
    </>}
    {notSaved && <p className="field-error" role="alert">Could not confirm this addition. Check the shared list before retrying.</p>}
    {chooseProduct && <p className="inventory-shopping-add__hint">Choose a brand or size above so the right product goes on the list.</p>}
    {query && !chooseProduct && <Button type="submit" busy={saving} icon={<Plus size={17} />} disabled={disabled || saving || !query || Boolean(exact && unavailable(exact))}>
      {exact ? 'Add to shopping' : query ? `Create “${query}” and add to shopping` : 'Add to shopping'}
    </Button>}
    {query && !exact && <p className="inventory-shopping-add__hint">New products start with zero in stock. Buying them updates Inventory.</p>}
  </form>
}
