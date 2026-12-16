import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Barcode,
  Check,
  ChevronLeft,
  ChevronRight,
  Hammer,
  Maximize2,
  Minus,
  MoreHorizontal,
  PackageOpen,
  Pill,
  Plus,
  Search,
  ShoppingCart,
  Store,
  Trash2,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Drawer } from '../components/overlays/Drawer'
import { Button } from '../components/ui/Button'
import { useToast } from '../components/feedback/ToastProvider'
import { apiRequest } from '../api/client'
import {
  createLocalExistingLookup,
  findInventoryItemByBarcode,
  type BarcodeLookupResponse,
} from '../features/inventory/barcode-lookup'
import { ShoppingScanner } from '../features/shopping/ShoppingScanner'
import { InventoryShoppingAdd } from '../features/shopping/InventoryShoppingAdd'
import { PageMenu } from '../components/layout/PageMenu'
import { addShoppingProduct, type ShoppingProductDraft } from '../lib/shopping-add'
import { recordBasketPurchase, recordScan } from '../lib/scan-purchase'
import {
  getInventoryCategories,
  upsertShoppingItem,
  type InventoryPrototypeState,
  type ShoppingItem,
} from '../lib/inventory-prototype'
import {
  applyAutoRestock,
  buildStoreCatalogueView,
  buildStoreShoppingView,
  clearCrossedOff,
  renameShoppingLine,
  removeShoppingLine,
  reversePurchase,
  setShoppingLineChecked,
  setShoppingLineQuantity,
  type CatalogueEntry,
  type ShoppingLine,
  type StoreCatalogueView,
} from '../lib/shopping-list'
import {
  addAisleSection,
  formatAisleOption,
  getStoreLogo,
  normalizeInventoryPlacements,
  listShopDestinations,
  listShopTargets,
  otherAisleId,
  readPlacement,
  resolveShops,
  sortAisles,
  updateShopAisles,
  usesAisles,
  writePlacement,
  createShopsSeed,
  findShopTarget,
  type ShopTarget,
  type ShopsState,
  type StoreAisle,
} from '../lib/shops'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import { applySharedStateUpdate, type SharedStateUpdate } from '../lib/shared-household-state'
import '../styles/shopping-page.css'
import '../styles/trip.css'

type AddProduct = (draft: ShoppingProductDraft) => Promise<boolean>

const emptyInventory = (): InventoryPrototypeState => ({ items: [], shopping: [] })

const groupIcons: Record<string, LucideIcon> = {
  ShoppingCart,
  Pill,
  Hammer,
  Store,
}

export function ShoppingPage() {
  const { showToast } = useToast()
  const params = useParams<{ groupId?: string; destinationId?: string }>()
  const shops = useSharedHouseholdState<ShopsState>('shops', createShopsSeed)
  const inventory = useSharedHouseholdState<InventoryPrototypeState>('inventory', emptyInventory)
  const resolved = useMemo(
    () => resolveShops(shops.value, inventory.value),
    [inventory.value, shops.value],
  )
  // Projected on read so items imported before store placements existed still group by aisle.
  const placedInventory = useMemo(
    () => normalizeInventoryPlacements(inventory.value, resolved),
    [inventory.value, resolved],
  )

  if (inventory.loading || shops.loading) {
    return (
      <div className="page shopping-page" aria-busy="true">
        <div className="skeleton skeleton--heading" />
        <div className="skeleton skeleton--card" />
      </div>
    )
  }

  if (inventory.error || shops.error) {
    return (
      <div className="page shopping-page">
        <ShoppingMessage
          title="The shopping list could not be loaded"
          message="House Hub could not reach the shared household list. Nothing has been replaced with sample data."
          onRetry={() => void Promise.all([inventory.refresh(), shops.refresh()])}
        />
      </div>
    )
  }

  const addProduct = async (draft: ShoppingProductDraft, target?: ShopTarget) => {
    let changed = false
    try {
      await inventory.saveValue((current) => {
        const updated = addShoppingProduct(current, draft, target)
        changed = updated !== current
        return updated
      })
      if (changed) showToast(draft.name + ' added to shopping.', 'success')
      return changed
    } catch {
      return false
    }
  }

  if (!params.groupId) {
    return (
      <GroupPicker
        shops={resolved}
        inventory={placedInventory}
        onAdd={addProduct}
        saveError={inventory.saveError}
        onAdjust={(id, delta) => inventory.setValue((current) => ({
          ...current,
          shopping: current.shopping.map((line) => line.id === id && !line.checked
            ? { ...line, quantity: Math.max(1, line.quantity + delta) } : line),
        }))}
      />
    )
  }

  const group = resolved.groups.find((candidate) => candidate.id === params.groupId)
  if (!group) return <UnknownShop />

  if (group.destinations.length > 0 && !params.destinationId) {
    return <DestinationPicker shops={resolved} groupId={group.id} inventory={placedInventory} />
  }

  const target = findShopTarget(resolved, group.id, params.destinationId ?? group.id)
  if (!target) return <UnknownShop />

  return (
    <StoreList
      key={target.storeId}
      target={target}
      state={placedInventory}
      inventory={inventory}
      layoutError={shops.saveError}
      addProduct={(draft) => addProduct(draft, target)}
      onPlace={(itemId, aisleId) => {
        inventory.setValue((current) => ({
          ...current,
          items: current.items.map((item) => item.id === itemId
            ? writePlacement(item, target.storeId, aisleId, target.aisles)
            : item),
        }))
      }}
      onAddSection={(name) => {
        // Persist the resolved layout, so a derived PAMA is kept the first time it is edited.
        shops.setValue((current) => updateShopAisles(resolveShops(current, inventory.value), target.storeId, (aisles) =>
          addAisleSection(aisles, target.storeId, name)))
      }}
    />
  )
}

function GroupPicker({
  shops,
  inventory,
  onAdd,
  saveError,
  onAdjust,
}: {
  shops: ShopsState
  inventory: InventoryPrototypeState
  onAdd: AddProduct
  saveError: Error | null
  onAdjust: (id: string, delta: number) => void
}) {
  const targets = listShopTargets(shops)
  const open = inventory.shopping.filter((line) => !line.checked)
  const common = open.filter((line) => !line.createdAtGroupId)
  const icons = new Map(shops.groups.map((group) => [group.id, groupIcons[group.icon] ?? Store]))

  return (
    <div className="page shopping-page trip-page">
      <header className="page-heading shopping-heading">
        <div>
          <p className="eyebrow">Shared household list</p>
          <h1>Shopping<span className="heading-dot">.</span></h1>
        </div>
        <span className="trip-total">{open.length} {open.length === 1 ? 'item' : 'items'}</span>
      </header>

      {saveError && <p className="shopping-save-error" role="alert">Could not confirm your changes. Check the list before trying again.</p>}
      <div className="trip-start">
        <section className="trip-compose" aria-label="Add to shopping">
          <InventoryShoppingAdd items={inventory.items} categories={getInventoryCategories(inventory)} onAdd={onAdd} />
        </section>

        <section className="trip-destinations">
          <h2>Start shopping</h2>
          {targets.length === 0 ? (
            <ShoppingMessage title="No shops yet" message="Add the places you shop in Settings." />
          ) : (
            <nav className="shop-choices" aria-label="Shopping destinations">
              {targets.map((target) => {
                const view = buildStoreShoppingView(inventory, target)
                const specific = view.wanted.find((group) => group.aisleId === 'dedicated')
                const path = target.groupId === target.storeId
                  ? '/shopping/' + target.groupId : '/shopping/' + target.groupId + '/' + target.storeId
                return (
                  <Link className="shop-choice" key={path} to={path}>
                    <ShopMark storeId={target.storeId} icon={icons.get(target.groupId) ?? Store} />
                    <span className="shop-choice__body">
                      <strong>{target.name}</strong>
                      <small>{usesAisles(target)
                        ? view.wantedCount + (view.wantedCount === 1 ? ' item' : ' items')
                        : specific ? specific.lines.length + ' just here' : 'Shared list'}</small>
                    </span>
                    <ChevronRight size={17} aria-hidden="true" />
                  </Link>
                )
              })}
            </nav>
          )}
          <p className="trip-hint">The same list, sorted by each shop’s aisles. Set your walking order in <Link to="/settings">Settings</Link>.</p>
        </section>

        <section className="trip-plan">
          <h2>On the list <span>({common.length})</span></h2>
          {!common.length && <p className="trip-hint">Add an item above or send it here from Inventory.</p>}
          <ul>
            {common.map((line) => {
              const source = inventory.items.find((item) => item.id === line.sourceItemId)
              return (
                <li key={line.id}>
                  <span><strong>{line.name}</strong>
                    {source && <small>{[source.brand, source.packageSize, source.quantity + ' at home'].filter(Boolean).join(' · ')}</small>}
                  </span>
                  <button type="button" disabled={line.quantity <= 1} aria-label={'One fewer ' + line.name} onClick={() => onAdjust(line.id, -1)}><Minus size={16} /></button>
                  <b>{line.quantity}</b>
                  <button type="button" aria-label={'One more ' + line.name} onClick={() => onAdjust(line.id, 1)}><Plus size={16} /></button>
                </li>
              )
            })}
          </ul>
          {common.length < open.length && <p className="trip-hint">Open the relevant shop for {open.length - common.length} shop-specific entries.</p>}
        </section>
      </div>
    </div>
  )
}

/** A store's own logo where one exists, otherwise the generic icon for that kind of shop. */
function ShopMark({ storeId, icon: Icon }: { storeId: string; icon: LucideIcon }) {
  const [logoFailed, setLogoFailed] = useState(false)
  const logo = getStoreLogo(storeId)

  if (!logo || logoFailed) {
    return <span className="shop-choice__mark" aria-hidden="true"><Icon size={24} /></span>
  }

  return (
    <span className="shop-choice__mark shop-choice__mark--logo" aria-hidden="true">
      <img src={logo} alt="" onError={() => setLogoFailed(true)} />
    </span>
  )
}

function DestinationPicker({
  shops,
  groupId,
  inventory,
}: {
  shops: ShopsState
  groupId: string
  inventory: InventoryPrototypeState
}) {
  const group = shops.groups.find((candidate) => candidate.id === groupId)!
  const destinations = listShopDestinations(group)

  return (
    <div className="page shopping-page">
      <header className="page-heading shopping-heading">
        <div>
          <Link className="shopping-back" to="/shopping"><ChevronLeft size={16} /> All shops</Link>
          <h1>Which {group.name.toLocaleLowerCase()}?<span className="heading-dot">.</span></h1>
        </div>
      </header>

      <nav className="shop-choices" aria-label={`${group.name} destinations`}>
        {destinations.map((destination) => {
          const target = findShopTarget(shops, group.id, destination.id)!
          const view = buildStoreShoppingView(inventory, target)
          return (
            <Link className="shop-choice" key={destination.id} to={`/shopping/${group.id}/${destination.id}`}>
              <ShopMark storeId={destination.id} icon={Store} />
              <span className="shop-choice__body">
                <strong>{destination.name}</strong>
                <small>
                  {view.wantedCount} to buy
                  {view.unplacedCount > 0 ? ` · ${view.unplacedCount} not placed` : ''}
                  {view.hiddenCount > 0 ? ` · ${view.hiddenCount} sold elsewhere` : ''}
                </small>
              </span>
              <ChevronRight size={20} aria-hidden="true" />
            </Link>
          )
        })}
      </nav>
    </div>
  )
}

function StoreList({
  target,
  state,
  inventory,
  layoutError,
  addProduct,
  onPlace,
  onAddSection,
}: {
  target: ShopTarget
  /** Read model, with legacy aisle numbers already projected onto placements. */
  state: InventoryPrototypeState
  inventory: ReturnType<typeof useSharedHouseholdState<InventoryPrototypeState>>
  layoutError: Error | null
  addProduct: AddProduct
  onPlace: (itemId: string, aisleId: string | undefined) => void
  onAddSection: (name: string) => void
}) {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [mode, setMode] = useState<'list' | 'browse' | 'basket'>('list')
  const [finishing, setFinishing] = useState<Set<string> | null>(null)
  // Pharmacy and Homemate are plain lists: there are no aisles to walk and nothing to browse.
  const canBrowse = usesAisles(target)
  const [browseQuery, setBrowseQuery] = useState('')
  const [buying, setBuying] = useState<BuyingDraft | null>(null)
  const categories = useMemo(() => getInventoryCategories(state), [state])
  const catalogue = useMemo(
    () => buildStoreCatalogueView(state, target, browseQuery),
    [browseQuery, state, target],
  )

  // Keep the all-pages menu available in the slim shopping header.
  useEffect(() => {
    document.body.classList.add('shopping-immersive')
    return () => document.body.classList.remove('shopping-immersive')
  }, [])

  const view = useMemo(() => buildStoreShoppingView(state, target), [state, target])
  const boughtUnits = view.crossedOff.reduce((sum, line) => sum + (line.item.bought?.quantity ?? line.item.quantity), 0)
  const totalUnits = boughtUnits + view.wanted.reduce((sum, group) =>
    sum + group.lines.reduce((count, line) => count + line.item.quantity, 0), 0)
  const editing = useMemo<ShoppingLine | null>(() => {
    if (!editingItemId) return null
    const item = state.shopping.find((candidate) => candidate.id === editingItemId)
    if (!item) return null
    const source = item.sourceItemId
      ? state.items.find((candidate) => candidate.id === item.sourceItemId)
      : undefined
    return {
      item,
      displayName: item.name.trim() || 'Untitled item',
      ...(source ? { source } : {}),
    }
  }, [editingItemId, state.items, state.shopping])
  const buyingLine = buying?.line

  // Undo restores its own list entry; it must not trigger another automatic restock.
  const setInventory = (update: SharedStateUpdate<InventoryPrototypeState>) => {
    inventory.setValue((current) => applyAutoRestock(current, applySharedStateUpdate(current, update)))
  }

  const updateShopping = (change: (shopping: ShoppingItem[]) => ShoppingItem[]) => {
    setInventory((current) => ({ ...current, shopping: change(current.shopping) }))
  }

  const toggle = (line: ShoppingLine) => {
    // Un-crossing takes the stock back out again, so it is always safe to tap twice.
    if (line.item.checked) {
      inventory.setValue((current) => reversePurchase(current, line.item.id))
      return
    }
    // A free-text one-off has no product to stock, so there is nothing to confirm.
    if (!line.source) {
      navigator.vibrate?.(35)
      updateShopping((shopping) => setShoppingLineChecked(shopping, line.item.id, true))
      return
    }
    setBuying({ line, quantity: String(line.item.quantity), expiresOn: '' })
  }

  const confirmPurchase = async () => {
    if (!buying?.line.source || inventory.saving) return
    const quantity = Number(buying.quantity)
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return
    const purchase = {
      item: buying.line.source,
      wanted: buying.line.item,
      storeId: target.storeId,
      receiptId: crypto.randomUUID(),
      boughtAt: new Date().toISOString(),
      quantity,
      expiresOn: buying.expiresOn,
    }
    setBuying(null)
    try {
      const updated = await inventory.saveValue((current) => recordBasketPurchase(current, purchase))
      if (updated.shopping.some((line) => line.id === purchase.receiptId && line.bought)) {
        navigator.vibrate?.(35)
      } else {
        showToast('Stock or list changed. Check the latest quantity.', 'error')
      }
    } catch {
      // The list shows the save error and rolls back until a new server read.
    }
  }

  const undoPurchase = async (receiptId: string) => {
    let reversed = false
    await inventory.saveValue((current) => {
      const updated = reversePurchase(current, receiptId)
      reversed = updated !== current
      return updated
    })
    return reversed
  }

  const finishTrip = async () => {
    if (!finishing) return
    try {
      await inventory.saveValue((current) => ({
        ...current,
        shopping: clearCrossedOff(current.shopping, finishing),
      }))
      setFinishing(null)
      setMode('list')
      showToast('Trip finished. Your stock is up to date.', 'success')
    } catch {
      setFinishing(null)
    }
  }

  return (
    <div className="page shopping-page shopping-page--list">
      <header className="store-bar">
        <button
          type="button"
          className="store-bar__back"
          aria-label="Back to shops"
          onClick={() => navigate('/shopping')}
        >
          <ChevronLeft size={22} />
        </button>
        <h1>{target.name}</h1>
        <div className="store-bar__actions">
          <PageMenu className="store-bar__action" />
          <button type="button" className="store-bar__action" aria-label="Scan a barcode" onClick={() => setScannerOpen(true)}>
            <Barcode size={21} />
          </button>
          <button type="button" className="store-bar__action" aria-label="Search for an item" onClick={() => setSearchOpen(true)}>
            <Search size={21} />
          </button>
        </div>
      </header>

      <div className="store-modes" role="tablist" aria-label="What to show">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'list'}
          className={mode === 'list' ? 'is-active' : ''}
          onClick={() => { setFinishing(null); setMode('list') }}
        >
          To buy<span>{totalUnits - boughtUnits}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'basket'}
          className={mode === 'basket' ? 'is-active' : ''}
          onClick={() => setMode('basket')}
        >
          Basket<span>{boughtUnits}</span>
        </button>
        {canBrowse && (
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'browse'}
            className={mode === 'browse' ? 'is-active' : ''}
            onClick={() => { setFinishing(null); setMode('browse') }}
          >
            Aisles<span>{catalogue.total}</span>
          </button>
        )}
      </div>

      <div className="store-summary" role="status">
        {mode === 'browse' ? (
          <span>{catalogue.placedCount} placed · {catalogue.unplacedCount} without an aisle</span>
        ) : mode === 'basket' ? (
          <span>Each purchase is saved as you go.</span>
        ) : (
          <>
            <span>{view.wantedCount ? (totalUnits - boughtUnits) + ' left to buy' : 'Nothing left to buy'}
              {view.hiddenCount > 0 && ' · ' + view.hiddenCount + ' elsewhere'}
            </span>
            {totalUnits > 0 && <progress aria-label="Shopping progress" value={boughtUnits} max={totalUnits} />}
          </>
        )}
        {inventory.saving && <b>Saving…</b>}
      </div>

      {layoutError && <p className="shopping-save-error" role="alert">Could not confirm the aisle change. Check the store layout.</p>}
      {inventory.saveError && <p className="shopping-save-error" role="alert">Could not confirm your changes. Check the list before trying again.</p>}

      {mode === 'basket' ? (
        <section className="crossed-off trip-basket">
          {!view.crossedOff.length ? (
            <div className="store-empty">
              <ShoppingCart size={26} />
              <strong>Nothing in the basket yet</strong>
              <small>Scan a product or tap an item in To buy.</small>
            </div>
          ) : (
            <>
              <header>
                <h2>Picked up</h2>
                <button type="button" onClick={() => setFinishing(new Set(view.crossedOff.map((line) => line.item.id)))}>Finish trip</button>
              </header>
              {finishing && (
                <div className="trip-confirm">
                  <p>Clear these receipts? Stock is already updated. You won’t be able to undo them afterwards.</p>
                  <Button variant="secondary" onClick={() => setFinishing(null)}>Cancel</Button>
                  <Button busy={inventory.saving} onClick={() => void finishTrip()}>Clear receipts</Button>
                </div>
              )}
              <ul>
                {[...view.crossedOff].reverse().map((line) => (
                  <li key={line.item.id}>
                    <div><strong>{line.displayName}</strong>
                      <small>{line.item.bought
                        ? '+' + line.item.bought.quantity + ' in Inventory'
                        : 'Crossed off the list'}</small>
                    </div>
                    <Button variant="ghost" icon={<Undo2 size={16} />} aria-label={'Undo ' + line.displayName}
                      disabled={inventory.saving || Boolean(finishing)} onClick={() => toggle(line)}>Undo</Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ) : canBrowse && mode === 'browse' ? (
        <BrowseAisles
          catalogue={catalogue}
          query={browseQuery}
          storeName={target.name}
          onQueryChange={setBrowseQuery}
          onToggle={(entry) => {
            if (entry.onList && entry.lineId) {
              updateShopping((shopping) => removeShoppingLine(shopping, entry.lineId!))
              return
            }
            navigator.vibrate?.(20)
            updateShopping((shopping) => upsertShoppingItem(shopping, entry.item))
          }}
          onPlace={(itemId, aisleId) => onPlace(itemId, aisleId)}
          aisles={target.aisles}
        />
      ) : view.wanted.length === 0 ? (
        <div className="store-empty">
          <ShoppingCart size={26} />
          <strong>The list is clear</strong>
          <small>Add something below, or from Inventory back at home.</small>
        </div>
      ) : (
        <div className="store-groups">
          {view.wanted.map((group) => (
            <section className="aisle-group" key={group.aisleId}>
              <h2 className={`aisle-group__bar ${group.aisleId === otherAisleId ? 'aisle-group__bar--other' : ''}`}>
                {group.header}
                <span>{group.lines.length}</span>
                {canBrowse && group.aisleId === otherAisleId && <em>No aisle set for {target.name} — tap ••• to place</em>}
              </h2>
              <ul className="aisle-group__lines">
                <AnimatePresence initial={false}>
                  {group.lines.map((line) => (
                    <ShoppingRow
                      key={line.item.id}
                      line={line}
                      unplaced={canBrowse && group.aisleId === otherAisleId && Boolean(line.source)}
                      buying={buying?.line.item.id === line.item.id}
                      onToggle={() => toggle(line)}
                      onOpen={() => setEditingItemId(line.item.id)}
                    />
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          ))}
        </div>
      )}

      {mode === 'list' && (
        <section className="store-add-product" aria-label="Add to shopping"><InventoryShoppingAdd items={state.items} categories={categories} target={target} onAdd={addProduct} /></section>
      )}

      {!buying && !finishing && (
        <div className="trip-dock">
          <Button variant="secondary" icon={<Plus size={18} />} onClick={() => setSearchOpen(true)}>Add item</Button>
          <Button icon={<Barcode size={20} />} onClick={() => setScannerOpen(true)}>Scan product</Button>
        </div>
      )}

      {buyingLine && buying && (
        <BuyPrompt
          key={buyingLine.item.id}
          draft={buying}
          line={buyingLine}
          onChange={setBuying}
          onConfirm={confirmPurchase}
          onCancel={() => setBuying(null)}
        />
      )}

      <ShoppingScanner
        open={scannerOpen}
        storeName={target.name}
        state={state}
        categories={categories}
        onClose={() => setScannerOpen(false)}
        onLookup={async (barcode) => {
          // Same local-first behaviour as Inventory, so a known product never needs the network.
          const existing = findInventoryItemByBarcode(state.items, barcode)
          if (existing) return createLocalExistingLookup(existing)
          return apiRequest<BarcodeLookupResponse>(`/api/inventory/barcodes/${encodeURIComponent(barcode)}`)
        }}
        storeId={target.storeId}
        onRecord={(scan) => inventory.saveValue((current) => recordScan(current,
          scan.creating && !canBrowse ? { ...scan, item: { ...scan.item, onlyAtStoreIds: [target.storeId] } } : scan))}
        onUndo={undoPurchase}
      />

      <ShoppingSearchSheet
        open={searchOpen}
        storeName={target.name}
        state={state}
        target={target}
        onClose={() => setSearchOpen(false)}
        onAdd={addProduct}
      />

      <ShoppingItemSheet
        line={editing}
        target={target}
        onClose={() => setEditingItemId(null)}
        onRename={(name) => {
          if (!editing) return
          const previousName = editing.displayName
          setInventory((current) => renameShoppingLine(current, editing.item.id, name))
          showToast(
            editing.source
              ? `${previousName} renamed to ${name} in Shopping and Inventory.`
              : `${previousName} renamed to ${name}.`,
            'success',
          )
        }}
        onQuantity={(quantity) => editing && updateShopping((shopping) =>
          setShoppingLineQuantity(shopping, editing.item.id, quantity))}
        onPlace={(aisleId) => {
          if (editing?.source) onPlace(editing.source.id, aisleId)
        }}
        onAddSection={onAddSection}
        onRemove={() => {
          if (!editing) return
          updateShopping((shopping) => removeShoppingLine(shopping, editing.item.id))
          setEditingItemId(null)
        }}
      />
    </div>
  )
}

interface BuyingDraft {
  line: ShoppingLine
  quantity: string
  expiresOn: string
}

function ShoppingRow({
  line,
  unplaced = false,
  buying = false,
  onToggle,
  onOpen,
}: {
  line: ShoppingLine
  unplaced?: boolean
  buying?: boolean
  onToggle: () => void
  onOpen: () => void
}) {
  return (
    <motion.li
      layout
      className={`shopping-row ${line.item.checked ? 'is-checked' : ''} ${unplaced ? 'is-unplaced' : ''} ${buying ? 'is-buying' : ''}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
    >
      <button type="button" className="shopping-row__main" onClick={onToggle}>
        <span className="shopping-row__mark" aria-hidden="true" />
        <span className="shopping-row__name">
          <strong>{line.displayName}</strong>
          {line.source && (
            <small>{[line.source.brand, line.source.packageSize, line.source.quantity + ' at home'].filter(Boolean).join(' · ')}</small>
          )}
        </span>
        <em className="trip-quantity">×{line.item.quantity}</em>
        <span className="sr-only">{line.item.checked ? 'Put back on the list' : 'Cross off'}</span>
      </button>
      <button type="button" className="shopping-row__more" onClick={onOpen} aria-label={`Options for ${line.displayName}`}>
        <MoreHorizontal size={19} />
      </button>

    </motion.li>
  )
}

/**
 * Confirms what actually went in the trolley. It sits above the thumb rather than inside the row,
 * both so it is reachable one-handed and so it cannot be caught in the row's exit animation.
 */
function BuyPrompt({
  draft,
  line,
  onChange,
  onConfirm,
  onCancel,
}: {
  draft: BuyingDraft
  line: ShoppingLine
  onChange: (draft: BuyingDraft) => void
  onConfirm: () => void
  onCancel: () => void
}) {
  const stocked = line.source ? line.source.quantity : null
  const quantity = Math.max(0, Math.trunc(Number(draft.quantity) || 0))
  const step = (delta: number) => onChange({ ...draft, quantity: String(Math.max(1, quantity + delta)) })

  // Portalled to the body: the shell animates pages with a transform, which would otherwise make
  // position: fixed resolve against that wrapper and let the sheet scroll away with the list.
  // Its entrance is plain CSS — AnimatePresence cannot track a portalled child, and a sheet stuck
  // at its initial opacity would be invisible.
  return createPortal(
    <form
      className="buy-prompt"
      onSubmit={(event) => {
        event.preventDefault()
        onConfirm()
      }}
    >
      <header className="buy-prompt__header">
        <div>
          <p className="eyebrow">Into the trolley</p>
          <strong>{line.displayName}</strong>
        </div>
        <button type="button" onClick={onCancel} aria-label="Cancel"><X size={20} /></button>
      </header>

      <div className="buy-prompt__fields">
        <div>
          <span className="buy-prompt__label">How many?</span>
          <div className="buy-prompt__stepper">
            <button type="button" aria-label="One fewer" onClick={() => step(-1)}><Minus size={18} /></button>
            <input
              type="number"
              min="1"
              required
              inputMode="numeric"
              value={draft.quantity}
              aria-label={`Quantity of ${line.displayName} bought`}
              onChange={(event) => onChange({ ...draft, quantity: event.target.value })}
            />
            <button type="button" aria-label="One more" onClick={() => step(1)}><Plus size={18} /></button>
          </div>
        </div>

        <label>
          <span className="buy-prompt__label">Expiry <small>optional</small></span>
          <input
            type="date"
            value={draft.expiresOn}
            onChange={(event) => onChange({ ...draft, expiresOn: event.target.value })}
          />
        </label>
      </div>

      <p className="buy-prompt__effect">
        {stocked === null
          ? 'Not linked to a product, so nothing is stocked.'
          : `Stock at home goes ${stocked} → ${stocked + quantity}`}
        {quantity < line.item.quantity && ' · ' + (line.item.quantity - quantity) + ' left to buy'}
      </p>

      <button type="submit" className="buy-prompt__confirm" disabled={quantity < 1}><Check size={17} /> Add {quantity} to basket</button>
    </form>,
    document.body,
  )
}

/**
 * Walk the shop and pull from what the household already owns. This is where the aisle
 * assignments earn their keep: stand in aisle 13, see the things you keep from aisle 13.
 */
function BrowseAisles({
  catalogue,
  query,
  storeName,
  aisles,
  onQueryChange,
  onToggle,
  onPlace,
}: {
  catalogue: StoreCatalogueView
  query: string
  storeName: string
  aisles: StoreAisle[]
  onQueryChange: (query: string) => void
  onToggle: (entry: CatalogueEntry) => void
  onPlace: (itemId: string, aisleId: string | undefined) => void
}) {
  return (
    <div className="browse">
      <div className="browse__search">
        <Search size={17} aria-hidden="true" />
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={`Filter what you own…`}
          aria-label="Filter products"
          autoComplete="off"
        />
        {query && (
          <button type="button" onClick={() => onQueryChange('')} aria-label="Clear filter"><X size={17} /></button>
        )}
      </div>

      {catalogue.groups.length === 0 ? (
        <div className="store-empty">
          <PackageOpen size={26} />
          <strong>{query ? 'Nothing matches that' : 'Nothing to browse yet'}</strong>
          <small>
            {query
              ? 'Try a shorter word, or clear the filter.'
              : `Add items in Inventory, then place them in ${storeName}'s aisles.`}
          </small>
        </div>
      ) : (
        <div className="store-groups">
          {catalogue.groups.map((group) => (
            <section className="aisle-group" key={group.aisleId}>
              <h2 className={`aisle-group__bar ${group.aisleId === otherAisleId ? 'aisle-group__bar--other' : ''}`}>
                {group.header}
                {group.aisleId === otherAisleId && <em>Not placed in {storeName} yet</em>}
              </h2>
              <ul className="aisle-group__lines">
                {group.entries.map((entry) => (
                  <li className={`browse-row ${entry.onList ? 'is-on-list' : ''}`} key={entry.item.id}>
                    <button type="button" className="browse-row__main" onClick={() => onToggle(entry)}>
                      <span className="browse-row__emoji" aria-hidden="true">
                        {entry.item.photoUrl ? <img src={entry.item.photoUrl} alt="" /> : entry.item.emoji}
                      </span>
                      <span className="browse-row__body">
                        <strong>{entry.item.name}</strong>
                        <small>
                          {[entry.item.brand, `${entry.item.quantity} ${entry.item.unit} at home`]
                            .filter(Boolean).join(' · ')}
                        </small>
                      </span>
                      <span className="browse-row__action" aria-hidden="true">
                        {entry.onList ? <Check size={19} /> : <Plus size={19} />}
                      </span>
                      <span className="sr-only">
                        {entry.onList ? `Remove ${entry.item.name} from the list` : `Add ${entry.item.name} to the list`}
                      </span>
                    </button>
                    {group.aisleId === otherAisleId && (
                      <label className="browse-row__place">
                        <span className="sr-only">Aisle for {entry.item.name} in {storeName}</span>
                        <select
                          value=""
                          onChange={(event) => onPlace(entry.item.id, event.target.value || undefined)}
                        >
                          <option value="">Set aisle…</option>
                          {aisles.map((aisle) => (
                            <option key={aisle.id} value={aisle.id}>{formatAisleOption(aisle)}</option>
                          ))}
                        </select>
                      </label>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

function ShoppingItemSheet({
  line,
  target,
  onClose,
  onRename,
  onQuantity,
  onPlace,
  onAddSection,
  onRemove,
}: {
  line: ShoppingLine | null
  target: ShopTarget
  onClose: () => void
  onRename: (name: string) => void
  onQuantity: (quantity: number) => void
  onPlace: (aisleId: string | undefined) => void
  onAddSection: (name: string) => void
  onRemove: () => void
}) {
  const [newSection, setNewSection] = useState('')
  const [addingSection, setAddingSection] = useState(false)
  const [name, setName] = useState('')
  const aisles = useMemo(() => sortAisles(target.aisles), [target.aisles])
  const placedAisleId = line?.source ? readPlacement(line.source, target.storeId) ?? '' : ''

  useEffect(() => setName(line?.displayName ?? ''), [line?.displayName, line?.item.id])

  const submitSection = (event: FormEvent) => {
    event.preventDefault()
    const name = newSection.trim()
    if (!name) return
    onAddSection(name)
    setNewSection('')
    setAddingSection(false)
  }

  const submitRename = (event: FormEvent) => {
    event.preventDefault()
    const clean = name.trim().replace(/\s+/g, ' ')
    if (!clean || clean === line?.displayName) return
    onRename(clean)
  }

  return (
    <Drawer
      open={Boolean(line)}
      onClose={onClose}
      eyebrow={target.name}
      title={line?.displayName ?? 'Item'}
      className="shopping-sheet"
    >
      {line && (
        <div className="shopping-sheet__body">
          <ProductHero line={line} />

          <form className="shopping-sheet__rename" onSubmit={submitRename}>
            <label className="field">
              <span>Item name</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                enterKeyHint="done"
                autoComplete="off"
              />
            </label>
            <Button
              type="submit"
              icon={<Check size={16} />}
              disabled={!name.trim() || name.trim().replace(/\s+/g, ' ') === line.displayName}
            >
              Save name
            </Button>
            <small className="form-hint">
              {line.source
                ? 'Renaming this also updates the product in Inventory.'
                : 'This one-off item exists only on the shopping list.'}
            </small>
          </form>

          <label className="field">
            <span>Quantity</span>
            <input
              type="number"
              min="1"
              inputMode="numeric"
              value={line.item.quantity}
              onChange={(event) => onQuantity(Number(event.target.value))}
            />
          </label>

          {line.source && usesAisles(target) ? (
            <>
              <label className="field">
                <span>Aisle in {target.name}</span>
                <select
                  value={placedAisleId}
                  onChange={(event) => onPlace(event.target.value || undefined)}
                >
                  <option value="">Not placed — shows under Other</option>
                  {aisles.map((aisle) => (
                    <option key={aisle.id} value={aisle.id}>{formatAisleOption(aisle)}</option>
                  ))}
                </select>
                <small className="form-hint">
                  Saved against the product, so this aisle is remembered for every future trip.
                </small>
              </label>

              {addingSection ? (
                <form className="shopping-sheet__section" onSubmit={submitSection}>
                  <label className="field">
                    <span>New section in {target.name}</span>
                    <input
                      autoFocus
                      value={newSection}
                      placeholder="Frozen, Baby, Health…"
                      onChange={(event) => setNewSection(event.target.value)}
                    />
                  </label>
                  <div className="shopping-sheet__section-actions">
                    <Button type="button" variant="ghost" onClick={() => setAddingSection(false)}>Cancel</Button>
                    <Button type="submit" icon={<Plus size={16} />} disabled={!newSection.trim()}>Add section</Button>
                  </div>
                </form>
              ) : (
                <button type="button" className="shopping-sheet__link" onClick={() => setAddingSection(true)}>
                  <Plus size={15} /> Add a new section to {target.name}
                </button>
              )}
            </>
          ) : usesAisles(target) && (
            <p className="shopping-sheet__note">
              This line was typed straight onto the list, so it has no product to remember an aisle against.
              Add it to Inventory to place it in {target.name}.
            </p>
          )}

          <div className="shopping-sheet__actions">
            <Button variant="ghost" icon={<Undo2 size={16} />} onClick={onClose}>Done</Button>
            <Button variant="danger" icon={<Trash2 size={16} />} onClick={onRemove}>Remove from list</Button>
          </div>
        </div>
      )}
    </Drawer>
  )
}

function ShoppingSearchSheet({ open, storeName, state, target, onClose, onAdd }: {
  open: boolean
  storeName: string
  state: InventoryPrototypeState
  target: ShopTarget
  onClose: () => void
  onAdd: AddProduct
}) {
  return <Drawer open={open} onClose={onClose} eyebrow={storeName} title="Find something to add" className="shopping-search">
    {open && <InventoryShoppingAdd items={state.items} categories={getInventoryCategories(state)} target={target} autoFocus onAdd={onAdd} />}
  </Drawer>
}

/**
 * The product as it looks on the shelf. This is the reason the sheet exists in a shop: knowing
 * which of four similar packets is the one the household actually buys.
 */
function ProductHero({ line }: { line: ShoppingLine }) {
  const [imageFailed, setImageFailed] = useState(false)
  const [enlarged, setEnlarged] = useState(false)
  const source = line.source
  const photoUrl = source?.photoUrl?.trim()
  const details = [source?.brand, source?.packageSize].filter(Boolean).join(' · ')
  const showPhoto = Boolean(photoUrl) && !imageFailed

  useEffect(() => setImageFailed(false), [photoUrl])
  useEffect(() => setEnlarged(false), [line.item.id])

  return (
    <div className="product-hero">
      {showPhoto ? (
        <button
          type="button"
          className="product-hero__image product-hero__image--tappable"
          aria-label={`Show a larger photo of ${line.displayName}`}
          onClick={() => setEnlarged(true)}
        >
          <img src={photoUrl} alt={`${line.displayName} as bought`} onError={() => setImageFailed(true)} />
          <span className="product-hero__zoom" aria-hidden="true"><Maximize2 size={14} /></span>
        </button>
      ) : (
        <div className="product-hero__image">
          <span aria-hidden="true">{source?.emoji || '🛒'}</span>
        </div>
      )}

      {enlarged && photoUrl && (
        <PhotoLightbox
          src={photoUrl}
          label={line.displayName}
          onClose={() => setEnlarged(false)}
        />
      )}
      <div className="product-hero__body">
        <strong>{line.displayName}</strong>
        {details && <small>{details}</small>}
        {source
          ? <span className="product-hero__stock">{source.quantity} {source.unit} at home</span>
          : <span className="product-hero__stock product-hero__stock--none">Typed onto the list, not an Inventory product</span>}
        {photoUrl && imageFailed && <small className="product-hero__note">Its photo could not be loaded.</small>}
        {!photoUrl && source && <small className="product-hero__note">No photo yet — add one in Inventory.</small>}
      </div>
    </div>
  )
}

/**
 * The product photo as big as the screen allows, for checking a label against the shelf. Tap
 * anywhere to dismiss. Portalled to the body so it clears the drawer it is opened from, and so
 * the shell's page transform cannot turn its fixed positioning into absolute.
 */
function PhotoLightbox({
  src,
  label,
  onClose,
}: {
  src: string
  label: string
  onClose: () => void
}) {
  useEffect(() => {
    // Captured so it beats the drawer's own Escape handler, otherwise one press closes both.
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onClose()
    }
    document.addEventListener('keydown', handleKeyDown, true)
    return () => document.removeEventListener('keydown', handleKeyDown, true)
  }, [onClose])

  return createPortal(
    <div
      className="photo-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`${label}, full size. Tap to close.`}
      onClick={onClose}
    >
      <img src={src} alt={label} />
      <span className="photo-lightbox__hint">
        <X size={15} /> Tap anywhere to close
      </span>
    </div>,
    document.body,
  )
}

function UnknownShop() {
  return (
    <div className="page shopping-page">
      <ShoppingMessage
        title="That shop is not set up"
        message="It may have been renamed or removed in Settings."
      />
      <p className="shopping-footnote"><Link to="/shopping">Back to all shops</Link></p>
    </div>
  )
}

function ShoppingMessage({
  title,
  message,
  onRetry,
}: {
  title: string
  message: string
  onRetry?: () => void
}) {
  return (
    <div className="store-empty" role="status">
      <ShoppingCart size={26} />
      <strong>{title}</strong>
      <small>{message}</small>
      {onRetry && <Button variant="secondary" onClick={onRetry}>Try again</Button>}
    </div>
  )
}
