import { useState, type FormEvent } from 'react'
import { Check, Maximize2, Route, Trash2 } from 'lucide-react'
import { Drawer } from '../../components/overlays/Drawer'
import { useToast } from '../../components/feedback/ToastProvider'
import { ProductMark } from '../inventory/GroceryArt'
import { SaveNotice, Stepper } from '../inventory/PantryUI'
import type { Pantry } from '../inventory/usePantry'
import type { InventoryItem } from '../../lib/inventory-prototype'
import type { ShoppingLine } from '../../lib/shopping-list'
import { recordBasketPurchase } from '../../lib/scan-purchase'
import { formatAisleOption, readPlacement, usesAisles, type ShopTarget } from '../../lib/shops'
import { editLine } from './trip-edits'

export function PickProduct({ line, target, pantry, onClose, onPicked }: {
  line: ShoppingLine
  target: ShopTarget
  pantry: Pantry
  onClose: () => void
  onPicked: (id: string, label: string) => void
}) {
  const { showToast } = useToast()
  const [quantity, setQuantity] = useState(1)
  const [expiresOn, setExpiresOn] = useState('')
  const valid = Number.isSafeInteger(quantity) && quantity > 0
  const blocked = pantry.busy || pantry.unconfirmed
  const remaining = line.item.quantity - quantity
  const confirm = async (event: FormEvent) => {
    event.preventDefault()
    if (!line.source || !valid || blocked) return
    const receiptId = crypto.randomUUID()
    const purchase = {
      item: line.source, wanted: line.item, storeId: target.storeId, receiptId,
      boughtAt: new Date().toISOString(), quantity, expiresOn,
    }
    const updated = await pantry.save((current) => recordBasketPurchase(current, purchase))
    if (updated?.shopping.some((entry) => entry.id === receiptId && entry.bought)) {
      navigator.vibrate?.(35)
      onPicked(receiptId, quantity + ' × ' + line.displayName)
    } else if (updated) {
      showToast('Stock or list changed. Check the latest quantity.', 'error')
    }
    onClose()
  }

  return <Drawer open className="grocer-sheet grocer-sheet--buy" title={line.displayName} eyebrow={target.name} onClose={onClose}>
    <form className="grocer-form" onSubmit={confirm}>
      <ProductPreview line={line} />
      <div className="trip-quantity">
        <Stepper label={line.displayName} value={quantity} inputLabel={'Quantity of ' + line.displayName + ' bought'}
          onChange={setQuantity} disabled={blocked} />
        {line.item.quantity > 1 && <button className="grocer-btn" type="button" disabled={blocked}
          onClick={() => setQuantity(quantity === line.item.quantity ? 1 : line.item.quantity)}>
          {quantity === line.item.quantity ? 'Just one' : 'All ' + line.item.quantity}
        </button>}
      </div>
      <label className="field">
        <span>Expiry <small>(optional)</small></span>
        <input type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} />
        {line.source?.expiresOn && <small className="grocer-note">
          {expiresOn && expiresOn !== line.source.expiresOn ? 'Replaces' : 'Keeps'} the saved date for this product: {line.source.expiresOn}.
        </small>}
      </label>
      <p className="buy-prompt__effect" role="status">{valid && line.source
        ? (line.source.quantity + quantity) + ' at home · ' + (remaining > 0 ? remaining + ' left to buy'
          : remaining < 0 ? -remaining + ' extra' : 'All picked up')
        : 'Enter a whole number above zero.'}</p>
      <button className="grocer-btn grocer-btn--primary" disabled={!valid || blocked}>
        <Check size={18} />{pantry.busy ? 'Saving…' : 'Add ' + quantity + ' to basket'}
      </button>
    </form>
  </Drawer>
}

export function EditRequest({ line, target, pantry, onClose, onPlace, onWalk, visible }: {
  visible: boolean
  line: ShoppingLine
  target?: ShopTarget
  pantry: Pantry
  onClose: () => void
  onPlace?: (item: InventoryItem, aisleId?: string) => void
  onWalk?: () => void
}) {
  const { showToast } = useToast()
  const [name, setName] = useState(line.displayName)
  const [quantity, setQuantity] = useState(line.item.quantity)
  const [removing, setRemoving] = useState(false)
  const disabled = pantry.busy || pantry.unconfirmed
  const clean = name.trim().replace(/\s+/g, ' ')
  const source = pantry.placed.items.find((item) => item.id === line.source?.id)
  const change = async (remove: boolean) => {
    if (disabled) return
    if (!remove && clean === line.displayName && quantity === line.item.quantity) return onClose()
    let applied = false
    const saved = await pantry.save((current) => {
      const updated = editLine(current, line.item, remove ? 'remove' : { name: clean, quantity })
      applied = updated !== current
      return updated
    })
    if (!saved) return
    if (!applied) showToast('This item changed. Check the latest list.', 'info')
    onClose()
  }

  return <Drawer open={visible} className="grocer-sheet" title="List item" eyebrow={target?.name ?? 'Shopping'} onClose={onClose}>
    <form className="grocer-form" onSubmit={(event) => { event.preventDefault(); void change(false) }}>
      <SaveNotice pantry={pantry} />
      <ProductPreview line={line} />
      <label className="field">
        <span>Item name</span>
        <input value={name} onChange={(event) => setName(event.target.value)} required maxLength={200} />
        {line.source && <small className="grocer-note">The name also changes in Inventory.</small>}
      </label>
      <div className="trip-quantity">
        <strong>To buy</strong>
        <Stepper label={line.displayName} value={quantity} inputLabel="Quantity" onChange={setQuantity} disabled={disabled} />
      </div>
      {source && target && onPlace && onWalk && usesAisles(target) && <>
        <label className="field">
          <span>Aisle in {target.name}</span>
          <select aria-label={'Aisle in ' + target.name} value={readPlacement(source, target.storeId) ?? ''} disabled={disabled}
            onChange={(event) => onPlace(source, event.target.value || undefined)}>
            <option value="">Not placed</option>
            {target.aisles.map((aisle) => <option value={aisle.id} key={aisle.id}>{formatAisleOption(aisle)}</option>)}
          </select>
          <small className="grocer-note">Aisle changes save straight away for every trip.</small>
        </label>
        <button className="grocer-btn" type="button" onClick={onWalk} disabled={disabled}><Route size={17} /> Edit walking order</button>
      </>}
      <button className="grocer-btn grocer-btn--primary" disabled={disabled || !clean || quantity < 1 || !Number.isSafeInteger(quantity)}>
        Save changes
      </button>
      {!removing ? <button className="grocer-btn grocer-btn--quiet" type="button" onClick={() => setRemoving(true)}>
        <Trash2 size={16}/> Remove from list
      </button> : <div className="grocer-pair">
        <button type="button" className="grocer-btn" onClick={() => setRemoving(false)}>Keep item</button>
        <button type="button" className="grocer-btn grocer-btn--danger" disabled={disabled} onClick={() => void change(true)}>Remove item</button>
      </div>}
    </form>
  </Drawer>
}

function ProductPreview({ line }: { line: ShoppingLine }) {
  const [expanded, setExpanded] = useState(false)
  const product = line.source
  return <div className="trip-preview">
    {product?.photoUrl ?
      <button className={expanded ? 'trip-zoom is-open' : 'trip-zoom'} type="button"
        aria-label={(expanded ? 'Shrink photo of ' : 'Show a larger photo of ') + line.displayName}
        aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <ProductMark item={product} /><Maximize2 size={16} />
      </button> : <ProductMark item={product} />}
    <span className="grocer-product">
      <strong>{[product?.brand, product?.packageSize].filter(Boolean).join(' · ') || line.displayName}</strong>
      <small>{product ? product.quantity + ' at home · ' + line.item.quantity + ' on your list' : 'Only on your shopping list'}</small>
    </span>
  </div>
}
