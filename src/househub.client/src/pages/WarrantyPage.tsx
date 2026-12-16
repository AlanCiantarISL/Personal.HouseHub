import { useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CalendarDays,
  CircleAlert,
  FileText,
  LoaderCircle,
  LockKeyhole,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
} from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Drawer } from '../components/overlays/Drawer'
import { useToast } from '../components/feedback/ToastProvider'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import {
  calculateWarrantyExpiry,
  formatWarrantyDate,
  formatWarrantyLength,
  getWarrantyCoverageState,
  parseWarrantyYears,
  type WarrantyRecord,
} from '../lib/warranties'
import {
  deleteHouseholdAttachment,
  formatAttachmentSize,
  listHouseholdAttachments,
  uploadHouseholdAttachment,
} from '../lib/household-attachments'
import './ShowcasePages.css'

interface WarrantyDraft {
  id: string | null
  name: string
  retailer: string
  place: string
  purchased: string
  warrantyYears: number
  expires: string
  serialNumber: string
  notes: string
  documents: string[]
}

export function WarrantyPage() {
  const parentMode = useParentMode()
  const { showToast } = useToast()
  const warrantyStateStore = useSharedHouseholdState<WarrantyRecord[]>('warranties', [])
  const records = Array.isArray(warrantyStateStore.value) ? warrantyStateStore.value : []
  const setRecords = warrantyStateStore.setValue
  const queryClient = useQueryClient()
  const attachments = useQuery({
    queryKey: ['household-attachments', 'warranty'],
    queryFn: () => listHouseholdAttachments('warranty'),
  })
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'covered' | 'attention'>('all')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [uploadingRecordId, setUploadingRecordId] = useState<string | null>(null)
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<string | null>(null)
  const [draft, setDraft] = useState<WarrantyDraft>(() => createBlankDraft())

  const visible = useMemo(() => records.filter((record) => {
    const state = getWarrantyCoverageState(record.expires)
    const haystack = [
      record.name,
      record.retailer,
      record.place,
      record.serialNumber,
      record.notes,
    ].filter(Boolean).join(' ').toLocaleLowerCase('en-GB')
    if (query && !haystack.includes(query.toLocaleLowerCase('en-GB'))) return false
    if (filter === 'covered' && state.tone !== 'good') return false
    if (filter === 'attention' && state.tone === 'good') return false
    return true
  }), [filter, query, records])
  const covered = records.filter((record) => getWarrantyCoverageState(record.expires).tone !== 'danger').length

  const runProtected = (action: () => void) => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode to change household records.', 'info')
      return
    }
    action()
  }

  const beginAdd = () => runProtected(() => {
    setDraft(createBlankDraft())
    setDrawerOpen(true)
  })

  const beginEdit = (record: WarrantyRecord) => runProtected(() => {
    setDraft({
      id: record.id,
      name: record.name,
      retailer: record.retailer ?? '',
      place: record.place ?? '',
      purchased: record.purchased,
      warrantyYears: parseWarrantyYears(record.length),
      expires: record.expires,
      serialNumber: record.serialNumber ?? '',
      notes: record.notes ?? '',
      documents: record.documents ?? [],
    })
    setDrawerOpen(true)
  })

  const saveRecord = (event: FormEvent) => {
    event.preventDefault()
    if (!draft.name.trim() || !draft.purchased || !draft.expires) return

    const saved: WarrantyRecord = {
      id: draft.id ?? createId('warranty'),
      name: draft.name.trim(),
      retailer: draft.retailer.trim(),
      place: draft.place.trim(),
      purchased: draft.purchased,
      expires: draft.expires,
      length: formatWarrantyLength(draft.warrantyYears),
      serialNumber: draft.serialNumber.trim(),
      notes: draft.notes.trim(),
      documents: draft.documents,
    }

    setRecords((current) => {
      const exists = current.some((record) => record.id === saved.id)
      return exists
        ? current.map((record) => record.id === saved.id ? saved : record)
        : [saved, ...current]
    })
    setDrawerOpen(false)
    setDraft(createBlankDraft())
    showToast(draft.id ? 'Warranty record updated.' : 'Warranty record saved for everyone.', 'success')
  }

  const removeRecord = (record: WarrantyRecord) => runProtected(() => {
    if (!window.confirm(`Delete the warranty record for ${record.name} and all its uploaded documents?`)) return
    const filesToDelete = (attachments.data ?? []).filter((attachment) => attachment.recordId === record.id)
    void Promise.all(filesToDelete.map((attachment) => deleteHouseholdAttachment(attachment.id, parentMode.token)))
      .then(() => queryClient.invalidateQueries({ queryKey: ['household-attachments', 'warranty'] }))
      .catch(() => showToast('The record was removed, but one or more old files need another delete attempt.', 'error'))
    setRecords((current) => current.filter((item) => item.id !== record.id))
    if (draft.id === record.id) setDrawerOpen(false)
    showToast(`${record.name} removed.`, 'info')
  })

  const attachDocument = async (record: WarrantyRecord, file: File | undefined) => {
    if (!file) return
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode before changing warranty documents.', 'info')
      return
    }
    setUploadingRecordId(record.id)
    try {
      await uploadHouseholdAttachment('warranty', record.id, file, parentMode.token)
      await queryClient.invalidateQueries({ queryKey: ['household-attachments', 'warranty'] })
      showToast(`${file.name} uploaded and available on every House Hub device.`, 'success')
    } catch {
      showToast('The document could not be uploaded. Use a PDF or photo up to 15 MB.', 'error')
    } finally {
      setUploadingRecordId(null)
    }
  }

  const removeAttachment = async (id: string, fileName: string) => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode before deleting warranty documents.', 'info')
      return
    }
    if (!window.confirm(`Delete ${fileName} from this warranty record?`)) return
    setDeletingAttachmentId(id)
    try {
      await deleteHouseholdAttachment(id, parentMode.token)
      await queryClient.invalidateQueries({ queryKey: ['household-attachments', 'warranty'] })
      showToast('Warranty document deleted.', 'info')
    } catch {
      showToast('The document could not be deleted.', 'error')
    } finally {
      setDeletingAttachmentId(null)
    }
  }

  const updatePurchased = (purchased: string) => {
    setDraft((current) => ({
      ...current,
      purchased,
      expires: calculateWarrantyExpiry(purchased, current.warrantyYears),
    }))
  }

  const updateWarrantyYears = (value: string) => {
    const warrantyYears = Math.max(1, Math.min(50, Number(value) || 1))
    setDraft((current) => ({
      ...current,
      warrantyYears,
      expires: calculateWarrantyExpiry(current.purchased, warrantyYears),
    }))
  }

  return (
    <div className="page showcase-page warranty-page">
      <header className="showcase-heading">
        <div>
          <p className="eyebrow">Household records</p>
          <h1>Warranty Tracker<span className="heading-dot">.</span></h1>
          <p>Coverage dates, retailers, serial numbers and supporting paperwork kept beside the item they belong to.</p>
        </div>
        <div className="showcase-heading__actions">
          {warrantyStateStore.saving && <span className="warranty-save-state"><LoaderCircle size={15} /> Saving for everyone…</span>}
          <Button icon={<Plus size={18} />} onClick={beginAdd}>Add item</Button>
        </div>
      </header>

      {warrantyStateStore.error && (
        <div className="preview-callout preview-callout--danger">
          <CircleAlert size={18} />
          <span>House Hub could not save warranty changes. Your last confirmed records remain safe; try again when the server is available.</span>
        </div>
      )}
      {attachments.isError && (
        <div className="preview-callout preview-callout--danger">
          <FileText size={18} />
          <span>Warranty documents could not be loaded. The warranty records themselves are still available.</span>
        </div>
      )}

      <div className="showcase-toolbar">
        <label className="showcase-search">
          <Search size={18} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search items, shops or serial numbers" />
        </label>
        <div className="segmented-control">
          {([
            ['all', `All ${records.length}`],
            ['covered', `Covered ${covered}`],
            ['attention', 'Needs attention'],
          ] as const).map(([value, label]) => (
            <button className={filter === value ? 'is-active' : ''} key={value} onClick={() => setFilter(value)}>{label}</button>
          ))}
        </div>
      </div>

      <div className="warranty-grid">
        {!warrantyStateStore.loading && visible.length === 0 && (
          <button className="showcase-empty-state" type="button" onClick={records.length === 0 ? beginAdd : () => { setFilter('all'); setQuery('') }}>
            <ShieldCheck size={30} />
            <strong>{records.length === 0 ? 'Keep the first warranty somewhere useful' : 'No warranties match this view'}</strong>
            <span>{records.length === 0 ? 'Add an appliance or device, its cover dates and supporting paperwork.' : 'Tap to clear the search and filters.'}</span>
          </button>
        )}
        {visible.map((record) => {
          const coverage = getWarrantyCoverageState(record.expires)
          const recordAttachments = (attachments.data ?? []).filter((attachment) => attachment.recordId === record.id)
          return (
            <article className={`warranty-card warranty-card--${coverage.tone}`} key={record.id}>
              <header className="warranty-card__header">
                <div>
                  <h3>{record.name}</h3>
                  <p>
                    {record.retailer
                      ? <><Store size={12} /> Bought from {record.retailer}</>
                      : record.place || 'Retailer not recorded'}
                  </p>
                </div>
                <div className="warranty-card__top-actions">
                  <span className={`status-label status-label--${coverage.tone}`}>{coverage.label}</span>
                  <button type="button" onClick={() => beginEdit(record)} aria-label={`Edit ${record.name}`}><Pencil size={16} /></button>
                </div>
              </header>
              <div className="warranty-facts">
                <div><small>Purchased</small><strong>{formatWarrantyDate(record.purchased)}</strong></div>
                <div><small>Length</small><strong>{record.length}</strong></div>
                <div><small>Expires</small><strong>{formatWarrantyDate(record.expires)}</strong><em>{coverage.detail}</em></div>
              </div>
              {(record.place || record.serialNumber || record.notes) && (
                <div className="warranty-details">
                  {record.place && <span><strong>Location</strong>{record.place}</span>}
                  {record.serialNumber && <span><strong>Serial / model</strong>{record.serialNumber}</span>}
                  {record.notes && <p>{record.notes}</p>}
                </div>
              )}
              <div className="document-chips">
                {recordAttachments.map((attachment) => (
                  <span className="document-chip document-chip--uploaded" key={attachment.id}>
                    <a href={attachment.contentUrl} target="_blank" rel="noreferrer" title={`Open ${attachment.fileName}`}>
                      <FileText size={14} />
                      <span><strong>{attachment.fileName}</strong><small>{formatAttachmentSize(attachment.sizeBytes)}</small></span>
                    </a>
                    <button
                      type="button"
                      disabled={deletingAttachmentId === attachment.id}
                      onClick={() => void removeAttachment(attachment.id, attachment.fileName)}
                      aria-label={`Delete ${attachment.fileName}`}
                    >
                      {deletingAttachmentId === attachment.id ? <LoaderCircle className="button__spinner" size={13} /> : <Trash2 size={13} />}
                    </button>
                  </span>
                ))}
                {(record.documents ?? []).map((document, index) => (
                  <span className="document-chip document-chip--reference" title="Filename retained from before file uploads were enabled" key={`${document}-${index}`}>
                    <FileText size={13} />{document}
                  </span>
                ))}
                <label
                  className="document-chip document-chip--attach"
                  onClick={(event) => {
                    if (parentMode.active) return
                    event.preventDefault()
                    parentMode.openUnlock()
                    showToast('Unlock Parent Mode before attaching a document.', 'info')
                  }}
                >
                  {uploadingRecordId === record.id ? <LoaderCircle className="button__spinner" size={14} /> : <Upload size={14} />}
                  {uploadingRecordId === record.id ? 'Uploading…' : 'Attach receipt or warranty'}
                  <input
                    className="sr-only"
                    type="file"
                    disabled={!parentMode.active || uploadingRecordId !== null}
                    accept="image/*,application/pdf"
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      void attachDocument(record, file)
                    }}
                  />
                </label>
              </div>
            </article>
          )
        })}
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={draft.id ? `Edit ${draft.name}` : 'Add a covered item'}
        eyebrow="Warranty record"
        className="warranty-editor-drawer"
      >
        <form className="warranty-editor" onSubmit={saveRecord}>
          <label className="field"><span>Item name</span><input autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Bosch washing machine" /></label>
          <label className="field"><span>Bought from</span><input value={draft.retailer} onChange={(event) => setDraft({ ...draft, retailer: event.target.value })} placeholder="e.g. Oxford House" /></label>
          <div className="form-grid form-grid--2">
            <label className="field"><span>Purchased</span><input type="date" value={draft.purchased} onChange={(event) => updatePurchased(event.target.value)} /></label>
            <label className="field"><span>Warranty length</span><div className="warranty-years-input"><input type="number" min="1" max="50" inputMode="numeric" value={draft.warrantyYears} onChange={(event) => updateWarrantyYears(event.target.value)} /><span>years</span></div></label>
          </div>
          <label className="field warranty-expiry-field">
            <span><CalendarDays size={14} /> Warranty expires</span>
            <input type="date" value={draft.expires} onChange={(event) => setDraft({ ...draft, expires: event.target.value })} />
            <small>Calculated automatically, but you can correct it to match the paperwork.</small>
          </label>
          <div className="form-grid form-grid--2">
            <label className="field"><span>Room or location <small>(optional)</small></span><input value={draft.place} onChange={(event) => setDraft({ ...draft, place: event.target.value })} placeholder="e.g. Utility room" /></label>
            <label className="field"><span>Serial or model <small>(optional)</small></span><input value={draft.serialNumber} onChange={(event) => setDraft({ ...draft, serialNumber: event.target.value })} /></label>
          </div>
          <label className="field"><span>Notes <small>(optional)</small></span><textarea rows={3} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} placeholder="Extended cover reference, contact details or anything useful…" /></label>
          <p className="form-hint"><LockKeyhole size={13} /> Parent Mode protects household records.</p>
          <div className="warranty-editor__footer">
            {draft.id && <Button type="button" variant="ghost" icon={<Trash2 size={17} />} onClick={() => { const record = records.find((item) => item.id === draft.id); if (record) removeRecord(record) }}>Delete</Button>}
            <Button type="submit" icon={<Plus size={18} />} disabled={!draft.name.trim() || !draft.purchased || !draft.expires}>{draft.id ? 'Save changes' : 'Save item'}</Button>
          </div>
        </form>
      </Drawer>
    </div>
  )
}

function createBlankDraft(): WarrantyDraft {
  const purchased = new Date().toISOString().slice(0, 10)
  const warrantyYears = 2
  return {
    id: null,
    name: '',
    retailer: '',
    place: '',
    purchased,
    warrantyYears,
    expires: calculateWarrantyExpiry(purchased, warrantyYears),
    serialNumber: '',
    notes: '',
    documents: [],
  }
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}
