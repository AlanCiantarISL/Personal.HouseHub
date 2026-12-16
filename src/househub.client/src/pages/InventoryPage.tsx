import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  Barcode,
  Camera,
  CalendarClock,
  Check,
  CircleAlert,
  ImagePlus,
  Minus,
  PackageCheck,
  PackageOpen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingBasket,
  Trash2,
} from 'lucide-react'
import { apiRequest } from '../api/client'
import { useToast } from '../components/feedback/ToastProvider'
import { Drawer } from '../components/overlays/Drawer'
import { Button } from '../components/ui/Button'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import { InventoryBarcodeScanner } from '../features/inventory/InventoryBarcodeScanner'
import { persistInventoryPhoto, readInventoryPhoto } from '../features/inventory/inventory-photo'
import {
  createLocalExistingLookup,
  findInventoryBarcodeConflict,
  findInventoryItemByBarcode,
  getBarcodeValidationMessage,
  normalizeBarcode,
  type BarcodeLookupResponse,
} from '../features/inventory/barcode-lookup'
import {
  adjustInventoryQuantity,
  filterInventoryItems,
  getInventoryCategories,
  getInventoryStatus,
  upsertShoppingItem,
  type InventoryFilter,
  type InventoryItem,
  type InventoryPrototypeState,
} from '../lib/inventory-prototype'
import {
  createShopsSeed,
  findAisle,
  formatAisleOption,
  listShopTargets,
  resolveShops,
  writePlacement,
  type ShopsState,
  type ShopTargetOption,
} from '../lib/shops'
import { stripLegacyAislePrefix } from '../lib/inventory-naming'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import { applySharedStateUpdate, type SharedStateUpdate } from '../lib/shared-household-state'
import { applyAutoRestock, isInventoryItemOnShoppingList, listRestockableItems } from '../lib/shopping-list'
import { dateToCheck, localCalendarDay, stockDateLabel } from '../lib/stock-dates'
import { RestockReview } from '../features/inventory/RestockReview'
import '../styles/inventory-page.css'
import '../styles/pantry.css'

const emptyInventoryState = (): InventoryPrototypeState => ({ items: [], shopping: [] })

export function InventoryPage() {
  const inventory = useSharedHouseholdState<InventoryPrototypeState>('inventory', emptyInventoryState)
  const shops = useSharedHouseholdState<ShopsState>('shops', createShopsSeed, { pollIntervalMs: false })
  const state = inventory.value
  // Wrapped once here so every write on this page — using stock, editing or scanning —
  // gets the warn-level check without each call site remembering to ask for it.
  const setState = useCallback(
    (update: SharedStateUpdate<InventoryPrototypeState>) => {
      return inventory.saveValue((current) => applyAutoRestock(current, applySharedStateUpdate(current, update)))
        .catch(() => null)
    },
    [inventory.saveValue],
  )
  const [category, setCategory] = useState<string>('All')
  const [filter, setFilter] = useState<InventoryFilter>('all')
  const [query, setQuery] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const today = localCalendarDay()
  const [editorItem, setEditorItem] = useState<InventoryItem | 'new' | null>(null)
  const [editorSeed, setEditorSeed] = useState<Partial<InventoryItem> | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null)
  const parentMode = useParentMode()
  const { showToast } = useToast()

  const visibleItems = useMemo(
    () => filterInventoryItems(state.items, category, query, filter, today),
    [category, filter, query, state.items, today],
  )
  const availableCategories = useMemo(() => getInventoryCategories(state), [state])
  const stores = useMemo(() => listShopTargets(resolveShops(shops.value, state)), [shops.value, state])
  const restockable = useMemo(() => listRestockableItems(state), [state])
  const lowCount = state.items.filter((item) => item.quantity > 0 && item.quantity <= item.lowAt).length
  const outCount = state.items.filter((item) => item.quantity === 0).length
  const dateCount = state.items.filter((item) => dateToCheck(item, today)).length

  useEffect(() => {
    if (category !== 'All' && !availableCategories.includes(category)) setCategory('All')
  }, [availableCategories, category])

  useEffect(() => {
    if (inventory.saveError) showToast(inventory.saveError.message, 'error')
  }, [inventory.saveError, showToast])

  useEffect(() => {
    if (!highlightedItemId) return
    const frame = window.requestAnimationFrame(() => {
      const element = [...document.querySelectorAll<HTMLElement>('[data-inventory-id]')]
        .find((candidate) => candidate.dataset.inventoryId === highlightedItemId)
      element?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
    const timeout = window.setTimeout(() => setHighlightedItemId(null), 5_000)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timeout)
    }
  }, [highlightedItemId])

  if (inventory.loading) return <InventoryPageLoading />
  if (inventory.error) {
    return (
      <InventoryPageState
        title="Inventory could not be loaded"
        message="House Hub could not reach the shared household inventory. Nothing has been replaced with sample stock."
        action={<Button variant="secondary" icon={<RefreshCw size={17} />} onClick={() => void inventory.refresh()}>Try again</Button>}
      />
    )
  }

  const openProtectedEditor = (item: InventoryItem | 'new') => {
    if (!parentMode.active) {
      showToast('Unlock Parent Mode to manage inventory records.', 'info')
      parentMode.openUnlock()
      return
    }
    setEditorSeed(null)
    setEditorItem(item)
  }

  const openBarcodeScanner = () => {
    if (!parentMode.active) {
      showToast('Unlock Parent Mode to scan products into Inventory.', 'info')
      parentMode.openUnlock()
      return
    }
    setScannerOpen(true)
  }

  const lookupBarcode = async (rawBarcode: string) => {
    const barcode = normalizeBarcode(rawBarcode)
    const existing = findInventoryItemByBarcode(state.items, barcode)
    if (existing) return createLocalExistingLookup(existing)
    return apiRequest<BarcodeLookupResponse>(`/api/inventory/barcodes/${encodeURIComponent(barcode)}`)
  }

  const revealInventoryItem = (item: InventoryItem) => {
    setCategory(item.category)
    setFilter('all')
    setQuery('')
    setHighlightedItemId(item.id)
  }

  const changeQuantity = (id: string, delta: number) => {
    return setState((current) => ({ ...current, items: adjustInventoryQuantity(current.items, id, delta) }))
  }

  const addToShopping = async (item: InventoryItem) => {
    const id = crypto.randomUUID()
    const saved = await setState((current) => {
      const latest = current.items.find((candidate) => candidate.id === item.id)
      if (!latest || isInventoryItemOnShoppingList(current.shopping, latest)) return current
      return { ...current, shopping: upsertShoppingItem(current.shopping, latest, 1, id) }
    })
    if (saved?.shopping.some((line) => line.id === id)) showToast(item.name + ' added to shopping.', 'success')
  }

  const restock = async (selection: ReadonlySet<string>) => {
    const batch = crypto.randomUUID()
    const saved = await setState((current) => ({
      ...current,
      shopping: listRestockableItems(current)
        .filter((item) => selection.has(item.id))
        .reduce((shopping, item, index) => upsertShoppingItem(shopping, item, 1, batch + '-' + index), current.shopping),
    }))
    if (saved) {
      const count = saved.shopping.filter((line) => line.id.startsWith(batch)).length
      setReviewing(false)
      showToast(count ? count + ' added to shopping.' : 'The list is already up to date.', 'success')
    }
  }

  const saveItem = async (item: InventoryItem) => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      return false
    }
    const creatingItem = editorItem === 'new'
    const barcodeError = getBarcodeValidationMessage(item.barcode ?? '')
    if (barcodeError) {
      showToast(barcodeError, 'error')
      return false
    }
    const duplicate = item.barcode
      ? findInventoryBarcodeConflict(state.items, item.barcode, item.id)
      : undefined
    if (duplicate) {
      setEditorItem(null)
      setEditorSeed(null)
      setScannerOpen(false)
      revealInventoryItem(duplicate)
      showToast(`${duplicate.name} already uses that barcode. Opened the existing item instead.`, 'info')
      return false
    }

    let guardedConflict: InventoryItem | undefined
    let stale = false
    const saved = await setState((current) => {
      const latest = current.items.find((candidate) => candidate.id === item.id)
      stale = Boolean(editorItem && editorItem !== 'new' && JSON.stringify(latest) !== JSON.stringify(editorItem))
      if (stale) return current
      guardedConflict = item.barcode
        ? findInventoryBarcodeConflict(current.items, item.barcode, item.id)
        : undefined
      if (guardedConflict) return current
      return {
        ...current,
        items: current.items.some((candidate) => candidate.id === item.id)
          ? current.items.map((candidate) => candidate.id === item.id ? item : candidate)
          : [...current.items, item],
        shopping: current.shopping.map((line) => line.sourceItemId === item.id
          ? { ...line, name: item.name, pamaAisle: item.pamaAisle }
          : line),
      }
    })
    if (!saved) return false
    if (stale) {
      showToast('This item changed on another device. Reopen it before editing.', 'error')
      return false
    }
    if (guardedConflict) {
      setEditorItem(null)
      setEditorSeed(null)
      setScannerOpen(false)
      revealInventoryItem(guardedConflict)
      showToast(`${guardedConflict.name} already uses that barcode. Opened the existing item instead.`, 'info')
      return false
    }
    if (creatingItem) setCategory(item.category)
    setEditorItem(null)
    setEditorSeed(null)
    showToast(`${item.name} saved.`, 'success')
    return true
  }

  const deleteItem = async (id: string) => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      return
    }
    if (!window.confirm('Remove this product and its linked shopping entries?')) return
    const saved = await setState((current) => ({
      ...current,
      items: current.items.filter((item) => item.id !== id),
      shopping: current.shopping.filter((line) => line.sourceItemId !== id),
    }))
    if (!saved) return
    setEditorItem(null)
    showToast('Inventory item removed.', 'info')
  }

  return (
    <div className="page inventory-page">
      <header className="inventory-page__header">
        <div>
          <p className="eyebrow">Household stock</p>
          <h1>Inventory<span className="heading-dot">.</span></h1>
        </div>
        <div className="inventory-page__actions">
          <Link className="button button--secondary" to="/shopping"><ShoppingBasket size={18} /> List</Link>
          <Button className="inventory-page__scan-button" icon={<Barcode size={19} />} onClick={openBarcodeScanner}>Scan</Button>
          <Button icon={<Plus size={18} />} onClick={() => openProtectedEditor('new')}>Add item</Button>
        </div>
      </header>

      {inventory.saveError && <p role="alert" className="pantry-alert">Could not confirm your changes. Check the latest stock before trying again.</p>}

      <section className="inventory-summary" aria-label="Inventory summary">
        <SummaryButton active={filter === 'all'} icon={<PackageOpen size={20} />} value={state.items.length} label="All items" onClick={() => setFilter('all')} />
        <SummaryButton active={filter === 'low'} tone="warning" icon={<CircleAlert size={20} />} value={lowCount} label="Low" onClick={() => setFilter(filter === 'low' ? 'all' : 'low')} />
        <SummaryButton active={filter === 'out'} tone="danger" icon={<Minus size={20} />} value={outCount} label="Out" onClick={() => setFilter(filter === 'out' ? 'all' : 'out')} />
        <SummaryButton active={filter === 'dates'} tone="green" icon={<CalendarClock size={20} />} value={dateCount} label="Check dates" onClick={() => setFilter(filter === 'dates' ? 'all' : 'dates')} />
      </section>

      {restockable.length > 0 && (
        <div className="pantry-restock">
          <span>{restockable.length} low {restockable.length === 1 ? 'item isn’t' : 'items aren’t'} on the list</span>
          <button type="button" onClick={() => setReviewing(true)}>Review</button>
        </div>
      )}
      {reviewing && <RestockReview items={restockable} saving={inventory.saving} failed={Boolean(inventory.saveError)}
        onClose={() => setReviewing(false)} onAdd={restock} />}

      <div className="inventory-toolbar">
        <label className="inventory-search">
          <Search size={18} />
          <span className="sr-only">Search inventory</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, brand or barcode" />
        </label>
        <span role="status">{inventory.saving ? 'Saving…' : visibleItems.length + ' shown'}</span>
      </div>

      <section className="inventory-workspace">
        <nav className="inventory-categories" aria-label="Inventory categories">
          <button className={category === 'All' ? 'is-active' : ''} onClick={() => setCategory('All')}>
            <span>All items</span><small>{state.items.length}</small>
          </button>
          {availableCategories.map((name) => (
            <button className={category === name ? 'is-active' : ''} onClick={() => setCategory(name)} key={name}>
              <span>{name}</span><small>{state.items.filter((item) => item.category === name).length}</small>
            </button>
          ))}
        </nav>

        <main className="inventory-catalog">
          {filter === 'dates' && <p className="inventory-catalog__hint">Expired or due in the next 7 days, earliest first.</p>}
          {state.items.length === 0 ? (
            <div className="inventory-empty">
              <PackageOpen size={34} />
              <strong>Your shared inventory is ready</strong>
              <span>Add the first household item to start tracking what is at home.</span>
              <Button icon={<Plus size={17} />} onClick={() => openProtectedEditor('new')}>Add first item</Button>
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="inventory-empty">
              <PackageCheck size={30} />
              <strong>Nothing matches this view</strong>
              <span>Try another room, search or stock filter.</span>
              <button onClick={() => { setFilter('all'); setQuery(''); setCategory('All') }}>Show all inventory</button>
            </div>
          ) : (
            <div className="inventory-grid">
              <AnimatePresence initial={false}>
                {visibleItems.map((item, index) => (
                  <InventoryCard
                    item={item}
                    index={index}
                    today={today}
                    key={item.id}
                    highlighted={item.id === highlightedItemId}
                    onShoppingList={isInventoryItemOnShoppingList(state.shopping, item)}
                    onChange={changeQuantity}
                    onShop={addToShopping}
                    onEdit={() => openProtectedEditor(item)}
                  />
                ))}
              </AnimatePresence>
            </div>
          )}
        </main>

      </section>

      <InventoryEditor
        item={editorItem === 'new' ? null : editorItem}
        seed={editorItem === 'new' ? editorSeed : null}
        open={editorItem !== null}
        onClose={() => { setEditorItem(null); setEditorSeed(null) }}
        onSave={saveItem}
        onDelete={deleteItem}
        categories={availableCategories}
        stores={stores}
        parentModeToken={parentMode.token}
      />

      <InventoryBarcodeScanner
        open={scannerOpen}
        items={state.items}
        categories={availableCategories}
        onClose={() => setScannerOpen(false)}
        onLookup={lookupBarcode}
        onRefresh={inventory.refresh}
        onSave={async (item) => {
          if (await saveItem(item)) {
            setScannerOpen(false)
            revealInventoryItem(item)
          }
        }}
        onIncrement={async (item) => {
          if (!parentMode.active) {
            parentMode.openUnlock()
            return
          }
          const saved = await changeQuantity(item.id, 1)
          const updated = saved?.items.find((candidate) => candidate.id === item.id)
          if (updated) showToast(updated.name + ' · ' + updated.quantity + ' at home.', 'success')
        }}
        onEdit={(item) => {
          setScannerOpen(false)
          setEditorSeed(null)
          setEditorItem(item)
        }}
        onManualEntry={(barcode) => {
          setScannerOpen(false)
          setEditorSeed({ barcode })
          setEditorItem('new')
        }}
        onExistingFound={revealInventoryItem}
      />

    </div>
  )
}

function SummaryButton({ icon, value, label, tone = '', active = false, onClick }: {
  icon: React.ReactNode
  value: number
  label: string
  tone?: string
  active?: boolean
  onClick: () => void
}) {
  return (
    <button aria-pressed={active} className={`inventory-summary__item inventory-summary__item--${tone} ${active ? 'is-active' : ''}`} onClick={onClick}>
      <span>{icon}</span><strong>{value}</strong><small>{label}</small>
    </button>
  )
}

function InventoryCard({ item, index, today, highlighted, onShoppingList, onChange, onShop, onEdit }: {
  item: InventoryItem
  index: number
  today: number
  highlighted: boolean
  onShoppingList: boolean
  onChange: (id: string, delta: number) => void
  onShop: (item: InventoryItem) => void
  onEdit: () => void
}) {
  const status = getInventoryStatus(item)
  return (
    <motion.article
      layout
      className={`inventory-item inventory-item--${status} ${highlighted ? 'inventory-item--highlighted' : ''}`}
      data-inventory-id={item.id}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ delay: Math.min(index, 8) * 0.025 }}
    >
      <div className="inventory-item__visual">
        {item.photoUrl ? <img loading="lazy" src={item.photoUrl} alt="" /> :
          item.emoji && !item.emoji.includes('?') ? <span>{item.emoji}</span> : <PackageOpen size={24} />}
      </div>
      <div className="inventory-item__main">
        <div className="inventory-item__title">
          <strong>{item.name}</strong>
          <button onClick={onEdit} aria-label={`Edit ${item.name}`}><Pencil size={14} /></button>
        </div>
        <div className="inventory-item__badges">
          <span className={`inventory-state inventory-state--${status}`}>
            {status === 'stocked' ? 'In stock' : status === 'low' ? 'Low' : 'Out'}
          </span>
          {item.lowAt > 0 && <span className="inventory-auto-buy">List at {item.lowAt}</span>}
        </div>
        {(item.brand || item.packageSize) && (
          <small className="inventory-item__product-detail">{[item.brand, item.packageSize].filter(Boolean).join(' · ')}</small>
        )}
        <small>{item.category}{item.pamaAisle !== undefined ? ' · PAMA ' + item.pamaAisle : ''}</small>
        {item.expiresOn && item.quantity > 0 && (
          <small className={dateToCheck(item, today) ? 'pantry-date is-due' : 'pantry-date'}>
            <CalendarClock size={14} /> {stockDateLabel(item.expiresOn, today)}
          </small>
        )}
      </div>
      <div className="inventory-stepper" aria-label={`${item.name} quantity`}>
        <button onClick={() => onChange(item.id, -1)} aria-label={`Use one ${item.name}`} disabled={item.quantity === 0}><Minus size={17} /></button>
        <span><strong>{item.quantity}</strong><small>{item.unit}</small></span>
        <button onClick={() => onChange(item.id, 1)} aria-label={`Add one ${item.name}`}><Plus size={17} /></button>
      </div>
      <button
          className={`inventory-item__shop ${onShoppingList ? 'inventory-item__shop--added' : ''}`}
          onClick={() => onShop(item)}
          disabled={onShoppingList}
          title={onShoppingList ? `${item.name} is already on the shopping list` : `Add ${item.name} to the shopping list`}
        >
          {onShoppingList ? <Check size={14} /> : <ShoppingBasket size={14} />}
          {onShoppingList ? 'On list' : 'Add to list'}
      </button>
    </motion.article>
  )
}

function InventoryEditor({ item, seed, open, onClose, onSave, onDelete, categories, stores, parentModeToken }: {
  item: InventoryItem | null
  seed?: Partial<InventoryItem> | null
  open: boolean
  onClose: () => void
  onSave: (item: InventoryItem) => Promise<boolean>
  onDelete: (id: string) => void
  categories: string[]
  stores: ShopTargetOption[]
  parentModeToken: string | null
}) {
  const { showToast } = useToast()
  const source = item ?? seed
  const [name, setName] = useState(source?.name ?? '')
  const [brand, setBrand] = useState(source?.brand ?? '')
  const [packageSize, setPackageSize] = useState(source?.packageSize ?? '')
  const [barcode, setBarcode] = useState(source?.barcode ?? '')
  const [photoUrl, setPhotoUrl] = useState(source?.photoUrl ?? '')
  const [photoPreview, setPhotoPreview] = useState(source?.photoUrl ?? '')
  const [category, setCategory] = useState(source?.category ?? categories[0] ?? 'Uncategorized')
  const [quantity, setQuantity] = useState(source?.quantity ?? 1)
  const [lowAt, setLowAt] = useState(source?.lowAt ?? 1)
  const [unit, setUnit] = useState(source?.unit ?? 'items')
  const [emoji, setEmoji] = useState(source?.emoji ?? '📦')
  const [expiresOn, setExpiresOn] = useState(source?.expiresOn ?? '')
  const [placements, setPlacements] = useState<Record<string, string>>(() => readPlacementMap(source))
  const [onlyAtStoreIds, setOnlyAtStoreIds] = useState<string[]>(() => (
    source?.onlyAtStoreIds?.filter((storeId) => stores.some((store) => store.storeId === storeId)) ?? []
  ))
  const [saving, setSaving] = useState(false)
  const barcodeError = getBarcodeValidationMessage(barcode)

  useEffect(() => {
    const next = item ?? seed
    setName(next?.name ?? '')
    setBrand(next?.brand ?? '')
    setPackageSize(next?.packageSize ?? '')
    setBarcode(next?.barcode ?? '')
    setPhotoUrl(next?.photoUrl ?? '')
    setPhotoPreview(next?.photoUrl ?? '')
    setCategory(next?.category && categories.includes(next.category)
      ? next.category
      : categories[0] ?? 'Uncategorized')
    setQuantity(next?.quantity ?? 1)
    setLowAt(next?.lowAt ?? 1)
    setUnit(next?.unit ?? 'items')
    setEmoji(next?.emoji ?? '📦')
    setExpiresOn(next?.expiresOn ?? '')
    setPlacements(readPlacementMap(next))
    setOnlyAtStoreIds(next?.onlyAtStoreIds?.filter(
      (storeId) => stores.some((store) => store.storeId === storeId),
    ) ?? [])
  }, [categories, item, open, seed, stores])

  useEffect(() => () => {
    if (photoPreview.startsWith('blob:')) URL.revokeObjectURL(photoPreview)
  }, [photoPreview])

  const choosePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      event.target.value = ''
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      event.target.value = ''
      return
    }
    if (photoPreview.startsWith('blob:')) URL.revokeObjectURL(photoPreview)
    setPhotoPreview(URL.createObjectURL(file))
    setPhotoUrl(await readInventoryPhoto(file))
    event.target.value = ''
  }

  const clearPhoto = () => {
    if (photoPreview.startsWith('blob:')) URL.revokeObjectURL(photoPreview)
    setPhotoPreview('')
    setPhotoUrl('')
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const enteredName = name.trim()
    const cleanName = stripLegacyAislePrefix(enteredName)
    if (!cleanName) return
    if (barcodeError) return
    const itemId = item?.id ?? `inventory-${Date.now()}`
    setSaving(true)
    try {
      const storedPhotoUrl = await persistInventoryPhoto(itemId, photoUrl, parentModeToken)
      const base: InventoryItem = {
        ...(item ?? seed ?? {}),
        id: itemId,
        name: cleanName,
        category,
        quantity: Math.max(0, quantity),
        lowAt: Math.max(0, lowAt),
        unit: unit.trim() || 'items',
        emoji: emoji.trim() || '📦',
        brand: brand.trim() || undefined,
        packageSize: packageSize.trim() || undefined,
        barcode: normalizeBarcode(barcode) || undefined,
        photoUrl: storedPhotoUrl || undefined,
        expiresOn: expiresOn || undefined,
        onlyAtStoreIds: onlyAtStoreIds.length > 0 ? onlyAtStoreIds : undefined,
      }

      // Keep legacy aisle metadata aligned with the selected store placement.
      await onSave(stores.reduce(
        (draft, store) => writePlacement(draft, store.storeId, placements[store.storeId] || undefined, store.aisles),
        base,
      ))
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The product photo could not be saved.', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer open={open} onClose={onClose} eyebrow="Inventory" title={item ? `Edit ${item.name}` : 'Add household item'}>
      <form className="stack inventory-editor" onSubmit={submit}>
        <div className="inventory-editor__preview">
          <span>{photoPreview ? <img src={photoPreview} alt="" /> : emoji || '📦'}</span>
          <div>
            <strong>{name || 'New item'}</strong>
            <small>{[brand, packageSize, category, describePlacements(stores, placements)].filter(Boolean).join(' · ')}</small>
          </div>
        </div>
        <label className="field"><span>Name</span><input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Dishwasher tablets" /></label>
        <div className="inventory-editor__row">
          <label className="field"><span>Brand <small>Optional</small></span><input value={brand} onChange={(event) => setBrand(event.target.value)} placeholder="e.g. Finish" /></label>
          <label className="field"><span>Pack size <small>Optional</small></span><input value={packageSize} onChange={(event) => setPackageSize(event.target.value)} placeholder="e.g. 30 tablets" /></label>
        </div>
        <label className="field">
          <span>Barcode <small>Optional</small></span>
          <input value={barcode} onChange={(event) => setBarcode(event.target.value)} inputMode="numeric" autoComplete="off" placeholder="Scan or type the number" />
          {barcodeError
            ? <small className="field-error" role="alert">{barcodeError}</small>
            : <small className="form-hint">Optional · use an 8, 12, 13, or 14 digit EAN, UPC, or GTIN.</small>}
        </label>
        <label className="field"><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((value) => <option key={value}>{value}</option>)}</select></label>
        <div className="inventory-editor__row">
          <label className="field"><span>Quantity</span><input type="number" min="0" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></label>
          <label className="field"><span>Warn at</span><input type="number" min="0" value={lowAt} onChange={(event) => setLowAt(Number(event.target.value))} /></label>
        </div>
        <small className="pantry-threshold">Drop to the warning level and this item goes on your list. Set it to 0 to add it yourself.</small>
        <label className="field"><span>Expiry <small>Optional</small></span><input type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} /></label>
        <div className="inventory-editor__row inventory-editor__row--wide">
          <label className="field"><span>Unit</span><input value={unit} onChange={(event) => setUnit(event.target.value)} placeholder="packs, bottles…" /></label>
          <label className="field"><span>Picture symbol</span><input value={emoji} onChange={(event) => setEmoji(event.target.value)} maxLength={4} /></label>
        </div>
        <section className="inventory-photo-editor">
          <div className="inventory-photo-editor__preview">
            {photoPreview ? <img src={photoPreview} alt="Product preview" /> : <span><Camera size={28} /><small>Add a product photo</small></span>}
          </div>
          <div>
            <div className="inventory-photo-editor__actions">
              <label className="button button--secondary inventory-photo-editor__choose">
                <Camera size={17} /> Take photo
                <input type="file" accept="image/*" capture="environment" onChange={(event) => void choosePhoto(event)} />
              </label>
              <label className="button button--secondary inventory-photo-editor__choose">
                <ImagePlus size={17} /> {photoPreview ? 'Replace photo' : 'Choose photo'}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void choosePhoto(event)} />
              </label>
            </div>
            {photoPreview && <button type="button" className="inventory-photo-editor__remove" onClick={clearPhoto}><Trash2 size={14} /> Remove photo</button>}
            <p>A clear photo helps everyone recognise the exact packet or product.</p>
          </div>
        </section>
        <section className="inventory-editor__placements">
          <p className="eyebrow">Where to find it</p>
          {stores.length === 0 ? (
            <p className="form-hint">No shops are set up yet. Add them in Settings to place this item by aisle.</p>
          ) : (
            <>
              <div className="inventory-editor__placement-grid">
                {stores.map((store) => (
                  <label className="field" key={store.storeId}>
                    <span>{store.label}</span>
                    <select
                      value={placements[store.storeId] ?? ''}
                      disabled={store.aisles.length === 0}
                      onChange={(event) => setPlacements((current) => ({
                        ...current,
                        [store.storeId]: event.target.value,
                      }))}
                    >
                      <option value="">{store.aisles.length === 0 ? 'No aisles set up' : 'Not placed'}</option>
                      {store.aisles.map((aisle) => (
                        <option key={aisle.id} value={aisle.id}>{formatAisleOption(aisle)}</option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <fieldset className="inventory-editor__availability">
                <legend>Only sold at <small>Optional</small></legend>
                <div className="inventory-editor__store-choices">
                  <button
                    type="button"
                    className={onlyAtStoreIds.length === 0 ? 'is-selected' : ''}
                    aria-pressed={onlyAtStoreIds.length === 0}
                    onClick={() => setOnlyAtStoreIds([])}
                  >
                    Anywhere
                    <small>Every shop</small>
                  </button>
                  {stores.map((store) => {
                    const selected = onlyAtStoreIds.includes(store.storeId)
                    return (
                      <label className={selected ? 'is-selected' : ''} key={store.storeId}>
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={(event) => setOnlyAtStoreIds((current) => event.target.checked
                            ? [...current, store.storeId]
                            : current.filter((storeId) => storeId !== store.storeId))}
                        />
                        <span>{store.label}</span>
                        <small>{selected ? 'Included' : 'Not included'}</small>
                      </label>
                    )
                  })}
                </div>
                <small className="form-hint">
                  Choose every shop that carries this product, or leave Anywhere selected to show it in all shops.
                </small>
              </fieldset>
            </>
          )}
        </section>
        <div className="inventory-editor__footer">
          {item && <Button type="button" variant="ghost" icon={<Trash2 size={16} />} onClick={() => onDelete(item.id)}>Delete</Button>}
          <Button type="submit" icon={<Check size={17} />} busy={saving} disabled={!name.trim() || Boolean(barcodeError)}>
            {saving ? 'Saving photo…' : item ? 'Save changes' : 'Add item'}
          </Button>
        </div>
      </form>
    </Drawer>
  )
}

/** The editor works on a storeId → aisleId map, which is easier to bind to a set of dropdowns. */
function readPlacementMap(item?: Partial<InventoryItem> | null): Record<string, string> {
  return Object.fromEntries((item?.placements ?? []).map((placement) => [placement.storeId, placement.aisleId]))
}

function describePlacements(stores: ShopTargetOption[], placements: Record<string, string>) {
  return stores
    .flatMap((store) => {
      const aisle = findAisle(store.aisles, placements[store.storeId])
      return aisle ? [`${store.name} ${formatAisleOption(aisle)}`] : []
    })
    .join(' · ')
}


function InventoryPageLoading() {
  return (
    <div className="page inventory-page" aria-busy="true">
      <div className="skeleton skeleton--heading" />
      <div className="inventory-summary">
        <div className="skeleton skeleton--card" />
        <div className="skeleton skeleton--card" />
        <div className="skeleton skeleton--card" />
      </div>
      <div className="skeleton skeleton--card" />
    </div>
  )
}

function InventoryPageState({ title, message, action }: { title: string; message: string; action?: React.ReactNode }) {
  return (
    <div className="page inventory-page">
      <section className="inventory-empty">
        <CircleAlert size={32} />
        <strong>{title}</strong>
        <span>{message}</span>
        {action}
      </section>
    </div>
  )
}
