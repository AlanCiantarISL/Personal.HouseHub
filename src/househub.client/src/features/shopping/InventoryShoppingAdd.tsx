import { useId, useState, type FormEvent } from 'react'
import { PackageOpen, Plus } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import type { InventoryItem } from '../../lib/inventory-prototype'
import { findExactShoppingProduct, searchShoppingProducts, type ShoppingProductDraft } from '../../lib/shopping-add'
import { isHiddenInStore, type ShopTarget } from '../../lib/shops'
import '../../styles/shopping-add.css'

export function InventoryShoppingAdd({ items, categories, onAdd, target, autoFocus = false, disabled = false }: {
  items: InventoryItem[]
  categories: string[]
  onAdd: (draft: ShoppingProductDraft) => void
  target?: ShopTarget
  autoFocus?: boolean
  disabled?: boolean
}) {
  const id = useId()
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [category, setCategory] = useState('')
  const query = name.trim()
  const matches = searchShoppingProducts(items, query)
  const exact = findExactShoppingProduct(items, query)
  const unavailable = (item: InventoryItem) => Boolean(target && isHiddenInStore(item, target.storeId))

  const add = (source?: InventoryItem) => {
    if (!query || disabled || (source && unavailable(source))) return
    onAdd({ name: source?.name ?? query, quantity: Math.max(1, Number(quantity) || 1), sourceItemId: source?.id, category, itemId: crypto.randomUUID(), lineId: crypto.randomUUID() })
    setName('')
    setQuantity('1')
    setCategory('')
  }
  const submit = (event: FormEvent) => { event.preventDefault(); add(exact) }

  return <form className="inventory-shopping-add" onSubmit={submit}>
    <div className="inventory-shopping-add__fields">
      <label className="field"><span>Find or add an item</span><input id={`${id}-name`} value={name} onChange={(event) => setName(event.target.value)} placeholder="Milk, nappies, bin bags…" autoFocus={autoFocus} autoComplete="off" enterKeyHint="done" maxLength={200} disabled={disabled} aria-describedby={`${id}-hint`} /></label>
      <label className="field"><span>Quantity</span><input type="number" min="1" step="1" inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value)} disabled={disabled} /></label>
    </div>
    <p id={`${id}-hint`} className="inventory-shopping-add__hint">Choose from Inventory, or create a new product below.</p>
    {query && <>
      <p className="inventory-shopping-add__hint" role="status">{matches.length ? `${matches.length} inventory ${matches.length === 1 ? 'match' : 'matches'}` : 'No inventory matches yet.'}</p>
      <ul className="inventory-shopping-add__results">
        {matches.slice(0, 20).map((item) => <li key={item.id}>
          <button type="button" onClick={() => add(item)} disabled={disabled || unavailable(item)}>
            <span className="inventory-shopping-add__image" aria-hidden="true">{item.photoUrl ? <img src={item.photoUrl} alt="" /> : <PackageOpen size={22} />}</span>
            <span><strong>{item.name}</strong><small>{unavailable(item) ? 'Only sold at another shop' : [item.brand, item.category, `${item.quantity} ${item.unit} at home`].filter(Boolean).join(' · ')}</small></span>
            <Plus size={19} /><span className="sr-only">Add {item.name} to shopping</span>
          </button>
        </li>)}
      </ul>
      {matches.length > 20 && <p className="inventory-shopping-add__hint">Showing the first 20. Keep typing to narrow your search.</p>}
      {!exact && <label className="field"><span>Category for new product</span><select value={category} onChange={(event) => setCategory(event.target.value)} disabled={disabled}><option value="">Default category</option>{categories.map((value) => <option key={value}>{value}</option>)}</select></label>}
    </>}
    <Button type="submit" icon={<Plus size={17} />} disabled={disabled || !query || Boolean(exact && unavailable(exact))}>
      {exact ? 'Add to shopping' : query ? `Create “${query}” and add to shopping` : 'Add to shopping'}
    </Button>
    {query && !exact && <p className="inventory-shopping-add__hint">New products start with zero in stock. Buying them updates Inventory.</p>}
  </form>
}
