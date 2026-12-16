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
import type { QuickAddDraft } from '../features/shopping/QuickAddItemSheet'
import {
  getInventoryCategories,
  upsertShoppingItem,
  type InventoryItem,
  type InventoryPrototypeState,
  type ShoppingItem,
} from '../lib/inventory-prototype'
import {
  addScannedItemAsBought,
  applyAutoRestock,
  applyPurchase,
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
  listShopGroups,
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

const emptyInventory = (): InventoryPrototypeState => ({ items: [], shopping: [] })

const groupIcons: Record<string, LucideIcon> = {
  ShoppingCart,
  Pill,
  Hammer,
  Store,
}

export function ShoppingPage() {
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

  if (inventory.error) {
    return (
      <div className="page shopping-page">
        <ShoppingMessage
          title="The shopping list could not be loaded"
          message="House Hub could not reach the shared household list. Nothing has been replaced with sample data."
          onRetry={() => void inventory.refresh()}
        />
      </div>
    )
  }

  if (!params.groupId) {
    return <GroupPicker shops={resolved} inventory={placedInventory} onAdd={(draft) => inventory.setValue((current) => addShoppingProduct(current, draft))} saveError={inventory.saveError} />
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
      target={target}
      state={placedInventory}
      inventory={inventory}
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
        shops.setValue(() => updateShopAisles(resolved, target.storeId, (aisles) =>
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
}: {
  shops: ShopsState
  inventory: InventoryPrototypeState
  onAdd: (draft: ShoppingProductDraft) => void
  saveError: Error | null
}) {
  const groups = listShopGroups(shops)
  const openCount = inventory.shopping.filter((item) => !item.checked).length

  return (
    <div className="page shopping-page">
      <header className="page-heading shopping-heading">
        <div>
          <p className="eyebrow">Shopping</p>
          <h1>Where are we shopping today?<span className="heading-dot">.</span></h1>
          <p>
            {openCount === 0
              ? 'Nothing is on the list right now.'
              : `${openCount} ${openCount === 1 ? 'item' : 'items'} to buy across the household list.`}
          </p>
        </div>
      </header>

      <section className="shopping-home-add" aria-label="Add to shopping">
        <InventoryShoppingAdd items={inventory.items} categories={getInventoryCategories(inventory)} onAdd={onAdd} />
      </section>
      {saveError && <p role="alert">Changes could not be saved. Check your connection and add the item again.</p>}

      {groups.length === 0 ? (
        <ShoppingMessage
          title="No shops are set up yet"
          message="Add the places you shop in Settings, then they will appear here."
        />
      ) : (
        <nav className="shop-choices" aria-label="Shopping destinations">
          {groups.map((group) => {
            const destinations = listShopDestinations(group)
            return (
              <Link className="shop-choice" key={group.id} to={`/shopping/${group.id}`}>
                <ShopMark storeId={group.id} icon={groupIcons[group.icon] ?? Store} />
                <span className="shop-choice__body">
                  <strong>{group.name}</strong>
                  <small>
                    {destinations.length > 0
                      ? destinations.map((destination) => destination.name).join(' · ')
                      : 'Open the list'}
                  </small>
                </span>
                <ChevronRight size={20} aria-hidden="true" />
              </Link>
            )
          })}
        </nav>
      )}

      <p className="shopping-footnote">
        The list itself is shared. Adding something from Inventory puts it here, whichever shop you end up in.
      </p>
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
  onPlace,
  onAddSection,
}: {
  target: ShopTarget
  /** Read model, with legacy aisle numbers already projected onto placements. */
  state: InventoryPrototypeState
  inventory: ReturnType<typeof useSharedHouseholdState<InventoryPrototypeState>>
  onPlace: (itemId: string, aisleId: string | undefined) => void
  onAddSection: (name: string) => void
}) {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [mode, setMode] = useState<'list' | 'browse'>('list')
  // Pharmacy and Homemate are plain lists: there are no aisles to walk and nothing to browse.
  const canBrowse = usesAisles(target)
  const [browseQuery, setBrowseQuery] = useState('')
  const [buying, setBuying] = useState<{ lineId: string; quantity: string; expiresOn: string } | null>(null)
  const categories = useMemo(() => getInventoryCategories(state), [state])
  const catalogue = useMemo(
    () => buildStoreCatalogueView(state, target, browseQuery),
    [browseQuery, state, target],
  )

  // The store screen takes over the phone: the shell's search bar, status bar and mobile nav are
  // all noise in a shop, and the back chevron is the only navigation actually needed.
  useEffect(() => {
    document.body.classList.add('shopping-immersive')
    return () => document.body.classList.remove('shopping-immersive')
  }, [])

  const view = useMemo(() => buildStoreShoppingView(state, target), [state, target])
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
  const buyingLine = useMemo(
    () => buying
      ? view.wanted.flatMap((group) => group.lines).find((line) => line.item.id === buying.lineId)
      : undefined,
    [buying, view.wanted],
  )

  // Every write goes through the warn-level check, so un-crossing something that drops stock
  // back under its threshold puts it straight back on the list.
  const setInventory = (update: SharedStateUpdate<InventoryPrototypeState>) => {
    inventory.setValue((current) => applyAutoRestock(current, applySharedStateUpdate(current, update)))
  }

  const updateShopping = (change: (shopping: ShoppingItem[]) => ShoppingItem[]) => {
    setInventory((current) => ({ ...current, shopping: change(current.shopping) }))
  }

  const toggle = (line: ShoppingLine) => {
    // Un-crossing takes the stock back out again, so it is always safe to tap twice.
    if (line.item.checked) {
      setInventory((current) => reversePurchase(current, line.item.id))
      return
    }
    // A free-text one-off has no product to stock, so there is nothing to confirm.
    if (!line.source) {
      navigator.vibrate?.(35)
      updateShopping((shopping) => setShoppingLineChecked(shopping, line.item.id, true))
      return
    }
    setBuying({ lineId: line.item.id, quantity: String(line.item.quantity), expiresOn: '' })
  }

  const confirmPurchase = () => {
    if (!buying) return
    const quantity = Math.max(0, Math.trunc(Number(buying.quantity) || 0))
    navigator.vibrate?.(35)
    setInventory((current) => applyPurchase(current, buying.lineId, {
      quantity,
      ...(buying.expiresOn ? { expiresOn: buying.expiresOn } : {}),
    }))
    setBuying(null)
  }

  const addProduct = (draft: ShoppingProductDraft) => {
    setInventory((current) => addShoppingProduct(current, draft, target))
  }

  return (
    <div className="page shopping-page shopping-page--list">
      <header className="store-bar">
        <button
          type="button"
          className="store-bar__back"
          aria-label="Back to shops"
          onClick={() => navigate(target.groupId === target.storeId ? '/shopping' : `/shopping/${target.groupId}`)}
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
          onClick={() => setMode('list')}
        >
          To buy<span>{view.wantedCount}</span>
        </button>
        {canBrowse && (
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'browse'}
            className={mode === 'browse' ? 'is-active' : ''}
            onClick={() => setMode('browse')}
          >
            Browse aisles<span>{catalogue.total}</span>
          </button>
        )}
      </div>

      <p className="store-summary" role="status">
        {canBrowse && mode === 'browse'
          ? `${catalogue.placedCount} placed in ${target.name}${catalogue.unplacedCount > 0 ? ` · ${catalogue.unplacedCount} unplaced` : ''}`
          : view.wantedCount === 0
            ? 'Nothing left to buy.'
            : `${view.wantedCount} to buy${view.unplacedCount > 0 ? ` · ${view.unplacedCount} in Other` : ''}`}
        {view.hiddenCount > 0 && (!canBrowse || mode === 'list') ? ` · ${view.hiddenCount} sold elsewhere` : ''}
        {inventory.saving ? ' · saving…' : ''}
      </p>

      {inventory.saveError && <p className="shopping-save-error" role="alert">Changes could not be saved. Check your connection and try again.</p>}

      {canBrowse && mode === 'browse' ? (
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
                {group.aisleId === otherAisleId && <em>No aisle set for {target.name} — tap ••• to place</em>}
              </h2>
              <ul className="aisle-group__lines">
                <AnimatePresence initial={false}>
                  {group.lines.map((line) => (
                    <ShoppingRow
                      key={line.item.id}
                      line={line}
                      unplaced={group.aisleId === otherAisleId && Boolean(line.source)}
                      buying={buying?.lineId === line.item.id}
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

      {(!canBrowse || mode === 'list') && (
        <section className="store-add-product" aria-label="Add to shopping"><InventoryShoppingAdd items={state.items} categories={categories} target={target} onAdd={addProduct} /></section>
      )}

      {(!canBrowse || mode === 'list') && view.crossedOff.length > 0 && (
        <section className="crossed-off">
          <header>
            <h2>Crossed off<span>{view.crossedOff.length}</span></h2>
            <button
              type="button"
              onClick={() => {
                updateShopping(clearCrossedOff)
                showToast('Crossed-off items cleared from the list.', 'success')
              }}
            >
              Clear
            </button>
          </header>
          <ul>
            <AnimatePresence initial={false}>
              {view.crossedOff.map((line) => (
                <ShoppingRow
                  key={line.item.id}
                  line={line}
                  onToggle={() => toggle(line)}
                  onOpen={() => setEditingItemId(line.item.id)}
                />
              ))}
            </AnimatePresence>
          </ul>
        </section>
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
        onCrossOff={(lineId) => {
          navigator.vibrate?.(35)
          // A scan is a confirmation in itself, so it stocks the line quantity without a prompt.
          setInventory((current) => {
            const line = current.shopping.find((candidate) => candidate.id === lineId)
            return applyPurchase(current, lineId, { quantity: line?.quantity ?? 1 })
          })
        }}
        onBought={(item) => {
          navigator.vibrate?.(35)
          const lineId = `shopping-${Date.now()}`
          setInventory((current) => {
            const existing = current.shopping.find((line) => !line.checked && line.sourceItemId === item.id)
            const withLine = existing
              ? current
              : { ...current, shopping: [...current.shopping, {
                  id: lineId,
                  name: item.name,
                  quantity: 1,
                  sourceItemId: item.id,
                  checked: false,
                }] }
            return applyPurchase(withLine, existing?.id ?? lineId, { quantity: existing?.quantity ?? 1 })
          })
        }}
        onCreate={async (quickAdd) => {
          const created = createInventoryItemFromQuickAdd(quickAdd)
          const lineId = `shopping-${Date.now()}`
          setInventory((current) => applyPurchase(
            {
              ...current,
              // Saved at zero, then the purchase moves the bought quantity into stock.
              items: [...current.items, { ...created, quantity: 0 }],
              shopping: [...current.shopping, {
                id: lineId,
                name: created.name,
                quantity: quickAdd.quantity,
                sourceItemId: created.id,
                checked: false,
              }],
            },
            lineId,
            { quantity: quickAdd.quantity, ...(quickAdd.expiresOn ? { expiresOn: quickAdd.expiresOn } : {}) },
          ))
          navigator.vibrate?.(35)
          return created
        }}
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
  lineId: string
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
          {line.displayName}
          {line.item.quantity > 1 && <em>×{line.item.quantity}</em>}
        </span>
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
  const step = (delta: number) => onChange({ ...draft, quantity: String(Math.max(0, quantity + delta)) })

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
              autoFocus
              type="number"
              min="0"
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
      </p>

      <button type="submit" className="buy-prompt__confirm"><Check size={17} /> Got it</button>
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

          {line.source ? (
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
          ) : (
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
  onAdd: (draft: ShoppingProductDraft) => void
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

/** Turns the condensed in-shop form into a full inventory record. */
function createInventoryItemFromQuickAdd(draft: QuickAddDraft): InventoryItem {
  return {
    id: `inventory-${Date.now()}`,
    name: draft.name.trim(),
    category: draft.category.trim() || 'Uncategorized',
    quantity: Math.max(1, draft.quantity),
    lowAt: 1,
    unit: 'item',
    emoji: '📦',
    ...(draft.barcode ? { barcode: draft.barcode } : {}),
    ...(draft.brand.trim() ? { brand: draft.brand.trim() } : {}),
    ...(draft.photoUrl.trim() ? { photoUrl: draft.photoUrl.trim() } : {}),
    ...(draft.expiresOn ? { expiresOn: draft.expiresOn } : {}),
    ...(draft.provider
      ? { productLookup: { provider: draft.provider, importedAt: new Date().toISOString() } }
      : {}),
  }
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
