import { useMemo, useState } from 'react'
import { Check, MoreHorizontal, PackageOpen, Plus, Search, ShoppingBasket, Undo2 } from 'lucide-react'
import { EmptyShelf } from '../inventory/PantryUI'
import { ProductMark } from '../inventory/GroceryArt'
import type { Pantry } from '../inventory/usePantry'
import { upsertShoppingItem, type InventoryItem } from '../../lib/inventory-prototype'
import { buildStoreCatalogueView, isInventoryItemOnShoppingList, type ShoppingLine, type StoreShoppingView } from '../../lib/shopping-list'
import { formatAisleOption, isHiddenInStore, otherAisleId, readPlacement, type ShopTarget } from '../../lib/shops'
import { editLine } from './trip-edits'

export function ToBuy({ view, onPick, onEdit, onBasket, disabled }: {
  view: StoreShoppingView
  onPick: (line: ShoppingLine) => void
  onEdit: (line: ShoppingLine) => void
  onBasket: () => void
  disabled: boolean
}) {
  if (!view.wanted.length) return <EmptyShelf icon={ShoppingBasket} title={view.crossedOff.length ? 'All picked up' : 'Nothing on this list'}>
    {view.crossedOff.length ? <button className="grocer-btn" type="button" onClick={onBasket}>Review basket</button>
      : <p>Scan a product or add something from Inventory.</p>}
  </EmptyShelf>
  return <div className="trip-aisles">
    {view.wanted.map((group) => <section key={group.aisleId} className="aisle-group">
      <h2 className="aisle-group__bar">
        {group.header}
        {group.aisleId === otherAisleId && !view.wanted.some((entry) => entry.aisleId !== otherAisleId)
          ? <small>No aisle set</small> : null}
      </h2>
      <ul className="grocer-paper">
        {group.lines.map((line) => <li key={line.item.id} className="shopping-row">
          <button type="button" className="trip-line" onClick={() => onPick(line)} disabled={disabled}>
            <ProductMark item={line.source} />
            <span className="shopping-row__name grocer-product">
              <strong>{line.displayName}</strong>
              {line.source && <small>{[line.source.brand, line.source.packageSize, line.source.quantity + ' at home'].filter(Boolean).join(' · ')}</small>}
            </span>
            <b>×{line.item.quantity}</b>
            <span className="sr-only">Cross off</span>
          </button>
          <button type="button" className="trip-options" aria-label={'Options for ' + line.displayName}
            disabled={disabled} onClick={() => onEdit(line)}><MoreHorizontal size={22} /></button>
        </li>)}
      </ul>
    </section>)}
  </div>
}

export function Basket({ lines, disabled, onUndo, onFinish }: {
  lines: ShoppingLine[]
  disabled: boolean
  onUndo: (id: string) => void
  onFinish: () => void
}) {
  if (!lines.length) return <EmptyShelf icon={ShoppingBasket} title="Your basket is empty">
    <p>Scan a product or tap a line in To buy.</p>
  </EmptyShelf>
  return <>
    <div className="grocer-heading">
      <h2>Picked up</h2>
      <button type="button" className="grocer-btn grocer-btn--primary" disabled={disabled} onClick={onFinish}>Finish trip</button>
    </div>
    <ul className="grocer-paper">
      {[...lines].reverse().map(({ item, displayName, source }) => <li key={item.id}>
        <ProductMark item={source} />
        <span className="grocer-product">
          <strong>{displayName}</strong>
          <small>{item.bought ? '+' + item.bought.quantity + ' in Inventory' : 'Crossed off the list'}</small>
        </span>
        <button type="button" className="grocer-btn grocer-btn--quiet" aria-label={'Undo ' + displayName}
          disabled={disabled} onClick={() => onUndo(item.id)}><Undo2 size={17} /> Undo</button>
      </li>)}
    </ul>
  </>
}

export function Browse({ target, pantry, onPlace }: {
  target: ShopTarget
  pantry: Pantry
  onPlace: (item: InventoryItem, aisleId?: string) => void
}) {
  const { placed } = pantry
  const [query, setQuery] = useState('')
  const [confirm, setConfirm] = useState<string>()
  const catalogue = useMemo(() => buildStoreCatalogueView(placed, target, query), [placed, target, query])
  const open = new Map(placed.shopping.filter((line) => !line.checked).map((line) => [line.id, line]))
  const disabled = pantry.busy || pantry.unconfirmed

  const add = async (item: InventoryItem) => {
    const id = crypto.randomUUID()
    await pantry.save((current) => {
      const latest = current.items.find((product) => product.id === item.id)
      if (!latest || isHiddenInStore(latest, target.storeId) || isInventoryItemOnShoppingList(current.shopping, latest)) return current
      return { ...current, shopping: upsertShoppingItem(current.shopping, latest, 1, id) }
    })
  }

  return <div className="trip-aisles">
    <label className="market-find__bar">
      <Search size={20} aria-hidden="true" />
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Filter products"
        placeholder="Search products in this shop" />
    </label>
    {!catalogue.total && <EmptyShelf icon={PackageOpen} title={query ? 'No matching products' : 'Nothing here yet'}>
      <p>{query ? 'Try a shorter name or clear the search.' : 'Add something to your inventory first.'}</p>
    </EmptyShelf>}
    {catalogue.groups.map((group) => <section key={group.aisleId} className="aisle-group">
      <h2 className="aisle-group__bar">{group.header}</h2>
      <ul className="grocer-paper">
        {group.entries.map(({ item, lineId, onList }) => {
          const line = lineId && open.get(lineId)
          const confirming = line && confirm === item.id
          return <li className="trip-browse" key={item.id}>
            <ProductMark item={item} />
            <span className="grocer-product">
              <strong>{item.name}</strong>
              <small>{[item.brand, item.packageSize, item.quantity + ' at home'].filter(Boolean).join(' · ')}</small>
            </span>
            <button type="button" className={onList ? 'grocer-btn grocer-btn--quiet' : 'grocer-btn'}
              aria-label={onList ? 'On list: ' + item.name : 'Add ' + item.name + ' to the list'}
              onClick={() => onList ? setConfirm(confirming ? undefined : item.id) : void add(item)}
              disabled={disabled || (onList && !line)}>
              {onList ? <><Check size={17} /> On list</> : <><Plus size={17} /> Add</>}
            </button>
            {confirming && line && <div className="grocer-pair">
              <button type="button" className="grocer-btn" onClick={() => setConfirm(undefined)}>Keep on list</button>
              <button type="button" className="grocer-btn grocer-btn--danger" disabled={disabled}
                onClick={async () => { await pantry.save((state) => editLine(state, line, 'remove')); setConfirm(undefined) }}>
                Remove {line.quantity}
              </button>
            </div>}
            {target.aisles.length > 0 && <select className="trip-location" value={readPlacement(item, target.storeId) ?? ''}
              disabled={disabled} aria-label={'Aisle for ' + item.name + ' in ' + target.name}
              onChange={(event) => onPlace(item, event.target.value || undefined)}>
              <option value="">Set aisle</option>
              {target.aisles.map((aisle) => <option key={aisle.id} value={aisle.id}>{formatAisleOption(aisle)}</option>)}
            </select>}
          </li>
        })}
      </ul>
    </section>)}
  </div>
}
