import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Camera, Check, ChevronDown, ImagePlus, Trash2 } from 'lucide-react'
import { Drawer } from '../../components/overlays/Drawer'
import type { InventoryItem, ShoppingItem } from '../../lib/inventory-prototype'
import { stripLegacyAislePrefix } from '../../lib/inventory-naming'
import { formatAisleOption, readPlacement, usesAisles, writePlacement } from '../../lib/shops'
import { getBarcodeValidationMessage, normalizeBarcode } from './barcode-lookup'
import { inventoryPhotoTypes, persistInventoryPhoto, readInventoryPhoto } from './inventory-photo'
import { ProductMark } from './GroceryArt'
import { SaveNotice } from './PantryUI'
import type { Pantry } from './usePantry'

export interface EditorStart {
  product?: InventoryItem
  barcode?: string
  linked: ShoppingItem[]
}

export function ProductEditor({ start, categories, pantry, token, onSave, onDelete, onClose }: {
  start: EditorStart
  categories: string[]
  pantry: Pantry
  token: string
  onSave: (item: InventoryItem) => Promise<void>
  onDelete: () => Promise<void>
  onClose: () => void
}) {
  const { product } = start
  // Keep the draft independent of live list refreshes. Only explicitly changed store
  // placements are written, including on products carrying a legacy PAMA aisle.
  const [draft, setDraft] = useState<InventoryItem>(() => product ?? {
    id: crypto.randomUUID(), name: '', barcode: start.barcode, unit: 'items', emoji: '',
    category: categories[0] ?? 'Pantry', quantity: 1, lowAt: 1,
  })
  const [initialPlacements] = useState(() => pantry.placed.items.find((item) => item.id === draft.id))
  const [touched, setTouched] = useState<Record<string, string>>({})
  const [preparing, setPreparing] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const barcodeError = getBarcodeValidationMessage(draft.barcode ?? '')
  const clean = stripLegacyAislePrefix(draft.name.trim())
  const busy = preparing || uploading || pantry.busy
  const blocked = busy || pantry.unconfirmed
  const { stores } = pantry
  const update = (patch: Partial<InventoryItem>) => setDraft((current) => ({ ...current, ...patch }))

  const selectImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!inventoryPhotoTypes.includes(file.type) || file.size > 12 * 1024 * 1024) {
      setError('Choose a photo under 12 MB in JPEG, PNG, WebP or HEIC format.')
      return
    }
    setPreparing(true)
    setError('')
    try {
      update({ photoUrl: await readInventoryPhoto(file) })
    } catch {
      setError('We couldn’t read this photo. Try a JPEG instead.')
    } finally {
      setPreparing(false)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!clean || barcodeError || blocked || removing) return
    setUploading(true)
    setError('')
    try {
      const photoUrl = product?.photoUrl === draft.photoUrl ? draft.photoUrl
        : await persistInventoryPhoto(draft.id, draft.photoUrl ?? '', token)
      const next = {
        ...draft, name: clean, barcode: normalizeBarcode(draft.barcode ?? '') || undefined, photoUrl: photoUrl || undefined,
        unit: draft.unit.trim() || 'items', brand: draft.brand?.trim() || undefined, packageSize: draft.packageSize?.trim() || undefined,
        expiresOn: draft.expiresOn || undefined, onlyAtStoreIds: draft.onlyAtStoreIds?.length ? draft.onlyAtStoreIds : undefined,
      }
      await onSave(stores.reduce<InventoryItem>((entry, store) => Object.hasOwn(touched, store.storeId)
        ? writePlacement(entry, store.storeId, touched[store.storeId] || undefined, store.aisles)
        : entry, next))
    } catch {
      setError('Couldn’t save the product photo. Try again or remove the photo.')
    } finally {
      setUploading(false)
    }
  }

  return <Drawer open className="grocer-sheet" title={product ? 'Edit product' : 'New product'} eyebrow="Inventory" onClose={onClose}>
    <form className="grocer-form stock-editor" onSubmit={submit}>
      <SaveNotice pantry={pantry} />
      <div className="stock-photo">
        <ProductMark item={draft} />
        <div>
          <label className="grocer-btn">
            <Camera size={17} /> Take photo
            <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={selectImage} />
          </label>
          <label className="grocer-btn">
            <ImagePlus size={17} /> Choose photo
            <input type="file" accept={inventoryPhotoTypes.join(',')} disabled={busy} onChange={selectImage} />
          </label>
          {draft.photoUrl && <button className="grocer-btn grocer-btn--quiet" type="button" disabled={busy}
            onClick={() => update({ photoUrl: undefined })}>Remove photo</button>}
        </div>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <label className="field"><span>Name</span>
        <input required value={draft.name} onChange={(event) => update({ name: event.target.value })} placeholder="Dishwasher tablets" />
      </label>
      <div className="stock-fields">
        <label className="field"><span>Category</span>
          <select value={draft.category} onChange={(event) => update({ category: event.target.value })}>
            {[...new Set([...categories, draft.category])].map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="field"><span>Expiry</span>
          <input type="date" value={draft.expiresOn ?? ''} onChange={(event) => update({ expiresOn: event.target.value })} />
        </label>
        <label className="field"><span>Quantity</span>
          <input type="number" step="1" min="0" required inputMode="numeric" value={Number.isFinite(draft.quantity) ? draft.quantity : ''}
            onChange={(event) => update({ quantity: event.target.valueAsNumber })} />
        </label>
        <label className="field"><span>Unit</span>
          <input value={draft.unit} placeholder="packs, bottles" onChange={(event) => update({ unit: event.target.value })} />
        </label>
      </div>
      <label className="field stock-warning"><span>Warn at</span>
        <input type="number" min="0" step="1" required inputMode="numeric" value={Number.isFinite(draft.lowAt) ? draft.lowAt : ''}
          onChange={(event) => update({ lowAt: event.target.valueAsNumber })} />
        <small>When stock drops to this number, we add one to your list. Use zero to switch this off.</small>
      </label>
      <details open={Boolean(start.barcode)}>
        <summary>Brand, barcode &amp; notes <ChevronDown size={18}/></summary>
        <div className="stock-fields">
          <label className="field"><span>Brand</span>
            <input value={draft.brand ?? ''} onChange={(event) => update({ brand: event.target.value })} />
          </label>
          <label className="field"><span>Pack size</span>
            <input value={draft.packageSize ?? ''} placeholder="e.g. 1 L" onChange={(event) => update({ packageSize: event.target.value })} />
          </label>
        </div>
        <label className="field"><span>Barcode</span>
          <input value={draft.barcode ?? ''} inputMode="numeric" onChange={(event) => update({ barcode: event.target.value })} />
        </label>
        <label className="field"><span>Notes</span>
          <input value={draft.note ?? ''} placeholder="Where to find it, preferred size..." onChange={(event) => update({ note: event.target.value })} />
        </label>
      </details>
      {barcodeError && <p className="field-error" role="alert">{barcodeError}</p>}
      {stores.length > 0 && <details>
        <summary>Shops &amp; aisles <ChevronDown size={18}/></summary>
        <div className="stock-fields">
          {stores.filter((store) => usesAisles(store) && store.aisles.length).map((store) =>
            <label key={store.storeId} className="field"><span>{store.name}</span>
              <select value={touched[store.storeId] ?? (initialPlacements && readPlacement(initialPlacements, store.storeId)) ?? ''}
                onChange={(event) => setTouched({ ...touched, [store.storeId]: event.target.value })}>
                <option value="">Not placed</option>
                {store.aisles.map((aisle) => <option value={aisle.id} key={aisle.id}>{formatAisleOption(aisle)}</option>)}
              </select>
            </label>)}
        </div>
        <p>Only sold at</p>
        <small>Leave all unchecked if you can buy it anywhere.</small>
        <div className="stock-fields stock-stores">
          {stores.map((store) => <label key={store.storeId}>
            <input type="checkbox" checked={draft.onlyAtStoreIds?.includes(store.storeId) ?? false} onChange={(event) => update({
              onlyAtStoreIds: event.target.checked ? [...(draft.onlyAtStoreIds ?? []), store.storeId]
                : draft.onlyAtStoreIds?.filter((id) => id !== store.storeId),
            })} />{store.name}
          </label>)}
        </div>
        <button type="button" className="grocer-btn" onClick={() => update({ onlyAtStoreIds: undefined })}>Sold anywhere</button>
      </details>}
      {product && <button className="grocer-btn grocer-btn--quiet" type="button" onClick={() => setRemoving(!removing)}>
        <Trash2 size={17} /> Remove product
      </button>}
      <div className="grocer-footer">
        {removing ? <>
          <p>Remove {product?.name} and any linked shopping entries?</p>
          <div className="grocer-pair">
            <button type="button" className="grocer-btn" onClick={() => setRemoving(false)}>Keep product</button>
            <button type="button" className="grocer-btn grocer-btn--danger" disabled={blocked} onClick={onDelete}>Remove</button>
          </div>
        </> : <button className="grocer-btn grocer-btn--primary" disabled={!clean || !!barcodeError || blocked}>
          <Check size={18} /> {busy ? 'Saving…' : product ? 'Save changes' : 'Add item'}
        </button>}
      </div>
    </form>
  </Drawer>
}
