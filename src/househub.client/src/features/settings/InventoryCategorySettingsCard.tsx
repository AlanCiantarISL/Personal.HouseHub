import { useMemo, useState, type FormEvent } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  LockKeyhole,
  PackageOpen,
  Pencil,
  Plus,
  Trash2,
  UserRoundCog,
  X,
} from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import {
  addInventoryCategory,
  getInventoryCategories,
  removeInventoryCategory,
  renameInventoryCategory,
  type InventoryPrototypeState,
} from '../../lib/inventory-prototype'
import { useSharedHouseholdState } from '../../lib/use-shared-household-state'
import { useParentMode } from '../parent-mode/ParentModeContext'
import '../../styles/inventory-category-settings.css'

const emptyInventoryState = (): InventoryPrototypeState => ({ items: [], shopping: [] })

export function InventoryCategorySettingsCard() {
  const parentMode = useParentMode()
  const inventory = useSharedHouseholdState<InventoryPrototypeState>('inventory', emptyInventoryState)
  const categories = useMemo(() => getInventoryCategories(inventory.value), [inventory.value])
  const [expanded, setExpanded] = useState(false)
  const [draft, setDraft] = useState('')
  const [confirmingRemoval, setConfirmingRemoval] = useState('')
  const [editingCategory, setEditingCategory] = useState('')
  const [renameDraft, setRenameDraft] = useState('')
  const cleanDraft = draft.trim().replace(/\s+/g, ' ')
  const duplicate = categories.some((category) => namesMatch(category, cleanDraft))
  const cleanRename = renameDraft.trim().replace(/\s+/g, ' ')
  const renameDuplicate = categories.some((category) => (
    !namesMatch(category, editingCategory) && namesMatch(category, cleanRename)
  ))

  const addCategory = (event: FormEvent) => {
    event.preventDefault()
    if (!parentMode.active) {
      parentMode.openUnlock()
      return
    }
    if (!cleanDraft || duplicate) return
    inventory.setValue((current) => addInventoryCategory(current, cleanDraft))
    setDraft('')
  }

  const startRename = (category: string) => {
    setConfirmingRemoval('')
    setEditingCategory(category)
    setRenameDraft(category)
  }

  const cancelRename = () => {
    setEditingCategory('')
    setRenameDraft('')
  }

  const saveRename = () => {
    if (!parentMode.active || !editingCategory || !cleanRename || renameDuplicate) return
    inventory.setValue((current) => renameInventoryCategory(current, editingCategory, cleanRename))
    cancelRename()
  }

  return (
    <Card className="settings-card inventory-category-settings">
      <CardHeader
        eyebrow="Inventory"
        title="Product categories"
        action={(
          <div className="settings-card__header-actions">
            {parentMode.active
              ? <span className="protected-badge protected-badge--open"><UserRoundCog size={15} /> Parent Mode active</span>
              : <button className="protected-badge" onClick={parentMode.openUnlock}><LockKeyhole size={15} /> Unlock to edit</button>}
            <button
              type="button"
              className="settings-card__disclosure"
              aria-expanded={expanded}
              aria-controls="inventory-category-settings-body"
              onClick={() => setExpanded((current) => !current)}
            >
              {categories.length} {categories.length === 1 ? 'category' : 'categories'}
              {expanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
            </button>
          </div>
        )}
      />

      {expanded && (
        <div id="inventory-category-settings-body">
          <p className="settings-note">
            These are the categories available when products are added, edited, scanned or imported.
            All items remains available in Inventory as a combined view.
          </p>

          <form className="inventory-category-settings__add" onSubmit={addCategory}>
            <label className="field">
              <span>New category</span>
              <input
                value={draft}
                disabled={!parentMode.active}
                maxLength={60}
                placeholder="e.g. Pet supplies"
                aria-invalid={duplicate}
                onChange={(event) => setDraft(event.target.value)}
              />
              {duplicate && <small className="field-error">That category already exists.</small>}
            </label>
            <Button
              type="submit"
              variant="secondary"
              icon={<Plus size={16} />}
              disabled={!parentMode.active || !cleanDraft || duplicate}
            >
              Add category
            </Button>
          </form>

          <ul className="inventory-category-settings__list">
            {categories.map((category) => {
              const itemCount = inventory.value.items.filter((item) => namesMatch(item.category, category)).length
              const confirming = confirmingRemoval === category
              const editing = namesMatch(editingCategory, category)
              const deleteDisabled = !parentMode.active || itemCount > 0 || categories.length === 1 || editing
              const deleteTitle = itemCount > 0
                ? `${itemCount} linked ${itemCount === 1 ? 'product prevents' : 'products prevent'} deletion`
                : categories.length === 1
                  ? 'Inventory needs at least one category'
                  : undefined
              return (
                <li key={category}>
                  <span className="inventory-category-settings__icon"><PackageOpen size={17} /></span>
                  <span className="inventory-category-settings__name">
                    {editing ? (
                      <input
                        autoFocus
                        value={renameDraft}
                        maxLength={60}
                        aria-label={`New name for ${category}`}
                        aria-invalid={renameDuplicate || !cleanRename}
                        onChange={(event) => setRenameDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            saveRename()
                          }
                          if (event.key === 'Escape') cancelRename()
                        }}
                      />
                    ) : <strong>{category}</strong>}
                    <small>{itemCount} {itemCount === 1 ? 'product' : 'products'}</small>
                    {editing && renameDuplicate && <small className="field-error">That category already exists.</small>}
                  </span>
                  <span className="inventory-category-settings__actions">
                    {editing ? (
                      <>
                        <button
                          type="button"
                          className="icon-button"
                          disabled={!cleanRename || renameDuplicate}
                          aria-label={`Save new name for ${category}`}
                          onClick={saveRename}
                        >
                          <Check size={16} />
                        </button>
                        <button type="button" className="icon-button" aria-label="Cancel renaming" onClick={cancelRename}>
                          <X size={16} />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="icon-button"
                        disabled={!parentMode.active}
                        aria-label={`Rename ${category}`}
                        onClick={() => startRename(category)}
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      className={`icon-button ${confirming ? 'icon-button--danger' : ''}`}
                      disabled={deleteDisabled}
                      aria-label={confirming ? `Confirm removing ${category}` : `Remove ${category}`}
                      title={deleteTitle}
                      onClick={() => {
                        if (!confirming) {
                          setConfirmingRemoval(category)
                          return
                        }
                        inventory.setValue((current) => removeInventoryCategory(current, category))
                        setConfirmingRemoval('')
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </span>
                  {confirming && (
                    <p className="inventory-category-settings__confirm" role="alert">
                      Remove this unused category?
                      <button type="button" onClick={() => setConfirmingRemoval('')}>Keep it</button>
                    </p>
                  )}
                </li>
              )
            })}
          </ul>

          {inventory.saving && <p className="inventory-category-settings__status" role="status">Saving category changes…</p>}
          {inventory.error && <p className="field-error inventory-category-settings__status" role="alert">{inventory.error.message}</p>}
        </div>
      )}
    </Card>
  )
}

function namesMatch(left: string, right: string) {
  return left.localeCompare(right, undefined, { sensitivity: 'accent' }) === 0
}
