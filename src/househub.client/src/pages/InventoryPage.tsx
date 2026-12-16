import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Barcode,
  Camera,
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
import '../styles/inventory-page.css'

const emptyInventoryState = (): InventoryPrototypeState => ({ items: [], shopping: [] })

export function InventoryPage() {
  const inventory = useSharedHouseholdState<InventoryPrototypeState>('inventory', emptyInventoryState)
  const shops = useSharedHouseholdState<ShopsState>('shops', createShopsSeed, { pollIntervalMs: false })
  const state = inventory.value
  // Wrapped once here so every write on this page — using stock, editing or scanning —
  // gets the warn-level check without each call site remembering to ask for it.
  const setState = useCallback(
    (update: SharedStateUpdate<InventoryPrototypeState>) => {
      inventory.setValue((current) => applyAutoRestock(current, applySharedStateUpdate(current, update)))
    },
    [inventory.setValue],
  )
  const [category, setCategory] = useState<string>('All')
  const [filter, setFilter] = useState<InventoryFilter>('all')
  const [query, setQuery] = useState('')
  const [editorItem, setEditorItem] = useState<InventoryItem | 'new' | null>(null)
  const [editorSeed, setEditorSeed] = useState<Partial<InventoryItem> | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [highlightedItemId, setHighlightedItemId] = useState<string | null>(null)
  const parentMode = useParentMode()
  const { showToast } = useToast()

  const visibleItems = useMemo(
    () => filterInventoryItems(state.items, category, query, filter),
    [category, filter, query, state.items],
  )
  const availableCategories = useMemo(() => getInventoryCategories(state), [state])
  const stores = useMemo(() => listShopTargets(resolveShops(shops.value, state)), [shops.value, state])
  const restockable = useMemo(() => listRestockableItems(state), [state])
  const lowCount = state.items.filter((item) => item.quantity > 0 && item.quantity <= item.lowAt).length
  const outCount = state.items.filter((item) => item.quantity === 0).length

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
    setState((current) => ({ ...current, items: adjustInventoryQuantity(current.items, id, delta) }))
  }

  const addToShopping = (item: InventoryItem) => {
    setState((current) => ({ ...current, shopping: upsertShoppingItem(current.shopping, item) }))
    showToast(`${item.name} added to the shopping handoff.`, 'success')
  }

  const saveItem = (item: InventoryItem) => {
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
    setState((current) => {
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

  const deleteItem = (id: string) => {
    setState((current) => ({
      ...current,
      items: current.items.filter((item) => item.id !== id),
      shopping: current.shopping.filter((line) => line.sourceItemId !== id),
    }))
    setEditorItem(null)
    showToast('Inventory item removed.', 'info')
  }

  return (
    <div className="page inventory-page">
      <header className="inventory-page__header">
        <div>
          <p className="eyebrow">Household stock</p>
          <h1>Inventory<span className="heading-dot">.</span></h1>
          <p>Quickly record what is left at home, then hand anything missing to the shopping list.</p>
        </div>
        <div className="inventory-page__actions">
          {inventory.saving && <span className="status-label status-label--neutral">Saving…</span>}
          <Button className="inventory-page__scan-button" icon={<Barcode size={19} />} onClick={openBarcodeScanner}>Scan barcode</Button>
          <Button icon={<Plus size={18} />} onClick={() => openProtectedEditor('new')}>Add item</Button>
        </div>
      </header>

      {restockable.length > 0 && (
        <div className="inventory-restock-nudge" role="status">
          <span className="inventory-restock-nudge__icon" aria-hidden="true"><ShoppingBasket size={18} /></span>
          <p>
            <strong>{restockable.length} {restockable.length === 1 ? 'item is' : 'items are'} at or below their warn level</strong>
            <small>
              New items are added to the list automatically as they drop. These were already low, so
              they are left for you to decide.
            </small>
          </p>
          <Button
            variant="secondary"
            icon={<Plus size={16} />}
            onClick={() => {
              const names = restockable.length
              setState((current) => ({
                ...current,
                shopping: listRestockableItems(current).reduce(
                  (shopping, item, index) => upsertShoppingItem(shopping, item, 1, `shopping-low-${Date.now()}-${index}`),
                  current.shopping,
                ),
              }))
              showToast(`${names} low ${names === 1 ? 'item' : 'items'} added to the shopping list.`, 'success')
            }}
          >
            Add them all
          </Button>
        </div>
      )}

      <section className="inventory-summary" aria-label="Inventory summary">
        <SummaryButton active={filter === 'all'} icon={<PackageOpen size={20} />} value={state.items.length} label="Tracked items" onClick={() => setFilter('all')} />
        <SummaryButton active={filter === 'low'} tone="warning" icon={<CircleAlert size={20} />} value={lowCount} label="Running low" onClick={() => setFilter(filter === 'low' ? 'all' : 'low')} />
        <SummaryButton active={filter === 'out'} tone="danger" icon={<Minus size={20} />} value={outCount} label="Finished only" onClick={() => setFilter(filter === 'out' ? 'all' : 'out')} />
      </section>

      <div className="inventory-toolbar">
        <label className="inventory-search">
          <Search size={18} />
          <span className="sr-only">Search inventory</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search everything at home" />
        </label>
        <span>{visibleItems.length} shown</span>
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
          <div className="inventory-catalog__hint">Tap <strong>−</strong> or <strong>+</strong> as things are used or replaced.</div>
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
        onSave={(item) => {
          if (saveItem(item)) {
            setScannerOpen(false)
            revealInventoryItem(item)
          }
        }}
        onIncrement={(item) => {
          changeQuantity(item.id, 1)
          showToast(`${item.name} is now at ${item.quantity + 1} ${item.unit}.`, 'success')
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
    <button className={`inventory-summary__item inventory-summary__item--${tone} ${active ? 'is-active' : ''}`} onClick={onClick}>
      <span>{icon}</span><strong>{value}</strong><small>{label}</small>
    </button>
  )
}

function InventoryCard({ item, index, highlighted, onShoppingList, onChange, onShop, onEdit }: {
  item: InventoryItem
  index: number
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
        {item.photoUrl ? <img src={item.photoUrl} alt="" /> : <span>{item.emoji}</span>}
      </div>
      <div className="inventory-item__main">
        <div className="inventory-item__title">
          <strong>{item.name}</strong>
          <button onClick={onEdit} aria-label={`Edit ${item.name}`}><Pencil size={14} /></button>
        </div>
        <div className="inventory-item__badges">
          <span className={`inventory-state inventory-state--${status}`}>
            {status === 'stocked' ? 'In stock' : status === 'low' ? 'Low' : 'Finished'}
          </span>
          {item.lowAt > 0 && <span className="inventory-auto-buy">Auto Buy</span>}
        </div>
        {(item.brand || item.packageSize) && (
          <small className="inventory-item__product-detail">{[item.brand, item.packageSize].filter(Boolean).join(' · ')}</small>
        )}
        <small>{item.category}{item.pamaAisle !== undefined ? ` · PAMA Aisle ${item.pamaAisle}` : ''} · low at {item.lowAt}</small>
        {item.barcode && <small className="inventory-item__barcode"><Barcode size={10} /> {item.barcode}</small>}
      </div>
      <div className="inventory-stepper" aria-label={`${item.name} quantity`}>
        <button onClick={() => onChange(item.id, -1)} aria-label={`Use one ${item.name}`} disabled={item.quantity === 0}><Minus size={17} /></button>
        <span><strong>{item.quantity}</strong><small>{item.unit}</small></span>
        <button onClick={() => onChange(item.id, 1)} aria-label={`Add one ${item.name}`}><Plus size={17} /></button>
      </div>
      {(status === 'low' || status === 'out') && (
        <button
          className={`inventory-item__shop ${onShoppingList ? 'inventory-item__shop--added' : ''}`}
          onClick={() => onShop(item)}
          disabled={onShoppingList}
          title={onShoppingList ? `${item.name} is already on the shopping list` : `Add ${item.name} to the shopping list`}
        >
          {onShoppingList ? <Check size={14} /> : <ShoppingBasket size={14} />}
          {onShoppingList ? 'Already on list' : 'Add to list'}
        </button>
      )}
    </motion.article>
  )
}

function InventoryEditor({ item, seed, open, onClose, onSave, onDelete, categories, stores, parentModeToken }: {
  item: InventoryItem | null
  seed?: Partial<InventoryItem> | null
  open: boolean
  onClose: () => void
  onSave: (item: InventoryItem) => void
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
      onSave(stores.reduce(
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
