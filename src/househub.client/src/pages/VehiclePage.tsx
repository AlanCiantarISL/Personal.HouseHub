import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  BatteryCharging,
  BellRing,
  CalendarClock,
  CarFront,
  Check,
  CircleAlert,
  FileText,
  Gauge,
  LoaderCircle,
  LockKeyhole,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react'
import { apiRequest } from '../api/client'
import type { DashboardSnapshot } from '../api/types'
import { Button } from '../components/ui/Button'
import { Drawer } from '../components/overlays/Drawer'
import { useToast } from '../components/feedback/ToastProvider'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import {
  deleteHouseholdAttachment,
  formatAttachmentSize,
  listHouseholdAttachments,
  uploadHouseholdAttachment,
  type HouseholdAttachment,
} from '../lib/household-attachments'
import { formatLargestDuration } from '../lib/medicine'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import {
  completeVehicleReminder,
  addVehicle,
  emptyVehicleState,
  isVehicleState,
  normaliseVehicleState,
  removeServiceRecord,
  removeVehicleReminder,
  upsertServiceRecord,
  upsertVehicleReminder,
  selectVehicle,
  updateActiveVehicleProfile,
  vehicleAttachmentId,
  type ServiceRecord,
  type VehicleProfile,
  type VehicleReminder,
  type VehicleState,
} from '../lib/vehicles'
import './ShowcasePages.css'
import './VehiclePage.css'

type VehicleEditor =
  | { kind: 'profile'; new?: boolean }
  | { kind: 'service'; record?: ServiceRecord }
  | { kind: 'reminder'; reminder?: VehicleReminder }

export function VehiclePage() {
  const dashboard = useQuery({
    queryKey: ['dashboard', 'today'],
    queryFn: () => apiRequest<DashboardSnapshot>('/api/dashboard/today'),
  })
  const queryClient = useQueryClient()
  const parentMode = useParentMode()
  const { showToast } = useToast()
  const vehicleStore = useSharedHouseholdState<VehicleState>('vehicle-history', emptyVehicleState)
  const attachments = useQuery({
    queryKey: ['household-attachments', 'vehicle'],
    queryFn: () => listHouseholdAttachments('vehicle'),
  })
  const state = useMemo(() => normaliseVehicleState(vehicleStore.value), [vehicleStore.value])
  const setState = vehicleStore.setValue
  const [editor, setEditor] = useState<VehicleEditor | null>(null)
  const [uploadingRecordId, setUploadingRecordId] = useState<string | null>(null)
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<string | null>(null)
  const vehicle = dashboard.data?.vehicle
  const activeVehicleId = state.activeProfileId ?? 'vehicle-1'
  const isAudiQ4 = /audi q4/i.test(state.profile.name)
  const profileAttachmentId = vehicleAttachmentId(activeVehicleId)
  const connected = isAudiQ4 && vehicle?.state === 'Connected' && vehicle.batteryPercentage !== null
  const battery = connected ? vehicle.batteryPercentage ?? 0 : 0

  useEffect(() => {
    if (!vehicleStore.loading && !isVehicleState(vehicleStore.value)) setState(state)
  }, [setState, state, vehicleStore.loading, vehicleStore.value])

  const protect = (next: VehicleEditor) => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode to change vehicle records.', 'info')
      return
    }
    setEditor(next)
  }

  const completeReminder = (reminder: VehicleReminder) => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode to complete vehicle reminders.', 'info')
      return
    }
    if (!reminder.intervalMonths && !window.confirm(`Mark “${reminder.title}” complete and remove this one-off reminder?`)) return
    setState((current) => completeVehicleReminder(normaliseVehicleState(current), reminder))
    showToast(
      reminder.intervalMonths ? `${reminder.title} advanced to its next date.` : `${reminder.title} completed.`,
      'success',
    )
  }

  const deleteReminder = (reminder: VehicleReminder) => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode to delete vehicle reminders.', 'info')
      return
    }
    if (!window.confirm(`Delete the reminder “${reminder.title}”?`)) return
    setState((current) => removeVehicleReminder(normaliseVehicleState(current), reminder.id))
    if (editor?.kind === 'reminder' && editor.reminder?.id === reminder.id) setEditor(null)
    showToast('Vehicle reminder deleted.', 'info')
  }

  const deleteService = (record: ServiceRecord) => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode to delete vehicle history.', 'info')
      return
    }
    if (!window.confirm(`Delete “${record.what}” and its uploaded receipts?`)) return
    const filesToDelete = (attachments.data ?? []).filter((attachment) => attachment.recordId === record.id)
    void Promise.all(filesToDelete.map((attachment) => deleteHouseholdAttachment(attachment.id, parentMode.token)))
      .then(() => queryClient.invalidateQueries({ queryKey: ['household-attachments', 'vehicle'] }))
      .catch(() => showToast('The service was removed, but one or more old files need another delete attempt.', 'error'))
    setState((current) => removeServiceRecord(normaliseVehicleState(current), record.id))
    if (editor?.kind === 'service' && editor.record?.id === record.id) setEditor(null)
    showToast('Vehicle service record deleted.', 'info')
  }

  const attachDocument = async (recordId: string, file: File | undefined) => {
    if (!file) return
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode before attaching vehicle documents.', 'info')
      return
    }
    setUploadingRecordId(recordId)
    try {
      await uploadHouseholdAttachment('vehicle', recordId, file, parentMode.token)
      await queryClient.invalidateQueries({ queryKey: ['household-attachments', 'vehicle'] })
      showToast(`${file.name} is now available on every House Hub device.`, 'success')
    } catch {
      showToast('The file could not be uploaded. Use a PDF or photo up to 15 MB.', 'error')
    } finally {
      setUploadingRecordId(null)
    }
  }

  const removeAttachment = async (attachment: HouseholdAttachment) => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode before deleting vehicle documents.', 'info')
      return
    }
    if (!window.confirm(`Delete ${attachment.fileName} from this vehicle record?`)) return
    setDeletingAttachmentId(attachment.id)
    try {
      await deleteHouseholdAttachment(attachment.id, parentMode.token)
      await queryClient.invalidateQueries({ queryKey: ['household-attachments', 'vehicle'] })
      showToast('Vehicle document deleted.', 'info')
    } catch {
      showToast('The document could not be deleted.', 'error')
    } finally {
      setDeletingAttachmentId(null)
    }
  }

  const profileAttachments = (attachments.data ?? []).filter((attachment) => attachment.recordId === profileAttachmentId || (activeVehicleId === 'vehicle-1' && attachment.recordId === 'vehicle-profile'))
  const visibleReminders = [...state.reminders]
    .sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31'))

  return (
    <div className="page showcase-page vehicle-page">
      <header className="showcase-heading">
        <div>
          <p className="eyebrow">Vehicle records</p>
          <h1>Vehicle<span className="heading-dot">.</span></h1>
          <p>Live charge when Audi data is available, with household-owned details, renewals and service history beside it.</p>
        </div>
        <div className="showcase-heading__actions">
          {vehicleStore.saving && <span className="vehicle-save-state"><LoaderCircle size={15} /> Saving for everyone…</span>}
          <Button variant="secondary" icon={<Pencil size={17} />} onClick={() => protect({ kind: 'profile' })}>Vehicle details</Button>
          <Button icon={<Wrench size={18} />} onClick={() => protect({ kind: 'service' })}>Log service</Button>
        </div>
      </header>

      {vehicleStore.error && (
        <div className="preview-callout preview-callout--danger">
          <CircleAlert size={18} />
          <span>House Hub could not save vehicle changes. The last confirmed history remains safe.</span>
        </div>
      )}
      {attachments.isError && (
        <div className="preview-callout preview-callout--danger">
          <FileText size={18} />
          <span>Vehicle documents could not be loaded. The vehicle history itself is still available.</span>
        </div>
      )}

      <div className="vehicle-tabs">
        {(state.profiles ?? []).map((entry) => <button key={entry.id} className={entry.id === state.activeProfileId ? 'is-active' : ''} onClick={() => setState((current) => selectVehicle(normaliseVehicleState(current), entry.id))}><CarFront size={15} />{entry.profile.name}</button>)}
        <button onClick={() => protect({ kind: 'profile', new: true })}><Plus size={15} /> Add vehicle</button>
      </div>
      <div className="vehicle-layout">
        <aside className="vehicle-overview">
          <section className="vehicle-identity">
            <h2>{state.profile.name}</h2>
            {state.profile.registration
              ? <span className="vehicle-registration">{state.profile.registration}</span>
              : <button className="vehicle-registration vehicle-registration--empty" onClick={() => protect({ kind: 'profile' })}>Add registration</button>}
            <p><Gauge size={14} /> {state.profile.odometerKm === null ? 'Odometer not recorded' : `${state.profile.odometerKm.toLocaleString()} km`}</p>
            {state.profile.notes && <small className="vehicle-profile-notes">{state.profile.notes}</small>}
          </section>

          {isAudiQ4 && <section className="vehicle-battery-preview">
            <div><span><BatteryCharging size={15} /> Battery</span><strong>{connected ? `${battery}%` : '—'}</strong></div>
            <div className="vehicle-battery-preview__track"><i style={{ width: `${battery}%` }} /></div>
            <p>{connected
              ? `${vehicle?.rangeKm ? `${Math.round(vehicle.rangeKm)} km estimated range` : 'Range unavailable'} · ${vehicle?.chargingState ?? 'Charge state unavailable'}`
              : 'Audi integration currently unavailable — live charge will return here automatically.'}</p>
          </section>}

          <section className="vehicle-documents">
            <div className="vehicle-section-heading">
              <div><FileText size={15} /><h3>Vehicle documents</h3></div>
              <DocumentUpload
                recordId={profileAttachmentId}
                busy={uploadingRecordId === profileAttachmentId}
                disabled={uploadingRecordId !== null}
                parentModeActive={parentMode.active}
                onLocked={() => {
                  parentMode.openUnlock()
                  showToast('Unlock Parent Mode before attaching a vehicle document.', 'info')
                }}
                onFile={(file) => void attachDocument(profileAttachmentId, file)}
              />
            </div>
            <DocumentList
              attachments={profileAttachments}
              deletingId={deletingAttachmentId}
              emptyText="Registration, insurance and ownership files can live here."
              onDelete={(attachment) => void removeAttachment(attachment)}
            />
          </section>

          <section className="due-list">
            <header className="due-list__header"><h3>Coming due</h3><button onClick={() => protect({ kind: 'reminder' })}><Plus size={14} /> Add</button></header>
            {visibleReminders.length === 0
              ? <button className="vehicle-inline-empty" onClick={() => protect({ kind: 'reminder' })}><BellRing size={20} /><span><strong>No reminders yet</strong><small>Add insurance, licence, service or tyre dates.</small></span></button>
              : visibleReminders.map((reminder) => (
                <div className="due-item vehicle-reminder" key={reminder.id}>
                  <div className="vehicle-reminder__content">
                    <strong>{reminder.title}</strong>
                    <small>{reminder.dueDate ? `${formatDate(reminder.dueDate)} · ${formatDue(reminder.dueDate)}` : 'Schedule not set'}</small>
                    {reminder.notes && <em>{reminder.notes}</em>}
                  </div>
                  <div className="vehicle-reminder__actions">
                    {reminder.dueDate && (
                      <button onClick={() => completeReminder(reminder)} title={reminder.intervalMonths ? 'Complete and advance' : 'Mark complete'} aria-label={`Complete ${reminder.title}`}>
                        {reminder.intervalMonths ? <RotateCcw size={14} /> : <Check size={14} />}
                      </button>
                    )}
                    <button onClick={() => protect({ kind: 'reminder', reminder })} title="Edit reminder" aria-label={`Edit ${reminder.title}`}><Pencil size={14} /></button>
                    <button onClick={() => deleteReminder(reminder)} title="Delete reminder" aria-label={`Delete ${reminder.title}`}><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
          </section>
        </aside>

        <section className="service-history">
          <div className="section-title-row">
            <div><p className="eyebrow">House Hub records</p><h2>Service history</h2></div>
            <small>{state.history.length} entries</small>
          </div>
          {!vehicleStore.loading && state.history.length === 0 && (
            <button className="showcase-empty-state" type="button" onClick={() => protect({ kind: 'service' })}>
              <Wrench size={30} /><strong>No service history yet</strong><span>Add work, inspections and tyre changes so the car’s story stays together.</span>
            </button>
          )}
          {[...state.history].sort((a, b) => b.date.localeCompare(a.date)).map((record) => {
            const recordAttachments = (attachments.data ?? []).filter((attachment) => attachment.recordId === record.id)
            return (
              <article className="service-entry" key={record.id}>
                <div className="service-entry__top">
                  <strong>{record.what}</strong>
                  <div className="service-entry__summary">
                    <strong>{money(record.cost)}</strong>
                    <button onClick={() => protect({ kind: 'service', record })} aria-label={`Edit ${record.what}`} title="Edit record"><Pencil size={14} /></button>
                    <button onClick={() => deleteService(record)} aria-label={`Delete ${record.what}`} title="Delete record"><Trash2 size={14} /></button>
                  </div>
                </div>
                <p>{formatDate(record.date)} · {record.place}{record.kilometres > 0 ? ` · ${record.kilometres.toLocaleString()} km` : ''}</p>
                {record.notes && <small>{record.notes}</small>}
                <div className="service-entry__documents">
                  <DocumentList
                    attachments={recordAttachments}
                    deletingId={deletingAttachmentId}
                    onDelete={(attachment) => void removeAttachment(attachment)}
                  />
                  <DocumentUpload
                    recordId={record.id}
                    busy={uploadingRecordId === record.id}
                    disabled={uploadingRecordId !== null}
                    parentModeActive={parentMode.active}
                    label="Attach receipt"
                    onLocked={() => {
                      parentMode.openUnlock()
                      showToast('Unlock Parent Mode before attaching a service receipt.', 'info')
                    }}
                    onFile={(file) => void attachDocument(record.id, file)}
                  />
                </div>
              </article>
            )
          })}
        </section>
      </div>

      {editor?.kind === 'profile' && (
        <VehicleProfileDrawer
          profile={state.profile}
          isNew={editor.new}
          onClose={() => setEditor(null)}
          onSave={(profile) => {
            setState((current) => editor.new
              ? addVehicle(normaliseVehicleState(current), profile)
              : updateActiveVehicleProfile(normaliseVehicleState(current), profile))
            setEditor(null)
            showToast(editor.new ? 'Vehicle added.' : 'Vehicle details saved.', 'success')
          }}
        />
      )}
      {editor?.kind === 'service' && (
        <ServiceDrawer
          profile={state.profile}
          record={editor.record}
          onClose={() => setEditor(null)}
          onDelete={editor.record ? () => deleteService(editor.record as ServiceRecord) : undefined}
          onSave={(record) => {
            setState((current) => upsertServiceRecord(normaliseVehicleState(current), record))
            setEditor(null)
            showToast(editor.record ? 'Vehicle service record updated.' : 'Vehicle service record added.', 'success')
          }}
        />
      )}
      {editor?.kind === 'reminder' && (
        <ReminderDrawer
          reminder={editor.reminder}
          onClose={() => setEditor(null)}
          onDelete={editor.reminder ? () => deleteReminder(editor.reminder as VehicleReminder) : undefined}
          onSave={(reminder) => {
            setState((current) => upsertVehicleReminder(normaliseVehicleState(current), reminder))
            setEditor(null)
            showToast(editor.reminder ? 'Vehicle reminder updated.' : 'Vehicle reminder added.', 'success')
          }}
        />
      )}
    </div>
  )
}

interface DocumentListProps {
  attachments: HouseholdAttachment[]
  deletingId: string | null
  emptyText?: string
  onDelete: (attachment: HouseholdAttachment) => void
}

function DocumentList({ attachments, deletingId, emptyText, onDelete }: DocumentListProps) {
  if (attachments.length === 0) return emptyText ? <p className="vehicle-documents__empty">{emptyText}</p> : null
  return (
    <div className="vehicle-document-list">
      {attachments.map((attachment) => (
        <span className="vehicle-document-chip" key={attachment.id}>
          <a href={attachment.contentUrl} target="_blank" rel="noreferrer" title={`Open ${attachment.fileName}`}>
            <FileText size={14} />
            <span><strong>{attachment.fileName}</strong><small>{formatAttachmentSize(attachment.sizeBytes)}</small></span>
          </a>
          <button
            type="button"
            disabled={deletingId === attachment.id}
            onClick={() => onDelete(attachment)}
            aria-label={`Delete ${attachment.fileName}`}
          >
            {deletingId === attachment.id ? <LoaderCircle className="button__spinner" size={13} /> : <Trash2 size={13} />}
          </button>
        </span>
      ))}
    </div>
  )
}

interface DocumentUploadProps {
  recordId: string
  busy: boolean
  disabled: boolean
  parentModeActive: boolean
  label?: string
  onLocked: () => void
  onFile: (file: File | undefined) => void
}

function DocumentUpload({ recordId, busy, disabled, parentModeActive, label = 'Add document', onLocked, onFile }: DocumentUploadProps) {
  return (
    <label
      className="vehicle-document-upload"
      data-record-id={recordId}
      onClick={(event) => {
        if (parentModeActive) return
        event.preventDefault()
        onLocked()
      }}
    >
      {busy ? <LoaderCircle className="button__spinner" size={14} /> : <Upload size={14} />}
      {busy ? 'Uploading…' : label}
      <input
        className="sr-only"
        type="file"
        disabled={!parentModeActive || disabled}
        accept="image/*,application/pdf"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          onFile(file)
        }}
      />
    </label>
  )
}

function VehicleProfileDrawer({ profile, isNew = false, onClose, onSave }: { profile: VehicleProfile; isNew?: boolean; onClose: () => void; onSave: (profile: VehicleProfile) => void }) {
  const [draft, setDraft] = useState({ ...profile, odometerKm: profile.odometerKm === null ? '' : String(profile.odometerKm) })
  return (
    <Drawer open onClose={onClose} title={isNew ? 'Add vehicle' : 'Vehicle details'} eyebrow="Household car">
      <form className="stack vehicle-editor" onSubmit={(event) => {
        event.preventDefault()
        if (draft.name.trim()) {
          onSave({
            name: draft.name.trim(),
            registration: draft.registration.trim().toUpperCase(),
            odometerKm: draft.odometerKm ? Number(draft.odometerKm) : null,
            notes: draft.notes.trim(),
          })
        }
      }}>
        <label className="field"><span>Vehicle name</span><input autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
        <label className="field"><span>Registration</span><input value={draft.registration} onChange={(event) => setDraft({ ...draft, registration: event.target.value })} placeholder="Optional" /></label>
        <label className="field"><span>Current odometer (km)</span><input inputMode="numeric" value={draft.odometerKm} onChange={(event) => setDraft({ ...draft, odometerKm: event.target.value.replace(/\D/g, '') })} /></label>
        <label className="field"><span>Notes</span><textarea rows={4} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
        <div className="vehicle-editor__footer"><Button type="submit" disabled={!draft.name.trim()} icon={<CarFront size={17} />}>Save vehicle</Button></div>
      </form>
    </Drawer>
  )
}

interface ServiceDrawerProps {
  profile: VehicleProfile
  record?: ServiceRecord
  onClose: () => void
  onSave: (record: ServiceRecord) => void
  onDelete?: () => void
}

function ServiceDrawer({ profile, record, onClose, onSave, onDelete }: ServiceDrawerProps) {
  const [draft, setDraft] = useState({
    what: record?.what ?? '',
    date: record?.date ?? todayKey(),
    place: record?.place === 'Not recorded' ? '' : record?.place ?? '',
    kilometres: record ? String(record.kilometres || '') : profile.odometerKm ? String(profile.odometerKm) : '',
    cost: record ? String(record.cost || '') : '',
    notes: record?.notes ?? '',
  })
  return (
    <Drawer open onClose={onClose} title={record ? `Edit ${record.what}` : 'Log vehicle work'} eyebrow={profile.name}>
      <form className="stack vehicle-editor" onSubmit={(event) => {
        event.preventDefault()
        if (!draft.what.trim()) return
        onSave({
          id: record?.id ?? crypto.randomUUID(),
          what: draft.what.trim(),
          date: draft.date,
          place: draft.place.trim() || 'Not recorded',
          kilometres: Number(draft.kilometres) || 0,
          cost: Number(draft.cost) || 0,
          notes: draft.notes.trim(),
        })
      }}>
        <label className="field"><span>What was done?</span><input autoFocus value={draft.what} onChange={(event) => setDraft({ ...draft, what: event.target.value })} placeholder="e.g. Scheduled service" /></label>
        <div className="form-grid form-grid--2"><label className="field"><span>Date</span><input type="date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></label><label className="field"><span>Odometer (km)</span><input inputMode="numeric" value={draft.kilometres} onChange={(event) => setDraft({ ...draft, kilometres: event.target.value.replace(/\D/g, '') })} /></label></div>
        <label className="field"><span>Garage or provider</span><input value={draft.place} onChange={(event) => setDraft({ ...draft, place: event.target.value })} /></label>
        <label className="field"><span>Cost (€)</span><input inputMode="decimal" value={draft.cost} onChange={(event) => setDraft({ ...draft, cost: event.target.value.replace(/[^0-9.]/g, '') })} /></label>
        <label className="field"><span>Notes</span><textarea rows={3} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} placeholder="Parts, next steps or anything worth remembering" /></label>
        <p className="form-hint"><LockKeyhole size={13} /> Parent Mode protects vehicle history. Receipts can be attached after saving.</p>
        <div className="vehicle-editor__footer">
          {onDelete && <Button type="button" variant="ghost" icon={<Trash2 size={17} />} onClick={onDelete}>Delete</Button>}
          <Button type="submit" icon={<Wrench size={18} />} disabled={!draft.what.trim()}>{record ? 'Save changes' : 'Save service record'}</Button>
        </div>
      </form>
    </Drawer>
  )
}

interface ReminderDrawerProps {
  reminder?: VehicleReminder
  onClose: () => void
  onSave: (reminder: VehicleReminder) => void
  onDelete?: () => void
}

function ReminderDrawer({ reminder, onClose, onSave, onDelete }: ReminderDrawerProps) {
  const [draft, setDraft] = useState({
    title: reminder?.title ?? '',
    dueDate: reminder?.dueDate ?? todayKey(),
    intervalMonths: reminder?.intervalMonths ? String(reminder.intervalMonths) : reminder ? '' : '12',
    notes: reminder?.notes ?? '',
  })
  return (
    <Drawer open onClose={onClose} title={reminder ? `Edit ${reminder.title}` : 'Add vehicle reminder'} eyebrow="Renewals & care">
      <form className="stack vehicle-editor" onSubmit={(event) => {
        event.preventDefault()
        if (!draft.title.trim() || !draft.dueDate) return
        onSave({
          id: reminder?.id ?? crypto.randomUUID(),
          title: draft.title.trim(),
          dueDate: draft.dueDate,
          intervalMonths: draft.intervalMonths ? Number(draft.intervalMonths) : null,
          notes: draft.notes.trim(),
        })
      }}>
        <label className="field"><span>Reminder</span><input autoFocus value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="e.g. Insurance renewal" /></label>
        <label className="field"><span>Due date</span><input type="date" value={draft.dueDate} onChange={(event) => setDraft({ ...draft, dueDate: event.target.value })} /></label>
        <label className="field"><span>Repeat</span><select value={draft.intervalMonths} onChange={(event) => setDraft({ ...draft, intervalMonths: event.target.value })}><option value="">Does not repeat</option><option value="3">Every 3 months</option><option value="6">Every 6 months</option><option value="12">Every year</option><option value="24">Every 2 years</option></select></label>
        <label className="field"><span>Notes</span><textarea rows={3} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
        <div className="vehicle-editor__footer">
          {onDelete && <Button type="button" variant="ghost" icon={<Trash2 size={17} />} onClick={onDelete}>Delete</Button>}
          <Button type="submit" icon={<CalendarClock size={17} />} disabled={!draft.title.trim() || !draft.dueDate}>{reminder ? 'Save changes' : 'Save reminder'}</Button>
        </div>
      </form>
    </Drawer>
  )
}

function todayKey() {
  return new Date().toISOString().slice(0, 10)
}

function formatDue(dateKey: string) {
  const days = Math.ceil((new Date(`${dateKey}T12:00:00`).getTime() - Date.now()) / 86_400_000)
  if (days < 0) return `${formatLargestDuration(Math.abs(days))} overdue`
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return formatLargestDuration(days)
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${date}T12:00:00`))
}

function money(cost: number) {
  return cost === 0 ? '—' : new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' }).format(cost)
}
