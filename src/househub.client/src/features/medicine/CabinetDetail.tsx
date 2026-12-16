import { useState } from 'react'
import { Archive, ArchiveRestore, CalendarDays, FileText, LockKeyhole, MapPin, Pencil, UserRound } from 'lucide-react'
import type { MedicineItem, MedicineStatus } from '../../api/types'
import { useToast } from '../../components/feedback/ToastProvider'
import { Dialog } from '../../components/overlays/Dialog'
import { Button } from '../../components/ui/Button'
import { getMedicineStatusLabel } from '../../lib/medicine'
import { useParentMode } from '../parent-mode/ParentModeContext'
import { dateLine, displayDate, stockStates } from './cabinet'
import { changedElsewhere, type CabinetApi } from './cabinetApi'
import { CabinetMedia, PackPhoto } from './CabinetMedia'
import { PharmacyReminder } from './PharmacyReminder'

export function PackDate({ item }: { item: MedicineItem }) {
  const date = dateLine(item)
  if (!date) return null
  return (
    <span className={'cab-date cab-date--' + date.tone}>
      {date.timing && <strong>{date.timing}</strong>}
      <span>{date.text}</span>
    </span>
  )
}

export function StockPicker({ value, onChange, busy = false }: {
  value: MedicineStatus; onChange: (status: MedicineStatus) => void; busy?: boolean
}) {
  return (
    <div role="group" aria-label="Update stock" className="cab-picker">
      {stockStates.map(status => (
        <button key={status} type="button" aria-pressed={status === value} disabled={busy}
          onClick={() => { if (status !== value) onChange(status) }}>{getMedicineStatusLabel(status)}</button>
      ))}
    </div>
  )
}

export function CabinetDetail({ api, item, onChanged, onClose, onEdit }: {
  api: CabinetApi; item: MedicineItem; onChanged: (item?: MedicineItem) => void; onClose: () => void; onEdit: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<'photo' | 'prescription' | null>(null)
  const { showToast } = useToast()
  const parent = useParentMode()
  const update = async (patch: { status: MedicineStatus } | { hidden: boolean }) => {
    setBusy(true)
    setError('')
    try {
      const updated = await api.update(item, patch)
      onChanged(updated)
      if ('hidden' in patch) {
        onClose()
        showToast(updated.isHidden ? 'Moved to cabinet history.' : 'Restored to the cabinet.', 'success')
      }
    } catch (reason) {
      onChanged()
      setError(changedElsewhere(reason)
        ? 'This pack changed on another device. Check the latest record before trying again.'
        : 'Could not confirm the change. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const media = preview === 'photo' ? item.photoUrl : preview === 'prescription' ? item.prescriptionDocumentUrl : null
  if (media) {
    return (
      <Dialog open className="cab-panel cab-viewer" title={preview === 'photo' ? 'Pack photo' : 'Prescription'} onClose={() => setPreview(null)}>
        <CabinetMedia source={media} api={api} description={preview === 'photo' ? 'Pack photo' : 'Prescription'} />
        <div className="cab-actions">
          <Button variant="secondary" onClick={() => setPreview(null)}>Back to record</Button>
          <Button variant="ghost" icon={<LockKeyhole size={17} />} onClick={() => void parent.lock()}>Lock now</Button>
        </div>
      </Dialog>
    )
  }
  return (
    <Dialog open className="cab-panel cab-detail" title={item.name} description={item.strengthOrForm ?? undefined} onClose={onClose}>
      <div className="cab-stack">
        <div className="cab-facts">
          {item.photoUrl ? (
            <button type="button" className="cab-enlarge" onClick={() => setPreview('photo')} aria-label="Enlarge pack photo">
              <PackPhoto source={item.photoUrl} api={api} large />
            </button>
          ) : <PackPhoto source={null} api={api} large />}
          <div>
            {item.isHidden && <strong>In history · {getMedicineStatusLabel(item.status)}</strong>}
            <PackDate item={item} />
            <span className="cab-location"><MapPin size={16} />{item.storageLocation || 'No location recorded'}</span>
            {item.prescribedFor && <span className="cab-location"><UserRound size={16} />{item.prescribedFor}</span>}
          </div>
        </div>
        {error && <p className="cab-warning" role="alert">{error}</p>}
        {!item.isHidden && (
          <section className="cab-stack cab-stock-controls">
            <h3>Stock</h3>
            <StockPicker busy={busy} value={item.status} onChange={status => void update({ status })} />
            {busy && <p role="status">Saving…</p>}
            <PharmacyReminder key={item.updatedAtUtc} item={item} />
          </section>
        )}
        <div className="cab-actions cab-edit-line">
          <h3><CalendarDays size={18} />Dates</h3>
          <Button variant="secondary" disabled={busy} onClick={onEdit} icon={<Pencil size={16} />}>Edit record</Button>
        </div>
        <dl className="cab-dates">
          <Entry label="Pack expiry" date={item.manufacturerExpiryDate} />
          <Entry label="Opened" date={item.openedDate} />
          <Entry label="Discard after" date={item.discardAfterDate} />
          {item.prescriptionDate && <Entry label="Prescribed" date={item.prescriptionDate} />}
        </dl>
        {(item.reason || item.dosage || item.doctorInstructions || item.prescriptionDocumentUrl) && (
          <details className="cab-fold">
            <summary><FileText size={18} />Saved instructions &amp; notes</summary>
            <div className="cab-stack">
              <p>These are the notes saved with this pack, not a treatment recommendation.</p>
              <dl className="cab-notes">
                {item.reason && <div><dt>Reason</dt><dd>{item.reason}</dd></div>}
                {item.dosage && <div><dt>Dosage as recorded</dt><dd>{item.dosage}</dd></div>}
                {item.doctorInstructions && <div><dt>Doctor’s instructions</dt><dd>{item.doctorInstructions}</dd></div>}
              </dl>
              {item.prescriptionDocumentUrl && <Button variant="secondary" onClick={() => setPreview('prescription')}>View prescription</Button>}
            </div>
          </details>
        )}
        {(item.category || item.barcode) && <dl className="cab-notes">
          {item.category && <div><dt>Category</dt><dd>{item.category}</dd></div>}
          {item.barcode && <div><dt>Barcode</dt><dd>{item.barcode}</dd></div>}
        </dl>}
        <div className="cab-actions">
          <Button variant="ghost" disabled={busy} icon={item.isHidden ? <ArchiveRestore size={18} /> : <Archive size={18} />}
            onClick={() => void update({ hidden: !item.isHidden })}>{item.isHidden ? 'Restore' : 'Move to history'}</Button>
          <Button variant="ghost" icon={<LockKeyhole size={17} />} onClick={() => void parent.lock()}>Lock now</Button>
        </div>
      </div>
    </Dialog>
  )
}

function Entry({ label, date }: { label: string; date: string | null }) {
  return <div><dt>{label}</dt><dd>{date ? displayDate(date) : 'Not set'}</dd></div>
}
