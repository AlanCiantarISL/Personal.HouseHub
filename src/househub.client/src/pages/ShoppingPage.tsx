import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ChevronRight, Hammer, Pill, ShoppingBag, Store, type LucideIcon } from 'lucide-react'
import { useToast } from '../components/feedback/ToastProvider'
import { MarketBag, ProductMark } from '../features/inventory/GroceryArt'
import { EmptyShelf, SaveNotice, Stepper, WaitingForPantry } from '../features/inventory/PantryUI'
import { usePantry } from '../features/inventory/usePantry'
import { InventoryShoppingAdd } from '../features/shopping/InventoryShoppingAdd'
import { EditRequest } from '../features/shopping/TripSheets'
import { StoreTrip } from '../features/shopping/StoreTrip'
import { editLine } from '../features/shopping/trip-edits'
import { getInventoryCategories, type ShoppingItem } from '../lib/inventory-prototype'
import { addShoppingProduct, type ShoppingProductDraft } from '../lib/shopping-add'
import { buildStoreShoppingView, type ShoppingLine } from '../lib/shopping-list'
import { getStoreLogo, type ShopTarget, usesAisles } from '../lib/shops'
import '../styles/shopping-page.css'

export function ShoppingPage() {
  const { groupId, destinationId } = useParams()
  const pantry = usePantry()
  const [editing, setEditing] = useState<ShoppingLine>()
  const { inventory, placed, stores, resolved, busy, unconfirmed } = pantry
  const { showToast } = useToast()
  const group = resolved.groups.find((entry) => entry.enabled && entry.id === groupId)
  const target = stores.find((store) => store.groupId === groupId && store.storeId === (destinationId ?? groupId))

  if (pantry.loading || pantry.unavailable) return <WaitingForPantry page="Shopping" pantry={pantry} />

  const add = async (draft: ShoppingProductDraft) => {
    let changed = false
    const saved = await pantry.save((current) => {
      const updated = addShoppingProduct(current, draft, target)
      changed = updated !== current
      return updated
    })
    if (!saved || !changed) return false
    showToast(draft.name + ' added to shopping.', 'success')
    return true
  }

  if (target) return <StoreTrip key={target.storeId} pantry={pantry} target={target} onAdd={add} />

  if (groupId && (!group || destinationId)) {
    return <div className="grocer-page">
      <EmptyShelf icon={Store} title="This shop isn’t available">
        <Link className="grocer-btn" to="/shopping"><ArrowLeft size={17} /> Back to shops</Link>
      </EmptyShelf>
    </div>
  }

  const adjust = async (line: ShoppingItem, quantity: number) => {
    let changed = false
    const saved = await pantry.save((current) => {
      const updated = editLine(current, line, { name: line.name, quantity })
      changed = updated !== current
      return updated
    })
    if (saved && !changed) showToast('This item changed on another device. Check the latest list.', 'info')
  }

  const items = new Map(placed.items.map((item) => [item.id, item]))
  const wanted = placed.shopping.filter((line) => !line.checked)
  const common = wanted.filter((line) => !line.createdAtGroupId && !items.get(line.sourceItemId ?? '')?.onlyAtStoreIds?.length)
  const dedicated = wanted.length - common.length
  const choices = groupId ? stores.filter((store) => store.groupId === groupId) : stores
  const icons: Record<string, LucideIcon> = { Hammer, Pill }

  return <div className="grocer-page market">
    {group && <Link className="market__back" to="/shopping"><ArrowLeft size={18} /> All shops</Link>}
    <header className="grocer-hero grocer-hero--shopping">
      <div>
        <h1>{group?.name ?? 'Shopping'}</h1>
        <p>{wanted.length ? wanted.length + (wanted.length === 1 ? ' product' : ' products') + ' on your list' : 'Your list is clear'}</p>
      </div>
      <MarketBag />
    </header>
    <SaveNotice pantry={pantry} />
    <div className="market-grid">
      {!group && <section className="market-plan" aria-label="Shared shopping list">
        <InventoryShoppingAdd items={placed.items} categories={getInventoryCategories(placed)} disabled={busy || unconfirmed} onAdd={add} />
      </section>}
      <section className="market-shops">
        <div className="grocer-heading">
          <h2>Shop by store</h2>
          <Link to="/settings">Manage</Link>
        </div>
        {choices.length > 0 ? <nav className="market-stores" aria-label="Shopping destinations">
          {choices.map((store) => {
            const view = buildStoreShoppingView(placed, store)
            const only = view.wanted.find((entry) => entry.aisleId === 'dedicated')?.lines.length ?? 0
            const label = view.crossedOff.length ? view.crossedOff.length + ' picked up'
              : usesAisles(store) ? view.wantedCount + ' to buy'
              : only ? only + ' just here' : 'Shared list'
            const icon = resolved.groups.find((entry) => entry.id === store.groupId)?.icon ?? ''
            const href = '/shopping/' + store.groupId + (store.groupId === store.storeId ? '' : '/' + store.storeId)
            return <Link key={href} to={href}>
              <ShopMark target={store} icon={icons[icon] ?? Store} />
              <span><strong>{store.name}</strong><small>{label}</small></span>
              <ChevronRight size={17} aria-hidden="true" />
            </Link>
          })}
        </nav> : <EmptyShelf icon={Store} title="No shops yet"><p>Add your favourite shops in Settings.</p></EmptyShelf>}
      </section>
      {editing && <EditRequest visible line={editing} pantry={pantry} onClose={() => setEditing(undefined)} />}
      {!group && <section className="market-list">
        <div className="grocer-heading">
          <h2>To buy</h2>
          <Link to="/inventory">Inventory <ChevronRight size={16} /></Link>
        </div>
        {common.length > 0 ? <ul className="grocer-paper">
          {common.map((line) => {
            const item = items.get(line.sourceItemId ?? '')
            return <li key={line.id}>
              <button type="button" className="market-list__edit" aria-label={'Edit request for ' + line.name}
                onClick={() => setEditing({ item: line, displayName: line.name, source: item })} disabled={busy || unconfirmed}>
                <ProductMark item={item} />
                <span className="grocer-product">
                  <strong>{line.name}</strong>
                  {item && <small>{[item.brand, item.packageSize, item.quantity + ' at home'].filter(Boolean).join(' · ')}</small>}
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              <Stepper value={line.quantity} label={line.name} disabled={busy || unconfirmed} onChange={(value) => void adjust(line, value)} />
            </li>
          })}
        </ul> : <EmptyShelf icon={ShoppingBag} title={dedicated ? 'Just store-specific items left' : 'Nothing to pick up yet'}>
          <p>{dedicated ? 'Choose a store to see its list.' : 'Search above or add something from Inventory.'}</p>
        </EmptyShelf>}
        {common.length > 0 && dedicated > 0 && <p className="grocer-note">
          {dedicated} more {dedicated === 1 ? 'item shows' : 'items show'} only in the relevant shop.
        </p>}
        {inventory.saving && <span role="status" className="sr-only">Saving the list</span>}
      </section>}
    </div>
  </div>
}

function ShopMark({ target, icon: Icon }: { target: ShopTarget; icon: LucideIcon }) {
  const [failed, setFailed] = useState(false)
  const logo = getStoreLogo(target.storeId)
  return <span aria-hidden="true" className="market-logo">
    {logo && !failed ? <img src={logo} alt="" onError={() => setFailed(true)} /> : <Icon size={24} />}
  </span>
}
