import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, Plus } from 'lucide-react'
import { Drawer } from '../../components/overlays/Drawer'
import { SaveNotice } from '../inventory/PantryUI'
import type { Pantry } from '../inventory/usePantry'
import { addAisleSection, formatAisleHeader, generateNumberedAisles, moveAisleBy, type ShopTarget } from '../../lib/shops'
import { saveWalkingOrder } from './trip-edits'

export function AisleWalk({ target, pantry, onClose }: {
  target: ShopTarget
  pantry: Pantry
  onClose: () => void
}) {
  const [original] = useState(target)
  const [aisles, setAisles] = useState(target.aisles)
  const [section, setSection] = useState('')
  const [stale, setStale] = useState(false)
  const disabled = pantry.busy || pantry.unconfirmed || stale
  const label = section.trim().replace(/\s+/g, ' ')
  const numbered = /^(aisle\s*)?\d+$/i.test(label)
  const number = Number(label.replace(/^aisle\s*/i, ''))
  const duplicate = aisles.some((aisle) => numbered ? aisle.number === number : aisle.name?.toLowerCase() === label.toLowerCase())
  const invalid = numbered && (!Number.isSafeInteger(number) || number > 9999)

  const add = () => {
    if (!label || invalid || duplicate || disabled) return
    setAisles(numbered ? generateNumberedAisles(aisles, target.storeId, number, number)
      : addAisleSection(aisles, target.storeId, label))
    setSection('')
  }

  const save = async () => {
    if (disabled || label) return
    if (JSON.stringify(aisles) === JSON.stringify(original.aisles)) return onClose()
    let applied = false
    try {
      await pantry.shops.saveValue((current) => {
        const updated = saveWalkingOrder(current, pantry.inventory.value, original, aisles)
        applied = updated !== current
        return updated
      })
      if (applied) onClose()
      else setStale(true)
    } catch {
      // SaveNotice keeps the draft on screen until the household copy can be checked.
    }
  }

  return <Drawer open className="grocer-sheet" title="Walking order" eyebrow={target.name} onClose={onClose}>
    <div className="grocer-form">
      <SaveNotice pantry={pantry} />
      {stale && <p role="alert">This shop changed on another device. Close and reopen the walking order before editing.</p>}
      <p className="grocer-note">Start at the entrance. Move the sections into the order you pass them. Everyone sees the same route.</p>
      <form className="walk-new" onSubmit={(event) => { event.preventDefault(); add() }}>
        <input aria-label="New aisle or section" value={section} autoComplete="off" maxLength={70}
          placeholder="Aisle 2 or Bakery" onChange={(event) => setSection(event.target.value)} />
        <button className="grocer-btn" disabled={!label || invalid || duplicate || disabled}><Plus size={18} /> Add</button>
      </form>
      {duplicate && <small role="alert" className="grocer-note">That section is already on your route.</small>}
      {invalid && <small role="alert" className="grocer-note">Use an aisle number under 10,000.</small>}
      <ol className="walk-order">
        {aisles.map((aisle, index) => {
          const title = formatAisleHeader(aisle)
          return <li key={aisle.id}>
            <span>{index + 1}</span><strong>{title}</strong>
            <button type="button" disabled={disabled || index === 0} aria-label={'Move ' + title + ' up'}
              onClick={() => setAisles(moveAisleBy(aisles, aisle.id, -1))}><ArrowUp size={19} /></button>
            <button type="button" disabled={disabled || index === aisles.length - 1} aria-label={'Move ' + title + ' down'}
              onClick={() => setAisles(moveAisleBy(aisles, aisle.id, 1))}><ArrowDown size={19} /></button>
          </li>
        })}
      </ol>
      <div className="grocer-footer">
        <button type="button" className="grocer-btn grocer-btn--primary" disabled={disabled || !!label} onClick={save}>
          <Check size={18} /> Save walking order
        </button>
      </div>
    </div>
  </Drawer>
}
