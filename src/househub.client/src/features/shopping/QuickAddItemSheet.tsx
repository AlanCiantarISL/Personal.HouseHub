import { useRef, useState, type FormEvent } from 'react'
import { Camera, ImageOff, PackagePlus, X } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { readInventoryPhoto } from '../inventory/inventory-photo'

export interface QuickAddDraft {
  barcode: string
  name: string
  brand: string
  category: string
  photoUrl: string
  quantity: number
  expiresOn: string
  provider: string
}

/**
 * The condensed version of the Inventory product form, for adding something you are holding in a
 * shop. Deliberately only asks for a photo, a name, an expiry and a quantity.
 */
export function QuickAddItemSheet({
  draft,
  storeName,
  categories,
  onChange,
  onCancel,
  onSave,
}: {
  draft: QuickAddDraft
  storeName: string
  categories: string[]
  onChange: (draft: QuickAddDraft) => void
  onCancel: () => void
  onSave: () => Promise<void>
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [imageFailed, setImageFailed] = useState(false)

  const update = <K extends keyof QuickAddDraft>(field: K, value: QuickAddDraft[K]) => {
    onChange({ ...draft, [field]: value })
  }

  // Downscaled straight into the item, the same way the Inventory editor does it. No upload and
  // no Parent Mode, so anyone in the shop can photograph what they are holding. Smaller than the
  // Inventory default because these are captured in bulk during a trip.
  const capturePhoto = async (file: File) => {
    setPhotoError('')
    setUploading(true)
    try {
      const photoUrl = await readInventoryPhoto(file, 900, 0.72)
      setImageFailed(false)
      update('photoUrl', photoUrl)
    } catch {
      setPhotoError('That photo could not be read. The item itself can still be added without one.')
    } finally {
      setUploading(false)
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!draft.name.trim() || saving) return
    setSaving(true)
    try {
      await onSave()
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="quick-add" onSubmit={submit}>
      <p className="eyebrow"><PackagePlus size={13} /> New to the household</p>
      <h3>Add it while you are here</h3>
      <p className="quick-add__intro">
        House Hub does not know this barcode yet. Add the essentials now and it will be crossed off in {storeName}.
      </p>

      <div className="quick-add__photo">
        <div className="quick-add__thumb">
          {draft.photoUrl && !imageFailed
            ? <img src={draft.photoUrl} alt="" onError={() => setImageFailed(true)} />
            : <ImageOff size={26} />}
        </div>
        <div className="quick-add__photo-actions">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void capturePhoto(file)
            }}
          />
          <Button
            type="button"
            variant="secondary"
            icon={<Camera size={16} />}
            busy={uploading}
            onClick={() => fileRef.current?.click()}
          >
            {draft.photoUrl ? 'Replace photo' : 'Take a photo'}
          </Button>
          {draft.photoUrl && (
            <button type="button" className="quick-add__clear" onClick={() => update('photoUrl', '')}>
              <X size={13} /> Remove
            </button>
          )}
          <small className="form-hint">Optional, and saved straight onto the item.</small>
        </div>
      </div>
      {photoError && <small className="field-error" role="alert">{photoError}</small>}

      <label className="field">
        <span>Name</span>
        <input
          autoFocus={!draft.name}
          value={draft.name}
          onChange={(event) => update('name', event.target.value)}
          placeholder="What is it?"
          enterKeyHint="done"
        />
      </label>

      <div className="quick-add__row">
        <label className="field">
          <span>Quantity</span>
          <input
            type="number"
            min="1"
            inputMode="numeric"
            value={draft.quantity}
            onChange={(event) => update('quantity', Math.max(1, Number(event.target.value) || 1))}
          />
        </label>
        <label className="field">
          <span>Expiry <small>Optional</small></span>
          <input
            type="date"
            value={draft.expiresOn}
            onChange={(event) => update('expiresOn', event.target.value)}
          />
        </label>
      </div>

      <label className="field">
        <span>Category</span>
        <select value={draft.category} onChange={(event) => update('category', event.target.value)}>
          {[...new Set([draft.category, ...categories].filter(Boolean))].map((category) => (
            <option key={category}>{category}</option>
          ))}
        </select>
      </label>

      {draft.provider && (
        <small className="quick-add__source">Suggested details from {draft.provider}.</small>
      )}

      <div className="inventory-scanner__actions inventory-scanner__actions--sticky">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button type="submit" icon={<PackagePlus size={17} />} busy={saving} disabled={!draft.name.trim()}>
          Add and cross off
        </Button>
      </div>
    </form>
  )
}
