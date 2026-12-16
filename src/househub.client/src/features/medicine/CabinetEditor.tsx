import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Camera, FileText, ImagePlus, Paperclip, ScanBarcode, Trash2 } from 'lucide-react'
import { ApiError } from '../../api/client'
import type { MedicineItem, MedicineUpsertRequest } from '../../api/types'
import { useToast } from '../../components/feedback/ToastProvider'
import { Drawer } from '../../components/overlays/Drawer'
import { Dialog } from '../../components/overlays/Dialog'
import { Button } from '../../components/ui/Button'
import { BarcodeCameraView } from '../inventory/BarcodeCameraView'
import { initialRecord } from './cabinet'
import { changedElsewhere, type CabinetApi, type FileChange } from './cabinetApi'
import { CabinetMedia } from './CabinetMedia'
import { StockPicker } from './CabinetDetail'

interface EditorProps {
  people: string[]
  original: MedicineItem | null
  barcode?: string
  api: CabinetApi
  onChanged: (updated?: MedicineItem) => void
  onClose: () => void
  onSaved: (id: string) => void
  onDeleted: () => void
}

export function CabinetEditor({ people, original, barcode, api, onChanged, onClose, onSaved, onDeleted }: EditorProps) {
  // Keep the version we actually edited, not a row replaced by the next background refresh.
  const [base, setBase] = useState(original)
  const [form, setForm] = useState(() => initialRecord(original, barcode))
  const [photo, setPhoto] = useState<FileChange>(null)
  const [prescription, setPrescription] = useState<FileChange>(null)
  const [camera, setCamera] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<'delete' | 'leave' | null>(null)
  const { showToast } = useToast()
  const changed = JSON.stringify(form) !== JSON.stringify(initialRecord(base, barcode))
  const update = <K extends keyof MedicineUpsertRequest>(key: K, value: MedicineUpsertRequest[K]) =>
    setForm(current => ({ ...current, [key]: value }))

  const cancel = () => {
    if (busy) return
    if (changed || photo || prescription) setConfirm('leave')
    else onClose()
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    if (!form.name.trim()) return setError('Enter the name on the pack.')
    if (form.openedDate && form.discardAfterDate && form.discardAfterDate < form.openedDate) {
      return setError('Discard after cannot be before the opened date.')
    }
    setBusy(true)
    setError('')
    let saved = base
    let stage = 'record'
    try {
      if (!base || changed) {
        saved = await api.save(base, { ...form, name: form.name.trim() })
        setBase(saved)
        setForm(initialRecord(saved))
      }
      if (!saved) return
      // Each accepted attachment produces a new version. A failed second upload must
      // never delete the record or repeat the first upload when the parent retries.
      if (photo) {
        stage = 'photo'
        saved = await api.attach(saved, 'photo', photo)
        setBase(saved)
        setPhoto(null)
      }
      if (prescription) {
        stage = 'prescription'
        saved = await api.attach(saved, 'prescription', prescription)
        setBase(saved)
        setPrescription(null)
      }
      onChanged(saved)
      onSaved(saved.id)
      showToast(original ? 'Changes saved.' : 'Added to the cabinet.', 'success')
    } catch (reason) {
      onChanged()
      const partial = stage !== 'record' ? 'Record saved. Could not confirm the ' + stage + ' change. ' : ''
      if (changedElsewhere(reason)) {
        setError(partial + 'This record changed on another device. Close and reopen it to check the latest version.')
      } else if (reason instanceof ApiError && [400, 413].includes(reason.status)) {
        setError(partial + reason.message)
      } else {
        setError(partial ? partial + 'Check your connection, then retry.' : 'Could not confirm the save. Check the cabinet before trying again.')
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!base || busy) return
    setBusy(true)
    try {
      await api.remove(base)
      onChanged()
      onDeleted()
      showToast('Record deleted.', 'success')
    } catch (reason) {
      onChanged()
      setConfirm(null)
      setError(changedElsewhere(reason)
        ? 'This record changed on another device. Close and reopen it before deleting.'
        : 'Could not confirm the deletion. Check your connection.')
    } finally {
      setBusy(false)
    }
  }

  if (confirm) {
    return (
      <Dialog open title={confirm === 'delete' ? 'Delete this record?' : 'Leave without saving?'} className="cab-panel"
        onClose={() => { if (!busy) setConfirm(null) }}>
        <div className="cab-stack">
          <p>{confirm === 'delete'
            ? 'This permanently removes ' + base?.name + ' and its files. Move it to history instead if you want to keep a copy.'
            : 'Any unsaved changes to this record will be lost.'}</p>
          <div className="cab-actions">
            <Button disabled={busy} variant="secondary" onClick={() => setConfirm(null)}>Keep editing</Button>
            {confirm === 'delete'
              ? <Button busy={busy} variant="danger" onClick={() => void remove()}>Delete permanently</Button>
              : <Button variant="danger" onClick={onClose}>Discard changes</Button>}
          </div>
        </div>
      </Dialog>
    )
  }

  return (
    <Drawer open className="cab-panel cab-edit" title={base ? 'Edit medicine' : 'Add medicine'} eyebrow="Medicine cabinet" onClose={cancel}>
      <form className="cab-stack" onSubmit={submit} autoComplete="off">
        <fieldset className="cab-stack" disabled={busy}>
          <label className="cab-field">Name on the pack
            <input required maxLength={160} value={form.name} onChange={event => update('name', event.target.value)} />
          </label>
          <div className="cab-pair">
            <label className="cab-field">Strength or form
              <input maxLength={120} value={form.strengthOrForm ?? ''} onChange={event => update('strengthOrForm', event.target.value)} />
            </label>
            <label className="cab-field">Kept in
              <input maxLength={160} placeholder="Shelf or room" value={form.storageLocation ?? ''} onChange={event => update('storageLocation', event.target.value)} />
            </label>
          </div>
          <FilePicker api={api} current={base?.photoUrl} change={photo} onChange={setPhoto} />
          <StockPicker value={form.status} onChange={value => update('status', value)} />
          <div className="cab-stack cab-date-inputs">
            <h3>Dates on the pack</h3>
            <label className="cab-field">Pack expiry
              <input type="date" value={form.manufacturerExpiryDate ?? ''} onChange={event => update('manufacturerExpiryDate', event.target.value || null)} />
            </label>
            <div className="cab-pair">
              <label className="cab-field">Opened
                <input type="date" value={form.openedDate ?? ''} onChange={event => update('openedDate', event.target.value || null)} />
              </label>
              <label className="cab-field">Discard after
                <input type="date" value={form.discardAfterDate ?? ''} onChange={event => update('discardAfterDate', event.target.value || null)} />
              </label>
            </div>
            <p>The cabinet shows the earlier of the pack expiry and discard date.</p>
          </div>
          <div className="cab-barcode">
            <label className="cab-field">Barcode
              <input maxLength={128} value={form.barcode ?? ''} inputMode="numeric" onChange={event => update('barcode', event.target.value)} />
            </label>
            <Button type="button" variant="secondary" icon={<ScanBarcode size={19} />} onClick={() => setCamera(value => !value)}>
              {camera ? 'Stop' : 'Scan'}
            </Button>
          </div>
          {camera && <BarcodeCameraView active attempt={0} onDetected={value => { update('barcode', value); setCamera(false) }} />}
          <PeoplePicker people={people} value={form.prescribedFor} onChange={value => update('prescribedFor', value)} />
          <details className="cab-fold">
            <summary><FileText size={17} />Prescription &amp; notes</summary>
            <div className="cab-stack">
              <FilePicker api={api} current={base?.prescriptionDocumentUrl} change={prescription} onChange={setPrescription} document />
              <label className="cab-field">Prescription date
                <input type="date" value={form.prescriptionDate ?? ''} onChange={event => update('prescriptionDate', event.target.value || null)} />
              </label>
              <label className="cab-field">Reason
                <textarea rows={2} maxLength={500} value={form.reason ?? ''} onChange={event => update('reason', event.target.value)} />
              </label>
              <label className="cab-field">Dosage as instructed
                <textarea rows={2} maxLength={500} value={form.dosage ?? ''} onChange={event => update('dosage', event.target.value)} />
              </label>
              <label className="cab-field">Doctor’s instructions
                <textarea rows={4} maxLength={4000} value={form.doctorInstructions ?? ''} onChange={event => update('doctorInstructions', event.target.value)} />
              </label>
              <p>Copy only the wording you were given. House Hub does not calculate doses.</p>
            </div>
          </details>
          <label className="cab-field">Category
            <input maxLength={80} value={form.category ?? ''} onChange={event => update('category', event.target.value)} />
          </label>
          {base && <Button type="button" className="cab-delete" icon={<Trash2 size={17} />} variant="ghost" onClick={() => setConfirm('delete')}>
            Delete record
          </Button>}
        </fieldset>
        <footer>
          {error && <p className="cab-warning" role="alert">{error}</p>}
          <div className="cab-actions">
            <Button type="button" variant="ghost" disabled={busy} onClick={cancel}>Cancel</Button>
            <Button type="submit" busy={busy}>{base ? 'Save changes' : 'Add medicine'}</Button>
          </div>
        </footer>
      </form>
    </Drawer>
  )
}

function PeoplePicker({ people, value, onChange }: { people: string[]; value: string | null; onChange: (value: string | null) => void }) {
  const selected = value?.split(',').map(part => part.trim()).filter(Boolean) ?? []
  const toggle = (person: string) => {
    const next = selected.includes(person) ? selected.filter(name => person !== name)
      : person === 'Everyone' ? [person] : [...selected.filter(name => name !== 'Everyone'), person]
    onChange(next.join(', ') || null)
  }
  return (
    <div className="cab-people-field">
      <label className="cab-field">For
        <input maxLength={80} placeholder="Names, separated by commas" value={value ?? ''} onChange={event => onChange(event.target.value)} />
      </label>
      {selected.every(person => people.includes(person)) && <div className="cab-people" role="group" aria-label="Recent people">
        {people.map(person => <button key={person} type="button" aria-pressed={selected.includes(person)}
          disabled={!selected.includes(person) && person !== 'Everyone' && (value?.length ?? 0) + person.length + 2 > 80}
          onClick={() => toggle(person)}>{person}</button>)}
      </div>}
    </div>
  )
}

interface FilePickerProps {
  api: CabinetApi
  document?: boolean
  current?: string | null
  change: FileChange
  onChange: (change: FileChange) => void
}

function FilePicker({ api, document = false, current, change, onChange }: FilePickerProps) {
  const [error, setError] = useState('')
  const preview = change === 'remove' ? null : change ?? current
  const types = ['image/jpeg', 'image/png', 'image/webp']
  if (document) types.push('application/pdf')
  const limit = document ? 12 : 8
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!types.includes(file.type)) return setError('Choose a JPEG, PNG or WebP' + (document ? ' image or a PDF.' : ' image.'))
    if (file.size === 0 || file.size > limit * 1024 * 1024) return setError('Choose a non-empty file up to ' + limit + ' MB.')
    setError('')
    onChange(file)
  }
  return (
    <section className="cab-file">
      {document ? <Paperclip aria-hidden="true" size={26} /> : <span className="cab-photo">
        {preview ? <CabinetMedia api={api} source={preview} description="Photo preview" /> : <Camera size={28} />}
      </span>}
      <div>
        <strong>{document ? preview instanceof File ? preview.name : preview ? 'Prescription attached' : 'Prescription' : 'Pack photo'}</strong>
        <div className="cab-file-actions">
          <label><Camera size={16} />Camera<input aria-label={document ? 'Take prescription photo' : 'Take pack photo'}
            type="file" capture="environment" accept="image/*" onChange={choose} /></label>
          <label><ImagePlus size={16} />{document ? 'Image or PDF' : 'Library'}<input aria-label={document ? 'Choose prescription' : 'Choose pack photo'}
            type="file" accept={types.join(',')} onChange={choose} /></label>
          {preview && <button type="button" onClick={() => { setError(''); onChange(current ? 'remove' : null) }}>Remove</button>}
          {change && current && <button type="button" onClick={() => { setError(''); onChange(null) }}>Undo</button>}
        </div>
        {change === 'remove' && <p>Will be removed on save.</p>}
        {error && <p className="cab-warning" role="alert">{error}</p>}
      </div>
    </section>
  )
}
