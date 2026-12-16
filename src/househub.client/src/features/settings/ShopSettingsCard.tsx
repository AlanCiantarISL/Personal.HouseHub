import { useMemo, useState, type FormEvent } from 'react'
import {
  ChevronDown,
  ChevronUp,
  ListOrdered,
  LockKeyhole,
  Plus,
  Store,
  Trash2,
  UserRoundCog,
  Wand2,
} from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { useParentMode } from '../parent-mode/ParentModeContext'
import { useSharedHouseholdState } from '../../lib/use-shared-household-state'
import type { InventoryPrototypeState } from '../../lib/inventory-prototype'
import {
  addAisleSection,
  countItemsInAisle,
  createShopsSeed,
  formatAisleHeader,
  generateNumberedAisles,
  listShopTargets,
  moveAisleBy,
  moveAisleToPosition,
  normalizeInventoryPlacements,
  removeAisle,
  resolveShops,
  sortAisles,
  updateAisle,
  updateShopAisles,
  type ShopsState,
  type ShopTargetOption,
  type StoreAisle,
} from '../../lib/shops'
import '../../styles/shop-settings.css'

export function ShopSettingsCard() {
  const parentMode = useParentMode()
  const shops = useSharedHouseholdState<ShopsState>('shops', createShopsSeed)
  const inventory = useSharedHouseholdState<InventoryPrototypeState>(
    'inventory',
    () => ({ items: [], shopping: [] }),
    { pollIntervalMs: false },
  )

  // Until anything is laid out, PAMA is derived from the aisle numbers already in Inventory, so
  // this editor shows the same layout the shop screen does.
  const resolved = useMemo(
    () => resolveShops(shops.value, inventory.value),
    [inventory.value, shops.value],
  )
  const stores = useMemo(() => listShopTargets(resolved), [resolved])
  // Same projection the shop screen uses, so "items placed here" counts legacy aisle numbers too.
  const placedItems = useMemo(
    () => normalizeInventoryPlacements(inventory.value, resolved).items,
    [inventory.value, resolved],
  )
  const [expanded, setExpanded] = useState(false)
  const [selectedStoreId, setSelectedStoreId] = useState('')
  const selected = stores.find((store) => store.storeId === selectedStoreId) ?? stores[0]
  const aisleCount = stores.reduce((total, store) => total + store.aisles.length, 0)

  const editAisles = (change: (aisles: StoreAisle[]) => StoreAisle[]) => {
    if (!selected) return
    // Edits build on the resolved layout, so the first change also persists a derived one.
    shops.setValue(() => updateShopAisles(resolved, selected.storeId, change))
  }

  return (
    <Card className="settings-card shop-settings">
      <CardHeader
        eyebrow="Shopping"
        title="Shops and aisles"
        action={(
          <div className="settings-card__header-actions">
            {parentMode.active
              ? <span className="protected-badge protected-badge--open"><UserRoundCog size={15} /> Parent Mode active</span>
              : <button className="protected-badge" onClick={parentMode.openUnlock}><LockKeyhole size={15} /> Unlock to edit</button>}
            <button
              type="button"
              className="settings-card__disclosure"
              aria-expanded={expanded}
              aria-controls="shop-settings-body"
              onClick={() => setExpanded((current) => !current)}
            >
              {aisleCount} {aisleCount === 1 ? 'aisle' : 'aisles'}
              {expanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
            </button>
          </div>
        )}
      />

      {expanded && (
        <div id="shop-settings-body">
          <p className="settings-note">
            Shopping asks where you are going, then groups the household list by that store&rsquo;s aisles in
            walking order. Sections without an aisle number, like Frozen or Baby, can sit anywhere in the walk.
          </p>

          <div className="shop-settings__stores" role="group" aria-label="Choose a store to lay out">
            {stores.map((store) => (
              <button
                key={store.storeId}
                type="button"
                className={`shop-settings__store ${store.storeId === selected?.storeId ? 'is-selected' : ''}`}
                aria-pressed={store.storeId === selected?.storeId}
                onClick={() => setSelectedStoreId(store.storeId)}
              >
                <Store size={16} />
                <span>{store.label}</span>
                <small>{store.aisles.length ? `${store.aisles.length} aisles` : 'Not laid out'}</small>
              </button>
            ))}
          </div>

          {selected && (
            <AisleEditor
              store={selected}
              disabled={!parentMode.active}
              itemCount={(aisleId) => countItemsInAisle(placedItems, selected.storeId, aisleId)}
              onGenerate={(from, to) => editAisles((aisles) => generateNumberedAisles(aisles, selected.storeId, from, to))}
              onAddSection={(name) => editAisles((aisles) => addAisleSection(aisles, selected.storeId, name))}
              onRename={(aisleId, name) => editAisles((aisles) => updateAisle(aisles, aisleId, { name }))}
              onMoveBy={(aisleId, delta) => editAisles((aisles) => moveAisleBy(aisles, aisleId, delta))}
              onMoveTo={(aisleId, position) => editAisles((aisles) => moveAisleToPosition(aisles, aisleId, position))}
              onRemove={(aisleId) => editAisles((aisles) => removeAisle(aisles, aisleId))}
            />
          )}
        </div>
      )}

      {shops.error && <p className="field-error" role="alert">{shops.error.message}</p>}
    </Card>
  )
}

function AisleEditor({
  store,
  disabled,
  itemCount,
  onGenerate,
  onAddSection,
  onRename,
  onMoveBy,
  onMoveTo,
  onRemove,
}: {
  store: ShopTargetOption
  disabled: boolean
  itemCount: (aisleId: string) => number
  onGenerate: (from: number, to: number) => void
  onAddSection: (name: string) => void
  onRename: (aisleId: string, name: string) => void
  onMoveBy: (aisleId: string, delta: number) => void
  onMoveTo: (aisleId: string, position: number) => void
  onRemove: (aisleId: string) => void
}) {
  const ordered = useMemo(() => sortAisles(store.aisles), [store.aisles])
  const [from, setFrom] = useState('1')
  const [to, setTo] = useState('45')
  const [sectionName, setSectionName] = useState('')
  const [confirmingRemoval, setConfirmingRemoval] = useState('')

  const generate = (event: FormEvent) => {
    event.preventDefault()
    const start = Number(from)
    const end = Number(to)
    if (!Number.isFinite(start) || !Number.isFinite(end)) return
    onGenerate(start, end)
  }

  const addSection = (event: FormEvent) => {
    event.preventDefault()
    if (!sectionName.trim()) return
    onAddSection(sectionName)
    setSectionName('')
  }

  return (
    <section className="aisle-editor" aria-label={`${store.label} aisles`}>
      <div className="aisle-editor__tools">
        <form className="aisle-editor__tool" onSubmit={generate}>
          <p className="eyebrow"><Wand2 size={13} /> Generate numbered aisles</p>
          <div className="aisle-editor__range">
            <label className="field">
              <span>From</span>
              <input type="number" min="0" inputMode="numeric" value={from} disabled={disabled} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label className="field">
              <span>To</span>
              <input type="number" min="0" inputMode="numeric" value={to} disabled={disabled} onChange={(event) => setTo(event.target.value)} />
            </label>
            <Button type="submit" variant="secondary" icon={<ListOrdered size={16} />} disabled={disabled}>Generate</Button>
          </div>
          <small className="form-hint">Numbers {store.label} already has are skipped, so this is safe to run again.</small>
        </form>

        <form className="aisle-editor__tool" onSubmit={addSection}>
          <p className="eyebrow"><Plus size={13} /> Add a section</p>
          <label className="field">
            <span>Name</span>
            <input
              value={sectionName}
              disabled={disabled}
              placeholder="Frozen, Baby, Health…"
              onChange={(event) => setSectionName(event.target.value)}
            />
          </label>
          <div className="aisle-editor__tool-footer">
            <small className="form-hint">A section has no aisle number and can sit anywhere in the walk.</small>
            <Button type="submit" variant="secondary" icon={<Plus size={16} />} disabled={disabled || !sectionName.trim()}>Add</Button>
          </div>
        </form>
      </div>

      {ordered.length === 0 ? (
        <p className="aisle-editor__empty">
          {store.label} has no aisles yet. Generate a range or add the sections you actually walk past.
        </p>
      ) : (
        <ol className="aisle-editor__list">
          {ordered.map((aisle, index) => {
            const count = itemCount(aisle.id)
            const confirming = confirmingRemoval === aisle.id
            return (
              <li className="aisle-row" key={aisle.id}>
                <span className="aisle-row__position">
                  <label>
                    <span className="sr-only">Position of {formatAisleHeader(aisle)}</span>
                    <input
                      type="number"
                      min="1"
                      max={ordered.length}
                      inputMode="numeric"
                      value={index + 1}
                      disabled={disabled}
                      onChange={(event) => {
                        const next = Number(event.target.value)
                        if (Number.isFinite(next)) onMoveTo(aisle.id, next - 1)
                      }}
                    />
                  </label>
                </span>

                <span className="aisle-row__identity">
                  <strong>{aisle.number === undefined ? 'Section' : `Aisle ${aisle.number}`}</strong>
                  <label>
                    <span className="sr-only">Name for {formatAisleHeader(aisle)}</span>
                    <input
                      value={aisle.name ?? ''}
                      disabled={disabled}
                      placeholder={aisle.number === undefined ? 'Section name' : 'Optional label'}
                      onChange={(event) => onRename(aisle.id, event.target.value)}
                    />
                  </label>
                  <small>{count === 0 ? 'No items placed here' : `${count} ${count === 1 ? 'item' : 'items'} placed here`}</small>
                </span>

                <span className="aisle-row__actions">
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Move ${formatAisleHeader(aisle)} earlier`}
                    disabled={disabled || index === 0}
                    onClick={() => onMoveBy(aisle.id, -1)}
                  >
                    <ChevronUp size={17} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Move ${formatAisleHeader(aisle)} later`}
                    disabled={disabled || index === ordered.length - 1}
                    onClick={() => onMoveBy(aisle.id, 1)}
                  >
                    <ChevronDown size={17} />
                  </button>
                  <button
                    type="button"
                    className={`icon-button ${confirming ? 'icon-button--danger' : ''}`}
                    aria-label={confirming
                      ? `Confirm removing ${formatAisleHeader(aisle)}`
                      : `Remove ${formatAisleHeader(aisle)}`}
                    disabled={disabled}
                    onClick={() => {
                      if (!confirming) {
                        setConfirmingRemoval(aisle.id)
                        return
                      }
                      onRemove(aisle.id)
                      setConfirmingRemoval('')
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </span>

                {confirming && (
                  <p className="aisle-row__confirm" role="alert">
                    {count === 0
                      ? 'Remove this aisle?'
                      : `${count} ${count === 1 ? 'item moves' : 'items move'} to Other. Remove it?`}
                    <button type="button" onClick={() => setConfirmingRemoval('')}>Keep it</button>
                  </p>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
