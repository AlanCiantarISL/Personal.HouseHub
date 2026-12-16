import { useState } from 'react'
import { ChevronRight, Minus, Plus, Search, Undo2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Drawer } from '../../components/overlays/Drawer'
import { SaveNotice, WaitingForPantry } from '../inventory/PantryUI'
import { usePantry } from '../inventory/usePantry'
import { useStockChanges } from '../inventory/useStockChanges'

/** A short, stable queue for checking the fridge. Never move a row under a tapping finger. */
export default function KitchenCheck({ close }: { close: () => void }) {
  const pantry = usePantry()
  const { last, adjust, undo } = useStockChanges(pantry)
  const [search, setSearch] = useState('')
  const [order] = useState(() => [...pantry.inventory.value.items]
    .sort((a, b) => Number(b.quantity <= b.lowAt) - Number(a.quantity <= a.lowAt) || a.name.localeCompare(b.name))
    .map(item => item.id))
  const byId = new Map(pantry.inventory.value.items.map(item => [item.id, item]))
  const query = search.toLocaleLowerCase().trim()
  const matches = order.flatMap(id => {
    const item = byId.get(id)
    return item && [item.name, item.category, item.brand, item.barcode].some(text => text?.toLocaleLowerCase().includes(query)) ? [item] : []
  })
  const blocked = pantry.busy || pantry.unconfirmed
  return <Drawer open title="Kitchen check" eyebrow="Update stock at home" onClose={() => !pantry.busy && close()}>
    {pantry.unavailable || pantry.loading ? <WaitingForPantry page="Stock" pantry={pantry} /> : <div className="kitchen">
      <label className="kitchen-search"><Search size={19} />
        <input value={search} onChange={event => setSearch(event.target.value)} aria-label="Find a product at home" placeholder="Search by name or shelf" type="search" />
      </label>
      <SaveNotice pantry={pantry} />
      <div className="kitchen-change" role="status">
        {pantry.busy ? 'Saving…' : !last || pantry.unconfirmed ? 'Use − when you use one and + when you find an extra.' :
          <><span>{last.after.name}: {last.after.quantity} at home{last.automaticLine ? ' · Added to shopping' : ''}</span>
            <button onClick={() => void undo()}><Undo2 size={17} /> Undo</button></>}
      </div>
      {!matches.length ? <p>{order.length ? 'No matching products.' : 'Add your first product in Inventory.'}</p> :
        <ul>{matches.slice(0, 12).map(item => <li key={item.id}>
          <div><strong>{item.name}</strong><small>{[item.brand, item.packageSize, item.category].filter(Boolean).join(' · ')}</small></div>
          <button disabled={blocked || item.quantity <= 0} aria-label={'Use one ' + item.name} onClick={() => void adjust(item, -1)}><Minus size={18} /></button>
          <span>{item.quantity}</span>
          <button disabled={blocked} aria-label={'Add one ' + item.name} onClick={() => void adjust(item, 1)}><Plus size={18} /></button>
        </li>)}</ul>}
      {matches.length > 12 && <small>Showing the first 12. Search for another product above.</small>}
      <Link to="/inventory">Open full inventory <ChevronRight size={17} /></Link>
    </div>}
  </Drawer>
}
