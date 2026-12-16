import { useState } from 'react'
import { ShoppingBasket } from 'lucide-react'
import { Dialog } from '../../components/overlays/Dialog'
import { Button } from '../../components/ui/Button'
import type { InventoryItem } from '../../lib/inventory-prototype'

interface RestockReviewProps {
  items: InventoryItem[]
  saving: boolean
  failed: boolean
  onClose: () => void
  onAdd: (selection: ReadonlySet<string>) => Promise<void>
}

export function RestockReview({ items, saving, failed, onClose, onAdd }: RestockReviewProps) {
  // A low item that arrives during review stays unselected until explicitly picked.
  const [picked, setPicked] = useState(() => new Set(items.map((item) => item.id)))
  const selection = new Set(items.filter((item) => picked.has(item.id)).map((item) => item.id))

  return (
    <Dialog open onClose={onClose} title="Restock" description="Choose what to put on your shopping list. This won’t change stock." className="restock-review">
      {items.length === 0 && !saving && <p>Nothing left to add.</p>}
      {items.map((item) => (
        <label key={item.id}>
          <input type="checkbox" checked={picked.has(item.id)} disabled={saving} onChange={(event) => {
            const next = new Set(picked)
            if (event.target.checked) next.add(item.id)
            else next.delete(item.id)
            setPicked(next)
          }} />
          <span><strong>{item.name}</strong><small>{[item.brand, item.packageSize, item.category].filter(Boolean).join(' · ')}</small></span>
          <span>{item.quantity} left</span>
        </label>
      ))}
      {failed && <p role="alert">Could not confirm your changes. Check the list before trying again.</p>}
      <footer>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button icon={<ShoppingBasket size={17} />} busy={saving} disabled={!selection.size} onClick={() => void onAdd(selection)}>
          Add {selection.size} to list
        </Button>
      </footer>
    </Dialog>
  )
}
