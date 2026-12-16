import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, ShoppingBasket } from 'lucide-react'
import type { MedicineItem } from '../../api/types'
import { Button } from '../../components/ui/Button'
import type { InventoryPrototypeState } from '../../lib/inventory-prototype'
import { addPharmacyReminder, onPharmacyList, pharmacyLabel } from '../../lib/pharmacy-list'
import { createShopsSeed } from '../../lib/shops'
import { useSharedHouseholdState } from '../../lib/use-shared-household-state'

const emptyList = (): InventoryPrototypeState => ({ items: [], shopping: [] })

export function PharmacyReminder({ item }: { item: MedicineItem }) {
  const [confirming, setConfirming] = useState(false)
  const shops = useSharedHouseholdState('shops', createShopsSeed)
  const inventory = useSharedHouseholdState('inventory', emptyList)
  const label = pharmacyLabel(item)

  if (shops.loading || inventory.loading) return <p role="status">Checking shopping list…</p>
  if (shops.error || inventory.error) return <p role="alert">The shopping list is unavailable.</p>
  const pharmacy = shops.value.groups.find((group) => group.id === 'pharmacy' && group.enabled)
  if (!pharmacy || (pharmacy.destinations.length && !pharmacy.destinations.some((store) => store.enabled))) {
    return <p>Enable Pharmacy in Shops to add a reminder.</p>
  }

  const add = async () => {
    const id = crypto.randomUUID()
    try {
      await inventory.saveValue((current) => addPharmacyReminder(current, label, id))
      setConfirming(false)
    } catch {
      // The write queue reports an error below and refreshes the household copy.
    }
  }

  return (
    <div className="pharmacy-action">
      {inventory.saveError && <p role="alert">Could not confirm the reminder. Check the list before trying again.</p>}
      {inventory.saving ? (
        <p role="status">Saving reminder…</p>
      ) : onPharmacyList(inventory.value, label) ? (
        <Link to="/shopping/pharmacy"><Check size={18} /> On the pharmacy list · View list</Link>
      ) : confirming ? (
        <>
          <p>Only this label will go on your shared pharmacy list:</p>
          <strong>{label}</strong>
          <div>
            <Button variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
            <Button onClick={() => void add()}>Add reminder</Button>
          </div>
        </>
      ) : (
        <Button variant="secondary" icon={<ShoppingBasket size={18} />} onClick={() => setConfirming(true)}>
          Add to pharmacy list
        </Button>
      )}
    </div>
  )
}
