import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import {
  CalendarDays,
  Check,
  ChevronRight,
  CircleAlert,
  Clock3,
  FileHeart,
  HeartPulse,
  LoaderCircle,
  Paperclip,
  PawPrint,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  Syringe,
  Trash2,
} from 'lucide-react'
import { useToast } from '../components/feedback/ToastProvider'
import { Drawer } from '../components/overlays/Drawer'
import { Button } from '../components/ui/Button'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import {
  advanceReminder,
  emptyPetState,
  formatIntervalMonths,
  formatPetAge,
  formatRecordDate,
  getDueTiming,
  sortRecordsNewestFirst,
  sortRemindersByDue,
  toDateInputValue,
  type PetHouseholdState,
  type PetProfile,
  type PetRecord,
  type PetRecordKind,
  type PetReminder,
} from '../lib/pets'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import {
  deleteHouseholdAttachment,
  formatAttachmentSize,
  listHouseholdAttachments,
  uploadHouseholdAttachment,
  type HouseholdAttachment,
} from '../lib/household-attachments'
import './PetPage.css'

type PetEditorState =
  | { kind: 'pet'; pet: PetProfile | null }
  | { kind: 'record'; record: PetRecord | null; petId: string }
  | { kind: 'reminder'; reminder: PetReminder | null; petId: string }
  | null

export function PetPage() {
  const { value, setValue, loading, saving, error, refresh } = useSharedHouseholdState<PetHouseholdState>('pets', emptyPetState)
  const parentMode = useParentMode()
  const { showToast } = useToast()
  const queryClient = useQueryClient()
  const attachments = useQuery({
    queryKey: ['household-attachments', 'pet'],
    queryFn: () => listHouseholdAttachments('pet'),
  })
  const [selectedPetId, setSelectedPetId] = useState('')
  const [editor, setEditor] = useState<PetEditorState>(null)
  const [uploadingRecordId, setUploadingRecordId] = useState<string | null>(null)
  const [deletingAttachmentId, setDeletingAttachmentId] = useState<string | null>(null)

  const selectedPet = value.pets.find((pet) => pet.id === selectedPetId) ?? value.pets[0] ?? null
  const selectedReminders = useMemo(
    () => selectedPet ? sortRemindersByDue(value.reminders.filter((reminder) => reminder.petId === selectedPet.id)) : [],
    [selectedPet, value.reminders],
  )
  const selectedRecords = useMemo(
    () => selectedPet ? sortRecordsNewestFirst(value.records.filter((record) => record.petId === selectedPet.id)) : [],
    [selectedPet, value.records],
  )

  useEffect(() => {
    if (!selectedPetId && value.pets[0]) setSelectedPetId(value.pets[0].id)
    if (selectedPetId && !value.pets.some((pet) => pet.id === selectedPetId)) {
      setSelectedPetId(value.pets[0]?.id ?? '')
    }
  }, [selectedPetId, value.pets])

  const dueCounts = value.reminders.reduce((counts, reminder) => {
    const timing = getDueTiming(reminder.nextDueDate)
    if (timing.tone === 'overdue') counts.overdue += 1
    if (timing.days !== null && timing.days >= 0 && timing.days <= 30) counts.soon += 1
    return counts
  }, { overdue: 0, soon: 0 })

  const upcomingAppointments = value.records.filter((record) => {
    const days = getDueTiming(record.date).days
    return record.kind === 'appointment' && days !== null && days >= 0
  }).length

  const runProtected = (action: () => void) => {
    if (!parentMode.active) {
      showToast('Unlock Parent Mode to change pet records.', 'info')
      parentMode.openUnlock()
      return
    }
    action()
  }

  const savePet = (pet: PetProfile) => {
    setValue((current) => {
      const exists = current.pets.some((item) => item.id === pet.id)
      return {
        ...current,
        pets: exists ? current.pets.map((item) => item.id === pet.id ? pet : item) : [...current.pets, pet],
      }
    })
    setSelectedPetId(pet.id)
    setEditor(null)
    showToast(`${pet.name}'s profile saved.`, 'success')
  }

  const removePet = (pet: PetProfile) => {
    if (!window.confirm(`Remove ${pet.name} and all of their pet-care records?`)) return
    const recordIds = new Set(value.records.filter((record) => record.petId === pet.id).map((record) => record.id))
    const filesToDelete = (attachments.data ?? []).filter((attachment) => recordIds.has(attachment.recordId))
    void Promise.all(filesToDelete.map((attachment) => deleteHouseholdAttachment(attachment.id, parentMode.token)))
      .then(() => queryClient.invalidateQueries({ queryKey: ['household-attachments', 'pet'] }))
      .catch(() => showToast('The pet was removed, but one or more old file attachments need another delete attempt.', 'error'))
    setValue((current) => ({
      pets: current.pets.filter((item) => item.id !== pet.id),
      records: current.records.filter((record) => record.petId !== pet.id),
      reminders: current.reminders.filter((reminder) => reminder.petId !== pet.id),
    }))
    setEditor(null)
    showToast(`${pet.name} was removed.`, 'info')
  }

  const saveRecord = (record: PetRecord) => {
    setValue((current) => {
      const exists = current.records.some((item) => item.id === record.id)
      return {
        ...current,
        records: exists
          ? current.records.map((item) => item.id === record.id ? record : item)
          : [...current.records, record],
      }
    })
    setEditor(null)
    showToast(`${record.title} saved.`, 'success')
  }

  const removeRecord = (record: PetRecord) => {
    if (!window.confirm(`Delete ${record.title} and its attached files?`)) return
    const filesToDelete = (attachments.data ?? []).filter((attachment) => attachment.recordId === record.id)
    void Promise.all(filesToDelete.map((attachment) => deleteHouseholdAttachment(attachment.id, parentMode.token)))
      .then(() => queryClient.invalidateQueries({ queryKey: ['household-attachments', 'pet'] }))
      .catch(() => showToast('The record was removed, but one or more attached files need another delete attempt.', 'error'))
    setValue((current) => ({ ...current, records: current.records.filter((item) => item.id !== record.id) }))
    setEditor(null)
    showToast('Pet record removed.', 'info')
  }

  const saveReminder = (reminder: PetReminder) => {
    setValue((current) => {
      const exists = current.reminders.some((item) => item.id === reminder.id)
      return {
        ...current,
        reminders: exists
          ? current.reminders.map((item) => item.id === reminder.id ? reminder : item)
          : [...current.reminders, reminder],
      }
    })
    setEditor(null)
    showToast(`${reminder.title} reminder saved.`, 'success')
  }

  const removeReminder = (reminder: PetReminder) => {
    if (!window.confirm(`Delete the ${reminder.title} reminder?`)) return
    setValue((current) => ({ ...current, reminders: current.reminders.filter((item) => item.id !== reminder.id) }))
    setEditor(null)
    showToast('Recurring reminder removed.', 'info')
  }

  const completeReminder = (reminder: PetReminder) => runProtected(() => {
    if (!reminder.intervalMonths || !reminder.nextDueDate) {
      setEditor({ kind: 'reminder', reminder, petId: reminder.petId })
      showToast('Set the real due date and repeat interval before completing this reminder.', 'info')
      return
    }
    const completed = advanceReminder(reminder)
    setValue((current) => ({
      ...current,
      reminders: current.reminders.map((item) => item.id === reminder.id ? completed : item),
      records: [
        ...current.records,
        {
          id: createId('pet-record'),
          petId: reminder.petId,
          kind: 'treatment',
          title: reminder.title,
          date: completed.lastCompletedDate ?? toDateInputValue(new Date()),
          provider: '',
          notes: reminder.notes,
        },
      ],
    }))
    showToast(`${reminder.title} completed. Next date advanced automatically.`, 'success')
  })

  const attachRecordFile = async (record: PetRecord, file: File | undefined) => {
    if (!file) return
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode before attaching a health document.', 'info')
      return
    }
    setUploadingRecordId(record.id)
    try {
      await uploadHouseholdAttachment('pet', record.id, file, parentMode.token)
      await queryClient.invalidateQueries({ queryKey: ['household-attachments', 'pet'] })
      showToast(`${file.name} added to ${record.title}.`, 'success')
    } catch {
      showToast('The file could not be uploaded. Use a PDF or photo up to 15 MB.', 'error')
    } finally {
      setUploadingRecordId(null)
    }
  }

  const removeRecordAttachment = async (attachment: HouseholdAttachment) => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode before deleting health documents.', 'info')
      return
    }
    if (!window.confirm(`Delete ${attachment.fileName} from this pet record?`)) return
    setDeletingAttachmentId(attachment.id)
    try {
      await deleteHouseholdAttachment(attachment.id, parentMode.token)
      await queryClient.invalidateQueries({ queryKey: ['household-attachments', 'pet'] })
      showToast('Pet health document deleted.', 'info')
    } catch {
      showToast('The document could not be deleted.', 'error')
    } finally {
      setDeletingAttachmentId(null)
    }
  }

  if (loading) return <PetLoading />

  if (error) {
    return (
      <div className="page pet-page">
        <header className="pet-page__header">
          <div><p className="eyebrow">Pet care</p><h1>Pet<span className="heading-dot">.</span></h1></div>
        </header>
        <section className="pet-state pet-state--error">
          <CircleAlert size={34} />
          <h2>Pet records could not be loaded</h2>
          <p>{error.message}</p>
          <Button icon={<RefreshCw size={18} />} onClick={refresh}>Try again</Button>
        </section>
      </div>
    )
  }

  return (
    <div className="page pet-page">
      <header className="pet-page__header">
        <div>
          <p className="eyebrow">Pet care</p>
          <h1>Pet<span className="heading-dot">.</span></h1>
          <p>Keep appointments, health notes and recurring treatments together for every family pet.</p>
        </div>
        <div className="pet-page__header-actions">
          {saving && <span className="pet-save-state"><LoaderCircle size={15} /> Saving for everyone…</span>}
          <Button variant="secondary" icon={<Plus size={19} />} onClick={() => runProtected(() => setEditor({ kind: 'pet', pet: null }))}>Add pet</Button>
        </div>
      </header>

      {attachments.isError && (
        <div className="pet-attachment-error"><CircleAlert size={18} />Pet health documents could not be loaded. Profiles and written records are still available.</div>
      )}

      {value.pets.length === 0 ? (
        <PetEmpty onAdd={() => runProtected(() => setEditor({ kind: 'pet', pet: null }))} />
      ) : (
        <>
          <section className="pet-summary" aria-label="Pet care summary">
            <SummaryItem icon={<PawPrint size={21} />} value={value.pets.length} label={value.pets.length === 1 ? 'Family pet' : 'Family pets'} tone="red" />
            <SummaryItem icon={<CalendarDays size={21} />} value={upcomingAppointments} label="Appointments ahead" tone="blue" />
            <SummaryItem icon={<Clock3 size={21} />} value={dueCounts.soon} label="Due within 30 days" tone="yellow" />
            <SummaryItem icon={<CircleAlert size={21} />} value={dueCounts.overdue} label="Overdue treatments" tone="danger" />
          </section>

          <div className="pet-workspace">
            <aside className="pet-roster">
              <header><p className="eyebrow">The family</p><h2>Our pets</h2></header>
              <div className="pet-roster__list">
                {value.pets.map((pet) => {
                  const due = value.reminders.filter((reminder) => {
                    const days = getDueTiming(reminder.nextDueDate).days
                    return reminder.petId === pet.id && days !== null && days <= 30
                  }).length
                  return (
                    <button key={pet.id} className={`pet-roster-card ${selectedPet?.id === pet.id ? 'is-active' : ''}`} onClick={() => setSelectedPetId(pet.id)}>
                      <span className="pet-avatar" aria-hidden="true">{petEmoji(pet.species)}</span>
                      <span className="pet-roster-card__text">
                        <strong>{pet.name}</strong>
                        <small>{[pet.breed, pet.species].filter(Boolean).join(' · ')}</small>
                      </span>
                      {due > 0 && <span className="pet-roster-card__due">{due}</span>}
                      <ChevronRight size={17} />
                    </button>
                  )
                })}
              </div>
              <button className="pet-roster__add" onClick={() => runProtected(() => setEditor({ kind: 'pet', pet: null }))}><Plus size={17} /> Add another pet</button>
            </aside>

            {selectedPet && (
              <section className="pet-detail" aria-label="Pet details">
                <section className="pet-profile-banner">
                  <span className="pet-profile-banner__avatar" aria-hidden="true">{petEmoji(selectedPet.species)}</span>
                  <div>
                    <p className="eyebrow">{selectedPet.species || 'Family pet'}</p>
                    <h2>{selectedPet.name}</h2>
                    <p>{[selectedPet.breed, formatPetAge(selectedPet.birthDate)].filter(Boolean).join(' · ')}</p>
                  </div>
                  <button className="pet-profile-banner__edit" onClick={() => runProtected(() => setEditor({ kind: 'pet', pet: selectedPet }))}><Pencil size={17} /> Edit profile</button>
                </section>

                <div className="pet-detail__columns">
                  <section className="pet-care-panel">
                    <PanelHeading
                      eyebrow="Care plan"
                      title="Treatments & reminders"
                      icon={<HeartPulse size={21} />}
                      action="Add reminder"
                      onAction={() => runProtected(() => setEditor({ kind: 'reminder', reminder: null, petId: selectedPet.id }))}
                    />
                    {selectedReminders.length === 0 ? (
                      <InlineEmpty icon={<ShieldCheck size={28} />} title="No recurring care added" detail="Add vaccinations, tablets or injections and House Hub will remember the next date." />
                    ) : (
                      <div className="pet-reminder-list">
                        {selectedReminders.map((reminder, index) => (
                          <ReminderCard
                            key={reminder.id}
                            reminder={reminder}
                            index={index}
                            onEdit={() => runProtected(() => setEditor({ kind: 'reminder', reminder, petId: selectedPet.id }))}
                            onComplete={() => completeReminder(reminder)}
                          />
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="pet-record-panel">
                    <PanelHeading
                      eyebrow="Health history"
                      title="Appointments & records"
                      icon={<FileHeart size={21} />}
                      action="Add record"
                      onAction={() => runProtected(() => setEditor({ kind: 'record', record: null, petId: selectedPet.id }))}
                    />
                    {selectedRecords.length === 0 ? (
                      <InlineEmpty icon={<Stethoscope size={28} />} title="No records yet" detail="Appointments, vaccination notes and treatments will appear here." />
                    ) : (
                      <div className="pet-record-list">
                        {selectedRecords.map((record) => (
                          <div className="pet-record-wrap" key={record.id}>
                            <RecordRow
                              record={record}
                              onEdit={() => runProtected(() => setEditor({ kind: 'record', record, petId: selectedPet.id }))}
                            />
                            <PetRecordAttachments
                              attachments={(attachments.data ?? []).filter((attachment) => attachment.recordId === record.id)}
                              parentModeActive={parentMode.active}
                              uploading={uploadingRecordId === record.id}
                              deletingId={deletingAttachmentId}
                              onRequestUnlock={() => {
                                parentMode.openUnlock()
                                showToast('Unlock Parent Mode before attaching a health document.', 'info')
                              }}
                              onUpload={(file) => void attachRecordFile(record, file)}
                              onDelete={(attachment) => void removeRecordAttachment(attachment)}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </section>
            )}
          </div>
        </>
      )}

      <PetEditor
        open={editor?.kind === 'pet'}
        pet={editor?.kind === 'pet' ? editor.pet : null}
        onClose={() => setEditor(null)}
        onSave={savePet}
        onRemove={removePet}
      />
      <RecordEditor
        open={editor?.kind === 'record'}
        record={editor?.kind === 'record' ? editor.record : null}
        petId={editor?.kind === 'record' ? editor.petId : ''}
        onClose={() => setEditor(null)}
        onSave={saveRecord}
        onRemove={removeRecord}
      />
      <ReminderEditor
        open={editor?.kind === 'reminder'}
        reminder={editor?.kind === 'reminder' ? editor.reminder : null}
        petId={editor?.kind === 'reminder' ? editor.petId : ''}
        onClose={() => setEditor(null)}
        onSave={saveReminder}
        onRemove={removeReminder}
      />
    </div>
  )
}

function SummaryItem({ icon, value, label, tone }: { icon: ReactNode; value: number; label: string; tone: string }) {
  return <div className={`pet-summary__item pet-summary__item--${tone}`}><span>{icon}</span><strong>{value}</strong><small>{label}</small></div>
}

function PetEmpty({ onAdd }: { onAdd: () => void }) {
  return (
    <section className="pet-empty">
      <span><PawPrint size={40} /></span>
      <p className="eyebrow">Ready when you are</p>
      <h2>Add your first family pet</h2>
      <p>Start with their name and basic details. Appointments and repeating treatments can be added afterwards.</p>
      <Button icon={<Plus size={19} />} onClick={onAdd}>Add a pet</Button>
    </section>
  )
}

function PanelHeading({ eyebrow, title, icon, action, onAction }: {
  eyebrow: string
  title: string
  icon: ReactNode
  action: string
  onAction: () => void
}) {
  return (
    <header className="pet-panel-heading">
      <span className="pet-panel-heading__icon">{icon}</span>
      <div><p className="eyebrow">{eyebrow}</p><h3>{title}</h3></div>
      <button onClick={onAction}><Plus size={16} />{action}</button>
    </header>
  )
}

function InlineEmpty({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return <div className="pet-inline-empty">{icon}<strong>{title}</strong><p>{detail}</p></div>
}

function ReminderCard({ reminder, index, onEdit, onComplete }: {
  reminder: PetReminder
  index: number
  onEdit: () => void
  onComplete: () => void
}) {
  const timing = getDueTiming(reminder.nextDueDate)
  const scheduled = Boolean(reminder.nextDueDate && reminder.intervalMonths)
  return (
    <motion.article className={`pet-reminder pet-reminder--${timing.tone}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 6) * .035 }}>
      <button className="pet-reminder__main" onClick={onEdit}>
        <span className="pet-reminder__icon"><Syringe size={19} /></span>
        <span className="pet-reminder__copy">
          <strong>{reminder.title}</strong>
          <small>{formatIntervalMonths(reminder.intervalMonths)}</small>
          {reminder.notes && <em>{reminder.notes}</em>}
        </span>
        <span className={`pet-due-label pet-due-label--${timing.tone}`}>{timing.label}</span>
      </button>
      <button
        className="pet-reminder__complete"
        onClick={scheduled ? onComplete : onEdit}
        title={scheduled ? 'Record this treatment and calculate the next due date' : 'Set the real schedule first'}
      >
        {scheduled ? <Check size={17} /> : <CalendarDays size={17} />}
        <span>{scheduled ? 'Done & advance' : 'Set schedule'}</span>
      </button>
    </motion.article>
  )
}

function RecordRow({ record, onEdit }: { record: PetRecord; onEdit: () => void }) {
  const recordDays = getDueTiming(record.date).days
  const futureAppointment = record.kind === 'appointment' && recordDays !== null && recordDays >= 0
  const timing = futureAppointment ? getDueTiming(record.date) : null
  return (
    <button className={`pet-record ${futureAppointment ? 'pet-record--upcoming' : ''}`} onClick={onEdit}>
      <span className="pet-record__date"><strong>{formatRecordDate(record.date).split(' ')[0]}</strong><small>{formatRecordDate(record.date).split(' ').slice(1).join(' ')}</small></span>
      <span className="pet-record__copy">
        <span className="pet-record__kind">{recordKindLabel(record.kind)}</span>
        <strong>{record.title}</strong>
        <small>{[record.provider, record.notes].filter(Boolean).join(' · ') || 'No extra notes'}</small>
      </span>
      {timing && <span className={`pet-due-label pet-due-label--${timing.tone}`}>{timing.label}</span>}
      <Pencil size={15} />
    </button>
  )
}

function PetRecordAttachments({ attachments, parentModeActive, uploading, deletingId, onRequestUnlock, onUpload, onDelete }: {
  attachments: HouseholdAttachment[]
  parentModeActive: boolean
  uploading: boolean
  deletingId: string | null
  onRequestUnlock: () => void
  onUpload: (file: File | undefined) => void
  onDelete: (attachment: HouseholdAttachment) => void
}) {
  return (
    <div className="pet-record-files">
      {attachments.map((attachment) => (
        <span className="pet-record-file" key={attachment.id}>
          <a href={attachment.contentUrl} target="_blank" rel="noreferrer" title={`Open ${attachment.fileName}`}>
            <Paperclip size={13} />
            <span><strong>{attachment.fileName}</strong><small>{formatAttachmentSize(attachment.sizeBytes)}</small></span>
          </a>
          <button disabled={deletingId === attachment.id} onClick={() => onDelete(attachment)} aria-label={`Delete ${attachment.fileName}`}>
            {deletingId === attachment.id ? <LoaderCircle className="button__spinner" size={12} /> : <Trash2 size={12} />}
          </button>
        </span>
      ))}
      <label
        className="pet-record-file pet-record-file--add"
        onClick={(event) => {
          if (parentModeActive) return
          event.preventDefault()
          onRequestUnlock()
        }}
      >
        {uploading ? <LoaderCircle className="button__spinner" size={13} /> : <Paperclip size={13} />}
        {uploading ? 'Uploading…' : 'Attach file'}
        <input
          className="sr-only"
          type="file"
          disabled={!parentModeActive || uploading}
          accept="image/*,application/pdf"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            onUpload(file)
          }}
        />
      </label>
    </div>
  )
}

function PetLoading() {
  return (
    <div className="page pet-page" aria-busy="true">
      <header className="pet-page__header"><div><p className="eyebrow">Pet care</p><h1>Pet<span className="heading-dot">.</span></h1></div></header>
      <div className="pet-loading">
        <div className="pet-loading__summary" />
        <div className="pet-loading__workspace"><span /><span /><span /></div>
      </div>
    </div>
  )
}

function PetEditor({ open, pet, onClose, onSave, onRemove }: {
  open: boolean
  pet: PetProfile | null
  onClose: () => void
  onSave: (pet: PetProfile) => void
  onRemove: (pet: PetProfile) => void
}) {
  const [name, setName] = useState('')
  const [species, setSpecies] = useState('')
  const [breed, setBreed] = useState('')
  const [birthDate, setBirthDate] = useState('')

  useEffect(() => {
    setName(pet?.name ?? '')
    setSpecies(pet?.species ?? '')
    setBreed(pet?.breed ?? '')
    setBirthDate(pet?.birthDate ?? '')
  }, [open, pet])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim() || !species.trim()) return
    onSave({
      id: pet?.id ?? createId('pet'),
      name: name.trim(),
      species: species.trim(),
      breed: breed.trim(),
      birthDate,
    })
  }

  return (
    <Drawer open={open} onClose={onClose} eyebrow="Pet profile" title={pet ? `Edit ${pet.name}` : 'Add a family pet'}>
      <form className="pet-editor" onSubmit={submit}>
        <label className="field"><span>Name</span><input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Luna" /></label>
        <div className="pet-editor__row">
          <label className="field"><span>Species</span><input value={species} onChange={(event) => setSpecies(event.target.value)} placeholder="Dog, cat…" /></label>
          <label className="field"><span>Breed</span><input value={breed} onChange={(event) => setBreed(event.target.value)} placeholder="Optional" /></label>
        </div>
        <label className="field"><span>Date of birth</span><input type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} /></label>
        <div className="pet-editor__footer">
          {pet && <Button type="button" variant="ghost" icon={<Trash2 size={17} />} onClick={() => onRemove(pet)}>Remove pet</Button>}
          <Button type="submit" icon={<Check size={18} />} disabled={!name.trim() || !species.trim()}>Save pet</Button>
        </div>
      </form>
    </Drawer>
  )
}

function RecordEditor({ open, record, petId, onClose, onSave, onRemove }: {
  open: boolean
  record: PetRecord | null
  petId: string
  onClose: () => void
  onSave: (record: PetRecord) => void
  onRemove: (record: PetRecord) => void
}) {
  const [kind, setKind] = useState<PetRecordKind>('appointment')
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(toDateInputValue(new Date()))
  const [provider, setProvider] = useState('')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    setKind(record?.kind ?? 'appointment')
    setTitle(record?.title ?? '')
    setDate(record?.date ?? toDateInputValue(new Date()))
    setProvider(record?.provider ?? '')
    setNotes(record?.notes ?? '')
  }, [open, record])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim() || !date) return
    onSave({
      id: record?.id ?? createId('pet-record'),
      petId,
      kind,
      title: title.trim(),
      date,
      provider: provider.trim(),
      notes: notes.trim(),
    })
  }

  return (
    <Drawer open={open} onClose={onClose} eyebrow="Pet history" title={record ? `Edit ${record.title}` : 'Add appointment or record'}>
      <form className="pet-editor" onSubmit={submit}>
        <fieldset className="pet-record-kind">
          <legend>Record type</legend>
          {(['appointment', 'vaccination', 'treatment', 'note'] as PetRecordKind[]).map((option) => (
            <button key={option} type="button" className={kind === option ? 'is-active' : ''} onClick={() => setKind(option)}>{recordKindLabel(option)}</button>
          ))}
        </fieldset>
        <label className="field"><span>Title</span><input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder={kind === 'appointment' ? 'e.g. Annual vet check' : 'What happened?'} /></label>
        <label className="field"><span>Date</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label className="field"><span>Vet or clinic</span><input value={provider} onChange={(event) => setProvider(event.target.value)} placeholder="Optional" /></label>
        <label className="field"><span>Notes</span><textarea rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Advice, result, medication or anything worth remembering…" /></label>
        <div className="pet-editor__footer">
          {record && <Button type="button" variant="ghost" icon={<Trash2 size={17} />} onClick={() => onRemove(record)}>Delete</Button>}
          <Button type="submit" icon={<Check size={18} />} disabled={!title.trim() || !date}>Save record</Button>
        </div>
      </form>
    </Drawer>
  )
}

function ReminderEditor({ open, reminder, petId, onClose, onSave, onRemove }: {
  open: boolean
  reminder: PetReminder | null
  petId: string
  onClose: () => void
  onSave: (reminder: PetReminder) => void
  onRemove: (reminder: PetReminder) => void
}) {
  const [title, setTitle] = useState('')
  const [intervalMonths, setIntervalMonths] = useState<number | ''>('')
  const [nextDueDate, setNextDueDate] = useState('')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    setTitle(reminder?.title ?? '')
    setIntervalMonths(reminder?.intervalMonths ?? '')
    setNextDueDate(reminder?.nextDueDate ?? '')
    setNotes(reminder?.notes ?? '')
  }, [open, reminder])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!title.trim()) return
    onSave({
      id: reminder?.id ?? createId('pet-reminder'),
      petId,
      title: title.trim(),
      intervalMonths: intervalMonths === '' ? null : Math.max(1, Math.round(intervalMonths)),
      nextDueDate: nextDueDate || null,
      lastCompletedDate: reminder?.lastCompletedDate,
      notes: notes.trim(),
    })
  }

  return (
    <Drawer open={open} onClose={onClose} eyebrow="Recurring pet care" title={reminder ? `Edit ${reminder.title}` : 'Add treatment reminder'}>
      <form className="pet-editor" onSubmit={submit}>
        <div className="pet-editor__callout"><RefreshCw size={21} /><div><strong>Add it now; set the real schedule when known</strong><p>Once a due date and repeat interval are set, completing the reminder records the treatment and calculates the next date automatically.</p></div></div>
        <label className="field"><span>Treatment or reminder</span><input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Sandfly injection" /></label>
        <div className="pet-editor__row">
          <label className="field"><span>Repeat every <small>(optional)</small></span><div className="pet-month-input"><input type="number" min="1" max="120" inputMode="numeric" value={intervalMonths} placeholder="Not set" onChange={(event) => setIntervalMonths(event.target.value ? Number(event.target.value) : '')} /><span>months</span></div></label>
          <label className="field"><span>Next due <small>(optional)</small></span><input type="date" value={nextDueDate} onChange={(event) => setNextDueDate(event.target.value)} /></label>
        </div>
        <label className="field"><span>Helpful note</span><textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Dose, clinic, preparation or other details…" /></label>
        <div className="pet-editor__footer">
          {reminder && <Button type="button" variant="ghost" icon={<Trash2 size={17} />} onClick={() => onRemove(reminder)}>Delete</Button>}
          <Button type="submit" icon={<Check size={18} />} disabled={!title.trim()}>Save reminder</Button>
        </div>
      </form>
    </Drawer>
  )
}

function recordKindLabel(kind: PetRecordKind) {
  if (kind === 'appointment') return 'Appointment'
  if (kind === 'vaccination') return 'Vaccination'
  if (kind === 'treatment') return 'Treatment'
  return 'Health note'
}

function petEmoji(species: string) {
  const normalised = species.trim().toLowerCase()
  if (normalised.includes('cat')) return '🐈'
  if (normalised.includes('rabbit')) return '🐇'
  if (normalised.includes('bird')) return '🦜'
  if (normalised.includes('fish')) return '🐠'
  if (normalised.includes('hamster')) return '🐹'
  if (normalised.includes('dog')) return '🐕'
  return '🐾'
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}
