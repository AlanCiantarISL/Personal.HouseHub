import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Barcode, ListFilter, PackageOpen, Plus, Search, ShoppingBasket, Undo2, X } from 'lucide-react'
import { useToast } from '../components/feedback/ToastProvider'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import { InventoryBarcodeScanner } from '../features/inventory/InventoryBarcodeScanner'
import { findInventoryBarcodeConflict } from '../features/inventory/barcode-lookup'
import { PantryShelf } from '../features/inventory/GroceryArt'
import { EmptyShelf, SaveNotice, WaitingForPantry } from '../features/inventory/PantryUI'
import { ProductEditor, type EditorStart } from '../features/inventory/ProductEditor'
import { RestockReview } from '../features/inventory/RestockReview'
import { StockCard, StockFilters } from '../features/inventory/StockShelf'
import { removeProduct, saveProduct } from '../features/inventory/stock-edits'
import { usePantry } from '../features/inventory/usePantry'
import { useStockChanges } from '../features/inventory/useStockChanges'
import { filterInventoryItems, getInventoryCategories, type InventoryFilter, type InventoryItem } from '../lib/inventory-prototype'
import { isInventoryItemOnShoppingList, listRestockableItems } from '../lib/shopping-list'
import { localCalendarDay } from '../lib/stock-dates'
import '../styles/inventory-page.css'

export function InventoryPage() {
  const parent = useParentMode()
  const pantry = usePantry()
  const stock = useStockChanges(pantry)
  const { inventory, busy, unconfirmed } = pantry
  const { items, shopping } = inventory.value
  const { showToast } = useToast()
  const [params, setParams] = useSearchParams()
  const [category, setCategory] = useState('All')
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [editor, setEditor] = useState<EditorStart>()
  const [scanner, setScanner] = useState(false)
  const [highlight, setHighlight] = useState('')
  const [today, setToday] = useState(localCalendarDay)
  const requested = params.get('filter')
  const filter = requested === 'low' || requested === 'out' || requested === 'dates' ? requested : 'all'
  const reviewing = params.get('review') === '1'
  const categories = useMemo(() => getInventoryCategories(inventory.value), [inventory.value])
  const activeCategory = categories.includes(category) ? category : 'All'
  const restockable = useMemo(() => listRestockableItems(inventory.value), [inventory.value])
  const visible = useMemo(() => filterInventoryItems(items, activeCategory, query, filter, today),
    [items, activeCategory, query, filter, today])
  const disabled = busy || unconfirmed

  useEffect(() => {
    // The family tablet can stay on this screen overnight.
    const update = () => setToday(localCalendarDay())
    const timer = window.setInterval(update, 60_000)
    document.addEventListener('visibilitychange', update)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update) }
  }, [])

  useEffect(() => {
    if (!parent.active) {
      setEditor(undefined)
      setScanner(false)
    }
  }, [parent.active])

  useEffect(() => {
    if (!highlight || scanner || editor) return
    const row = [...document.querySelectorAll<HTMLElement>('[data-inventory-id]')].find((item) => item.dataset.inventoryId === highlight)
    row?.scrollIntoView({ block: 'center' })
    const timer = window.setTimeout(() => setHighlight(''), 4000)
    return () => window.clearTimeout(timer)
  }, [highlight, scanner, editor])

  const setView = (value: InventoryFilter, review = false) => {
    const next = new URLSearchParams()
    if (value !== 'all') next.set('filter', value)
    if (review) next.set('review', '1')
    setParams(next, { replace: true, preventScrollReset: true })
  }

  const clear = () => { setCategory('All'); setQuery(''); setView('all') }
  const reveal = (item: InventoryItem) => { clear(); setHighlight(item.id) }
  const edit = (product?: InventoryItem, barcode?: string) => parent.openProtected(() => {
    setScanner(false)
    setEditor({ product, barcode, linked: product ? shopping.filter((line) => line.sourceItemId === product.id) : [] })
  })

  const save = async (item: InventoryItem) => {
    if (!parent.active || disabled) return
    let changed = false
    const saved = await pantry.save((current) => {
      const updated = saveProduct(current, editor?.product, item)
      changed = updated !== current
      return updated
    })
    if (!saved) return
    const duplicate = item.barcode && findInventoryBarcodeConflict(saved.items, item.barcode, item.id)
    if (duplicate) {
      reveal(duplicate)
      showToast(duplicate.name + ' already has this barcode. No duplicate added.', 'info')
    } else if (changed) {
      reveal(item)
      showToast(item.name + ' saved.', 'success')
    } else {
      showToast('This product changed. Reopen it before editing.', 'error')
    }
    setEditor(undefined)
    setScanner(false)
  }

  const remove = async () => {
    if (!parent.active || !editor?.product) return
    const product = editor.product
    const saved = await pantry.save((current) => removeProduct(current, product, editor.linked))
    if (!saved) return
    if (saved.items.some((item) => item.id === product.id)) showToast('The product or list changed. Nothing removed.', 'error')
    else showToast(product.name + ' removed.', 'info')
    setEditor(undefined)
    stock.dismiss()
  }

  if (pantry.loading || pantry.unavailable) return <WaitingForPantry page="Inventory" pantry={pantry} />

  return <div className="grocer-page stock">
    <header className="grocer-hero grocer-hero--stock">
      <div>
        <h1>Inventory</h1>
        <p>{items.length ? items.length + (items.length === 1 ? ' product' : ' products') + ' tracked' : 'What’s at home?'}</p>
      </div>
      <PantryShelf />
      <div className="inventory-page__actions">
        <Link className="grocer-btn" to="/shopping"><ShoppingBasket size={18} /> List</Link>
        <button type="button" className="grocer-btn" disabled={disabled}
          onClick={() => parent.openProtected(() => setScanner(true))}><Barcode size={19} /> Scan</button>
        <button type="button" className="grocer-btn grocer-btn--primary" disabled={disabled} onClick={() => edit()}>
          <Plus size={18} /> Add item
        </button>
      </div>
    </header>
    <SaveNotice pantry={pantry} />
    <StockFilters items={items} today={today} active={filter} onChange={(next) => {
      setCategory('All')
      setQuery('')
      setView(next)
    }} />
    {restockable.length > 0 && <div className="stock-review">
      <ShoppingBasket size={19} aria-hidden="true" />
      <span>{restockable.length} low {restockable.length === 1 ? 'item isn’t' : 'items aren’t'} on the list</span>
      <button type="button" disabled={disabled} onClick={() => setView(filter, true)}>Review</button>
    </div>}
    <div className="stock-search">
      <label className="market-find__bar">
        <Search size={20} aria-hidden="true" />
        <input aria-label="Search inventory" type="search" value={query} onChange={(event) => setQuery(event.target.value)}
          placeholder="Find in stock" />
      </label>
      <label className="stock-categories">
        <ListFilter size={18} aria-hidden="true" />
        <select value={activeCategory} aria-label="Filter by category" onChange={(event) => setCategory(event.target.value)}>
          <option value="All">All categories</option>
          {categories.map((name) => <option value={name} key={name}>{name}</option>)}
        </select>
      </label>
    </div>

    <div className="grocer-heading stock-heading">
      <h2>{filter === 'dates' ? 'Dates to check' : filter === 'out' ? 'Out of stock' : filter === 'low' ? 'Running low'
        : activeCategory === 'All' ? 'At home' : activeCategory}</h2>
      <span role="status">{busy ? 'Saving…' : visible.length + ' shown'}</span>
    </div>
    {filter === 'dates' && <p className="grocer-note">Expired or due in the next 7 days, earliest first.</p>}
    {visible.length > 0 ? <div className="stock-grid">
      {visible.map((item) => <StockCard key={item.id} item={item} today={today} highlight={highlight === item.id}
        onEdit={() => edit(item)} disabled={disabled} onList={isInventoryItemOnShoppingList(shopping, item)}
        onCount={(delta) => void stock.adjust(item, delta)} onAdd={() => void stock.add(item)} />)}
    </div> : <EmptyShelf icon={PackageOpen} title={items.length ? 'Nothing matches this view' : 'No products yet'}>
      {items.length > 0 ? <button className="grocer-btn" type="button" onClick={clear}>Show all inventory</button>
        : <p>Add a product or scan the barcode to get started.</p>}
    </EmptyShelf>}
    {stock.last && !scanner && !editor && !reviewing && <div className="stock-undo">
      <span role="status">{stock.last.after.name}: {stock.last.after.quantity} left{stock.last.automaticLine && ' · added to list'}</span>
      <button type="button" disabled={disabled} onClick={stock.undo}><Undo2 size={17} /> Undo</button>
      <button type="button" aria-label="Dismiss stock update" onClick={stock.dismiss}><X size={18} /></button>
    </div>}

    {reviewing && <RestockReview items={restockable} saving={busy} failed={unconfirmed}
      onClose={() => setView(filter)} onAdd={async (selection) => { if (await stock.restock(selection)) setView(filter) }} />}
    {editor && parent.active && parent.token && <ProductEditor pantry={pantry} start={editor} token={parent.token}
      categories={categories} onClose={() => setEditor(undefined)} onSave={save} onDelete={remove} />}
    <InventoryBarcodeScanner open={parent.active && scanner} items={items} categories={categories}
      onClose={() => setScanner(false)} onLookup={pantry.lookup} onRefresh={inventory.refresh} onSave={save}
      onEdit={edit} onManualEntry={(barcode) => edit(undefined, barcode)} onExistingFound={reveal}
      onIncrement={(item) => { if (parent.active && !disabled) void stock.adjust(item, 1) }}
      blocked={disabled} unconfirmed={unconfirmed} />
  </div>
}
