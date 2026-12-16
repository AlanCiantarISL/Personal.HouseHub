import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { Barcode, Check, ChevronLeft, Plus, Route, Undo2 } from 'lucide-react'
import { PageMenu } from '../../components/layout/PageMenu'
import { Drawer } from '../../components/overlays/Drawer'
import { Dialog } from '../../components/overlays/Dialog'
import { useToast } from '../../components/feedback/ToastProvider'
import { getInventoryCategories, type InventoryItem } from '../../lib/inventory-prototype'
import { buildStoreShoppingView, clearCrossedOff, reversePurchase, type ShoppingLine } from '../../lib/shopping-list'
import type { ShoppingProductDraft } from '../../lib/shopping-add'
import { recordScan } from '../../lib/scan-purchase'
import { usesAisles, type ShopTarget } from '../../lib/shops'
import { SaveNotice } from '../inventory/PantryUI'
import type { Pantry } from '../inventory/usePantry'
import { assignAisle, editLine } from './trip-edits'
import { InventoryShoppingAdd } from './InventoryShoppingAdd'
import { ShoppingScanner } from './ShoppingScanner'
import { AisleWalk } from './AisleWalk'
import { EditRequest, PickProduct } from './TripSheets'
import { ToBuy, Basket, Browse } from './TripLists'
import '../../styles/trip.css'

type Mode = 'list' | 'basket' | 'browse'
type Receipt = { id: string; label: string }

export function StoreTrip({ pantry, target, onAdd }: {
  pantry: Pantry
  target: ShopTarget
  onAdd: (draft: ShoppingProductDraft) => Promise<boolean>
}) {
  const { inventory, placed, busy, unconfirmed } = pantry
  const { showToast } = useToast()
  const [mode, setMode] = useState<Mode>('list')
  const [scanner, setScanner] = useState(false)
  const [adding, setAdding] = useState(false)
  const [walk, setWalk] = useState(false)
  const [buying, setBuying] = useState<ShoppingLine>()
  const [editing, setEditing] = useState<ShoppingLine>()
  const [recent, setRecent] = useState<Receipt>()
  const [finishing, setFinishing] = useState<Set<string>>()
  const withAisles = usesAisles(target)
  const blocked = busy || unconfirmed
  const view = useMemo(() => buildStoreShoppingView(placed, target), [placed, target])
  const categories = useMemo(() => getInventoryCategories(placed), [placed])
  const picked = view.crossedOff.reduce((sum, line) => sum + (line.item.bought?.quantity ?? line.item.quantity), 0)
  const left = view.wanted.reduce((sum, group) =>
    sum + group.lines.reduce((count, line) => count + line.item.quantity, 0), 0)
  const total = picked + left
  const tabs: { id: Mode; text: string }[] = [
    { id: 'list', text: 'To buy ' + left }, { id: 'basket', text: 'Basket ' + picked },
  ]
  if (withAisles) tabs.push({ id: 'browse', text: 'Aisles' })

  useEffect(() => {
    document.body.classList.add('shopping-immersive')
    return () => document.body.classList.remove('shopping-immersive')
  }, [])

  const switchTab = (next: Mode) => {
    setMode(next)
    setRecent(undefined)
    document.querySelector('.market-trip')?.scrollIntoView({ block: 'start' })
  }

  const moveTab = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const keys: Record<string, number> = {
      ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1,
    }
    const position = keys[event.key]
    if (position === undefined) return
    const next = tabs[position]
    if (!next) return
    event.preventDefault()
    switchTab(next.id)
    document.getElementById('trip-tab-' + next.id)?.focus()
  }

  const purchased = (id: string, label: string) => setRecent({ id, label })
  const pick = async (line: ShoppingLine) => {
    if (blocked) return
    if (line.source) return setBuying(line)
    const saved = await pantry.save((current) => editLine(current, line.item, 'done'))
    if (saved?.shopping.some((entry) => entry.id === line.item.id && entry.checked)) purchased(line.item.id, line.displayName)
  }

  const undo = async (receiptId: string) => {
    let reversed = false
    await inventory.saveValue((current) => {
      const updated = reversePurchase(current, receiptId)
      reversed = updated !== current
      return updated
    })
    return reversed
  }

  const undoFromList = async (id: string) => {
    if (blocked) return
    try {
      if (!await undo(id)) showToast('This receipt has already changed.', 'info')
      if (recent?.id === id) setRecent(undefined)
    } catch { /* SaveNotice asks for a fresh read, never a blind second write. */ }
  }

  const finish = async () => {
    if (!finishing || blocked) return
    const saved = await pantry.save((current) => ({ ...current, shopping: clearCrossedOff(current.shopping, finishing) }))
    setFinishing(undefined)
    if (saved) {
      switchTab('list')
      showToast('Trip finished. Your stock is up to date.', 'success')
    }
  }

  const place = async (item: InventoryItem, aisleId?: string) => {
    // Use the raw record for the conflict check; its placement may be derived on screen.
    const raw = inventory.value.items.find((candidate) => candidate.id === item.id)
    if (!raw) return
    let updated = false
    const saved = await pantry.save((current) => {
      const next = assignAisle(current, raw, target, aisleId)
      updated = next !== current
      return next
    })
    if (saved && !updated) showToast('This product changed. Check its current aisle.', 'info')
  }

  return <div className="grocer-page market-trip">
    <div className="trip-tools">
      <header className="trip-heading">
        <Link aria-label="Back to shops" to="/shopping"><ChevronLeft size={23} /></Link>
        <h1>{target.name}</h1>
        {withAisles && <button className="trip-walk" type="button" onClick={() => setWalk(true)} disabled={blocked}
          aria-label="Edit walking order"><Route size={19} /><span>Route</span></button>}
        <PageMenu className="trip-pages" />
      </header>
      <div className="trip-tabs" role="tablist" aria-label="Shopping views">
        {tabs.map(({ id, text }, index) => <button key={id} type="button" role="tab" id={'trip-tab-' + id}
          aria-controls="trip-panel" aria-selected={mode === id} tabIndex={mode === id ? 0 : -1}
          onClick={() => switchTab(id)} onKeyDown={(event) => moveTab(event, index)}>{text}</button>)}
      </div>
    </div>

    <SaveNotice pantry={pantry} />
    <div className="trip-body">
      <aside className="trip-summary">
        <div className="trip-progress" role="status">
          <span>{busy ? 'Saving…' : total ? picked + ' of ' + total + ' picked up' : 'Nothing to pick up'}</span>
          {total > 0 && <progress aria-label="Shopping progress" value={picked} max={total} />}
          {view.hiddenCount > 0 && <small>{view.hiddenCount} elsewhere</small>}
        </div>
        <div className="trip-dock">
          {recent && view.crossedOff.some((line) => line.item.id === recent.id) && <div className="trip-undo">
            <span role="status"><Check size={18}/>{recent.label}</span>
            <button type="button" onClick={() => void undoFromList(recent.id)} disabled={blocked}>
              <Undo2 size={17} /> Undo
            </button>
          </div>}
          <div className="grocer-pair">
            <button disabled={blocked} className="grocer-btn" type="button" onClick={() => setAdding(true)}><Plus size={19} /> Add item</button>
            <button disabled={blocked} className="grocer-btn grocer-btn--primary" type="button"
              onClick={() => setScanner(true)}><Barcode size={20} /> Scan product</button>
          </div>
        </div>
      </aside>

      <div role="tabpanel" className="trip-content" id="trip-panel" aria-labelledby={'trip-tab-' + mode}>
        {mode === 'list' ? <ToBuy view={view} onPick={pick} onEdit={setEditing} disabled={blocked} onBasket={() => switchTab('basket')} />
          : mode === 'basket' ? <Basket lines={view.crossedOff} disabled={blocked} onUndo={undoFromList}
            onFinish={() => setFinishing(new Set(view.crossedOff.map((line) => line.item.id)))} />
          : <Browse target={target} pantry={pantry} onPlace={place} />}
      </div>
    </div>

    {finishing && <Dialog open className="grocer-sheet" onClose={() => setFinishing(undefined)} title="Finish this trip?">
      <div className="grocer-form">
        <p>Stock has already been updated. Clearing these receipts ends the option to undo them. Anything left to buy stays on the list.</p>
        <div className="grocer-pair">
          <button type="button" className="grocer-btn" onClick={() => setFinishing(undefined)}>Cancel</button>
          <button type="button" className="grocer-btn grocer-btn--primary" disabled={blocked} onClick={finish}>Clear receipts</button>
        </div>
      </div>
    </Dialog>}
    {buying && <PickProduct pantry={pantry} target={target} line={buying} onClose={() => setBuying(undefined)} onPicked={purchased} />}
    {editing && <EditRequest pantry={pantry} target={target} line={editing} onClose={() => setEditing(undefined)}
      onPlace={place} onWalk={() => setWalk(true)} visible={!walk} />}
    {walk && <AisleWalk pantry={pantry} target={target} onClose={() => setWalk(false)} />}
    {adding && <Drawer open className="grocer-sheet" title="Add to your list" eyebrow={target.name} onClose={() => setAdding(false)}>
      <SaveNotice pantry={pantry} />
      <InventoryShoppingAdd items={placed.items} categories={categories} target={target} autoFocus disabled={blocked} onAdd={onAdd} />
    </Drawer>}
    <ShoppingScanner open={scanner} storeName={target.name} storeId={target.storeId}
      state={placed} categories={categories} onClose={() => setScanner(false)} onLookup={pantry.lookup} onUndo={undo}
      onRecord={(scan) => inventory.saveValue((current) => recordScan(current, scan.creating && !withAisles
        ? { ...scan, item: { ...scan.item, onlyAtStoreIds: [target.storeId] } } : scan))} />
  </div>
}
