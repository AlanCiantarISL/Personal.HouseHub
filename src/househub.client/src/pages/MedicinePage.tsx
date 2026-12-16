import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { useSearchParams } from 'react-router-dom'
import {
  Barcode,
  CalendarClock,
  CalendarDays,
  Camera,
  CircleOff,
  FileText,
  HeartPulse,
  ImagePlus,
  LockKeyhole,
  MapPin,
  PackageCheck,
  ClipboardCheck,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  TriangleAlert,
  UserRound,
} from 'lucide-react'
import { apiRequest } from '../api/client'
import type {
  MedicineCatalogSnapshot,
  MedicineItem,
  MedicineStatus,
  MedicineUpsertRequest,
} from '../api/types'
import { useToast } from '../components/feedback/ToastProvider'
import { Dialog } from '../components/overlays/Dialog'
import { Drawer } from '../components/overlays/Drawer'
import { Button } from '../components/ui/Button'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import {
  filterMedicines,
  cabinetDateSource,
  needsMedicineReview,
  getMedicineExpiryLabel,
  getMedicineStatusLabel,
  toNullableText,
  type MedicineFilter,
} from '../lib/medicine'
import { PharmacyReminder } from '../features/medicine/PharmacyReminder'
import '../styles/cabinet.css'

const statusFilters: { value: MedicineFilter; label: string }[] = [
  { value: 'All', label: 'All' },
  { value: 'Review', label: 'Needs review' },
  { value: 'NoDate', label: 'No date' },
  { value: 'InStock', label: 'In stock' },
  { value: 'Low', label: 'Low' },
  { value: 'Finished', label: 'Finished' },
  { value: 'ExpiringSoon', label: 'Due soon' },
  { value: 'Expired', label: 'Expired' },
]

const medicineRecipientChoices = ['Everyone', 'Chloe', 'Jamie', 'Yanica', 'Alan'] as const
const medicineRecipientFilterChoices = ['Everyone', 'Kids', 'Chloe', 'Jamie', 'Yanica', 'Alan'] as const
type MedicineSort = 'expiry-asc' | 'expiry-desc' | 'name-asc' | 'updated-desc'

export function MedicinePage() {
  const [search, setSearch] = useState('')
  const [recipient, setRecipient] = useState('')
  const [filter, setFilter] = useState<MedicineFilter>('All')
  const [sort, setSort] = useState<MedicineSort>('expiry-asc')
  const [showHidden, setShowHidden] = useState(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedId = searchParams.get('medicine')
  const [editor, setEditor] = useState<{ item: MedicineItem | null; key: number } | null>(null)
  const parentMode = useParentMode()
  const { showToast } = useToast()

  const medicines = useQuery({
    queryKey: ['medicines'],
    refetchInterval: 60_000,
    queryFn: () => apiRequest<MedicineCatalogSnapshot>('/api/medicines'),
  })

  const visibleItems = useMemo(() => {
    const items = filterMedicines(medicines.data?.items ?? [], search, recipient, filter)
      .filter((item) => showHidden || !item.isHidden)
    return [...items].sort((a, b) => {
      if (sort === 'name-asc') return a.name.localeCompare(b.name)
      if (sort === 'updated-desc') return b.updatedAtUtc.localeCompare(a.updatedAtUtc)
      // Undated packets never outrank a recorded expiry, even in descending order.
      if (!a.effectiveExpiryDate || !b.effectiveExpiryDate) {
        return Number(!a.effectiveExpiryDate) - Number(!b.effectiveExpiryDate) || a.name.localeCompare(b.name)
      }
      const aExpiry = a.effectiveExpiryDate
      const bExpiry = b.effectiveExpiryDate
      return sort === 'expiry-desc' ? bExpiry.localeCompare(aExpiry) : aExpiry.localeCompare(bExpiry)
    })
  }, [filter, medicines.data?.items, recipient, search, showHidden, sort])

  const selectMedicine = (id: string | null) => {
    const next = new URLSearchParams(searchParams)
    if (id) next.set('medicine', id)
    else next.delete('medicine')
    setSearchParams(next, { replace: true })
  }

  const openEditor = (item: MedicineItem | null) => {
    if (!parentMode.active) {
      showToast('Unlock Parent Mode to change the medicine cabinet.', 'info')
      parentMode.openUnlock()
      return
    }
    selectMedicine(null)
    setEditor({ item, key: Date.now() })
  }

  return (
    <div className="page medicine-page">
      <header className="medicine-page__header">
        <div>
          <p className="eyebrow">Medicine cabinet</p>
          <h1>Medicines<span className="heading-dot">.</span></h1>
        </div>
        <Button icon={<Plus size={19} />} onClick={() => openEditor(null)}>Add medicine</Button>
      </header>

      {medicines.isLoading ? (
        <MedicinePageSkeleton />
      ) : medicines.isError || !medicines.data ? (
        <MedicinePageState
          icon={<RefreshCw size={27} />}
          title="The medicine cabinet could not be loaded"
          message="Your records are safe. House Hub could not reach the medicine service just now."
          action={<Button variant="secondary" icon={<RefreshCw size={16} />} onClick={() => void medicines.refetch()}>Try again</Button>}
        />
      ) : (
        <>
          <MedicineSummaryStrip snapshot={medicines.data} showHidden={showHidden} active={filter} onSelect={setFilter} />

          <section className="medicine-toolbar" aria-label="Filter medicines">
            <label className="medicine-search">
              <span className="sr-only">Search medicines</span>
              <Search size={19} />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name, strength, shelf or barcode"
              />
            </label>
            <label className="medicine-filter-select">
              <span>Show</span>
              <select value={filter} onChange={(event) => setFilter(event.target.value as MedicineFilter)}>
                {statusFilters.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
              </select>
            </label>
            {(medicines.data.hiddenCount > 0 || showHidden) && <button
              type="button"
              className={`medicine-history-toggle ${showHidden ? 'is-active' : ''}`}
              onClick={() => setShowHidden((current) => !current)}
              aria-pressed={showHidden}
            >
              {showHidden ? 'Hide history' : `Show history${medicines.data.hiddenCount ? ` (${medicines.data.hiddenCount})` : ''}`}
            </button>}
            <label className="medicine-filter-select">
              <span>Order</span>
              <select value={sort} onChange={(event) => setSort(event.target.value as MedicineSort)}>
                <option value="expiry-asc">Soonest expiry</option>
                <option value="expiry-desc">Latest expiry</option>
                <option value="name-asc">Name (A–Z)</option>
                <option value="updated-desc">Last edited</option>
              </select>
            </label>
          </section>

          {medicines.data.items.length > 0 && (
            <div className="medicine-recipient-filter" aria-label="Filter by recipient">
              <button type="button" className={!recipient ? 'is-active' : ''} onClick={() => setRecipient('')}>All</button>
              {medicineRecipientFilterChoices.map((name) => (
                <button type="button" className={recipient === name ? 'is-active' : ''} onClick={() => setRecipient(name)} key={name}>
                  {name}
                </button>
              ))}
            </div>
          )}

          {medicines.data.items.length > 0 && (
            <div className="cabinet-results" role="status">
              <span>{visibleItems.length} shown{filter === 'Review' && ' · Low stock or a date within 30 days, including expired packs'}</span>
              {(filter !== 'All' || search || recipient) && (
                <button type="button" onClick={() => { setSearch(''); setRecipient(''); setFilter('All') }}>Clear filters</button>
              )}
            </div>
          )}

          {medicines.data.items.length === 0 ? (
            <MedicinePageState
              icon={<HeartPulse size={29} />}
              title="Your medicine cabinet is empty"
              message="Add the first bottle or packet. A clear photo makes it much easier to recognise later."
              action={<Button icon={<Plus size={17} />} onClick={() => openEditor(null)}>Add first medicine</Button>}
            />
          ) : visibleItems.length === 0 ? (
            <MedicinePageState
              icon={<Search size={28} />}
              title={medicines.data.hiddenCount === medicines.data.items.length && !showHidden ? 'Only hidden records remain' : 'No medicines match'}
              message={medicines.data.hiddenCount === medicines.data.items.length && !showHidden ? 'Show history to review medicines you have used up or discarded.' : 'Try a different search, recipient or availability filter.'}
              action={<Button variant="secondary" onClick={() => {
                setSearch(''); setRecipient(''); setFilter('All')
                if (medicines.data.hiddenCount === medicines.data.items.length) setShowHidden(true)
              }}>{medicines.data.hiddenCount === medicines.data.items.length ? 'Show history' : 'Show all'}</Button>}
            />
          ) : (
            <section className="medicine-grid" aria-label={`${visibleItems.length} medicines`}>
              {visibleItems.map((item, index) => (
                <MedicineCard
                  item={item}
                  key={item.id}
                  index={index}
                  onOpen={() => selectMedicine(item.id)}
                  onEdit={() => openEditor(item)}
                />
              ))}
            </section>
          )}
        </>
      )}

      <MedicineDetailsDialog
        id={selectedId}
        fallback={medicines.data?.items.find((item) => item.id === selectedId) ?? null}
        onClose={() => selectMedicine(null)}
        onEdit={(item) => openEditor(item)}
      />
      {editor && (
        <MedicineEditor
          key={editor.key}
          item={editor.item}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  )
}

function MedicineSummaryStrip({
  snapshot,
  showHidden,
  active,
  onSelect,
}: {
  snapshot: MedicineCatalogSnapshot
  showHidden: boolean
  active: MedicineFilter
  onSelect: (filter: MedicineFilter) => void
}) {
  const cabinet = snapshot.items.filter((item) => showHidden || !item.isHidden)
  const summary = [
    { filter: 'Review' as const, label: 'Review', value: cabinet.filter(needsMedicineReview).length, icon: ClipboardCheck },
    { filter: 'InStock' as const, label: 'In stock', value: cabinet.filter((item) => item.status === 'InStock').length, icon: PackageCheck },
    { filter: 'Low' as const, label: 'Running low', value: cabinet.filter((item) => item.status === 'Low').length, icon: TriangleAlert },
    { filter: 'Finished' as const, label: 'Finished', value: cabinet.filter((item) => item.status === 'Finished').length, icon: CircleOff },
    { filter: 'ExpiringSoon' as const, label: 'Expiring soon', value: cabinet.filter((item) => item.status !== 'Finished' && item.expiryState === 'Soon').length, icon: CalendarClock },
    { filter: 'Expired' as const, label: 'Expired', value: cabinet.filter((item) => item.status !== 'Finished' && item.expiryState === 'Expired').length, icon: ShieldAlert },
  ]

  return (
    <section className="medicine-summary" aria-label="Medicine cabinet summary">
      {summary.map(({ filter, label, value, icon: Icon }) => (
        <button
          type="button"
          className={`medicine-summary__item medicine-summary__item--${filter.toLocaleLowerCase()} ${active === filter ? 'is-active' : ''}`}
          onClick={() => onSelect(active === filter ? 'All' : filter)}
          aria-pressed={active === filter}
          key={filter}
        >
          <Icon size={19} />
          <span><strong>{value}</strong><small>{label}</small></span>
        </button>
      ))}
    </section>
  )
}

function MedicineCard({
  item,
  index,
  onOpen,
  onEdit,
}: {
  item: MedicineItem
  index: number
  onOpen: () => void
  onEdit: () => void
}) {
  const expiryLabel = getMedicineExpiryLabel(item.expiryState, item.daysUntilExpiry)

  return (
    <motion.article
      className={`medicine-card medicine-card--${item.status.toLocaleLowerCase()} medicine-card--expiry-${item.expiryState.toLocaleLowerCase()}`}
      initial={{ opacity: 0, y: 7 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 7) * 0.035 }}
    >
      <button type="button" className="medicine-card__main" onClick={onOpen}>
        <MedicinePhoto item={item} />
        <span className="medicine-card__content">
          <span className="medicine-card__topline">
            {item.isHidden && <span className="cabinet-hidden">History</span>}
            <span className={`medicine-status medicine-status--${item.status.toLocaleLowerCase()}`}>{getMedicineStatusLabel(item.status)}</span>
            {expiryLabel && <span className={`medicine-expiry medicine-expiry--${item.expiryState.toLocaleLowerCase()}`}>{expiryLabel}</span>}
          </span>
          <strong className="medicine-card__name">{item.name}</strong>
          <span className="medicine-card__form">{item.strengthOrForm || 'Strength / form not recorded'}</span>
          <span className="cabinet-date">
            <CalendarClock size={15} />
            {cabinetDateSource(item)}{item.effectiveExpiryDate && ' · ' + formatDate(item.effectiveExpiryDate)}
          </span>
          <span className="medicine-card__facts">
            <span><UserRound size={14} /> {getMedicineRecipientLabel(item)}</span>
            {item.storageLocation && <span><MapPin size={14} /> {item.storageLocation}</span>}
          </span>
        </span>
      </button>
      <button type="button" className="medicine-card__edit" onClick={onEdit} aria-label={`Edit ${item.name}`}>
        <Pencil size={16} />
      </button>
    </motion.article>
  )
}

function MedicinePhoto({ item, large = false }: { item: MedicineItem; large?: boolean }) {
  return (
    <span className={`medicine-photo ${large ? 'medicine-photo--large' : ''}`}>
      {item.photoUrl
        ? <img src={item.photoUrl} alt={`${item.name} packaging`} />
        : <span aria-hidden="true"><HeartPulse size={large ? 38 : 28} /></span>}
    </span>
  )
}

function MedicineDetailsDialog({
  id,
  fallback,
  onClose,
  onEdit,
}: {
  id: string | null
  fallback: MedicineItem | null
  onClose: () => void
  onEdit: (item: MedicineItem) => void
}) {
  const parentMode = useParentMode()
  const { showToast } = useToast()
  const queryClient = useQueryClient()
  const detail = useQuery({
    queryKey: ['medicines', id],
    refetchInterval: 60_000,
    queryFn: () => apiRequest<MedicineItem>(`/api/medicines/${id}`),
    enabled: Boolean(id),
  })
  const statusChange = useMutation({
    mutationFn: (status: MedicineStatus) => apiRequest<MedicineItem>(`/api/medicines/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
      parentModeToken: parentMode.token,
    }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['medicines', updated.id], updated)
      void queryClient.invalidateQueries({ queryKey: ['medicines'], exact: true })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
  const item = detail.data ?? fallback
  if (!id || !item) return null

  const hide = async () => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      showToast('Unlock Parent Mode to change the medicine cabinet.', 'info')
      return
    }
    try {
      await apiRequest<MedicineItem>(`/api/medicines/${item.id}/hidden`, {
        method: 'PATCH',
        parentModeToken: parentMode.token,
        body: JSON.stringify({ hidden: !item.isHidden }),
      })
      await queryClient.invalidateQueries({ queryKey: ['medicines'] })
      await queryClient.invalidateQueries({ queryKey: ['medicines', item.id] })
      showToast(item.isHidden ? 'Medicine restored to the cabinet.' : 'Medicine hidden from the cabinet. Its history is still available.', 'success')
    } catch {
      showToast('The medicine history could not be updated.', 'error')
    }
  }

  const updateStock = (status: MedicineStatus) => {
    if (!parentMode.active) {
      parentMode.openUnlock()
      return
    }
    statusChange.mutate(status)
  }

  const expiryLabel = getMedicineExpiryLabel(item.expiryState, item.daysUntilExpiry)
  return (
    <Dialog open onClose={onClose} title={item.name} description={item.strengthOrForm ?? undefined} className="medicine-detail-dialog">
      <div className="medicine-detail">
        {item.photoUrl && <MedicinePhoto item={item} large />}
        <div className="medicine-detail__summary">
          <div className="medicine-detail__badges">
            <span className={`medicine-status medicine-status--${item.status.toLocaleLowerCase()}`}>{getMedicineStatusLabel(item.status)}</span>
            {expiryLabel && <span className={`medicine-expiry medicine-expiry--${item.expiryState.toLocaleLowerCase()}`}>{expiryLabel}</span>}
          </div>
          <p className="cabinet-detail-date">{cabinetDateSource(item)}
            {item.effectiveExpiryDate && <strong>{formatDate(item.effectiveExpiryDate)}</strong>}
          </p>
          <dl className="medicine-detail__facts">
            <MedicineFact label="For" value={getMedicineRecipientLabel(item)} />
            <MedicineFact label="Reason" value={item.reason ?? extractLegacyReason(item.prescribedFor ?? '')} />
            <MedicineFact label="Stored" value={item.storageLocation} />
            <MedicineFact label="Category" value={item.category} />
          </dl>
        </div>
        {!item.isHidden && (
          <section className="cabinet-controls">
            <div className="cabinet-stock" role="group" aria-label="Update stock">
              {(['InStock', 'Low', 'Finished'] as const).map((value) => (
                <button key={value} type="button" aria-pressed={item.status === value}
                  disabled={statusChange.isPending || item.status === value}
                  onClick={() => updateStock(value)}>{getMedicineStatusLabel(value)}</button>
              ))}
            </div>
            {statusChange.isError && <p role="alert">Could not update stock. Check Parent Mode and try again.</p>}
            {statusChange.isPending && <p role="status">Saving stock…</p>}
            <PharmacyReminder key={item.id} item={item} />
          </section>
        )}
        {(item.dosage || item.doctorInstructions) && (
          <section className="medicine-instructions">
            <div><HeartPulse size={19} /><strong>Recorded instructions</strong></div>
            {item.dosage && <p><small>Dosage</small>{item.dosage}</p>}
            {item.doctorInstructions && <p><small>Doctor's instructions</small>{item.doctorInstructions}</p>}
          </section>
        )}
        <section className="medicine-detail__dates">
          <MedicineDate label="Prescribed" value={item.prescriptionDate} />
          <MedicineDate label="Opened" value={item.openedDate} />
          <MedicineDate label="Discard after" value={item.discardAfterDate} />
          <MedicineDate label="Pack expiry" value={item.manufacturerExpiryDate} />
        </section>
        {item.barcode && <p className="medicine-detail__barcode"><Barcode size={17} /><span><small>Barcode</small>{item.barcode}</span></p>}
        {item.prescriptionDocumentUrl && (
          <a className="medicine-detail__document" href={item.prescriptionDocumentUrl} target="_blank" rel="noreferrer">
            <FileText size={18} /><span><small>Prescription paper</small><strong>Open attachment</strong></span>
          </a>
        )}
        <div className="medicine-detail__footer">
          <p>House Hub records what is in your cabinet and the instructions you were given. It does not recommend treatment.</p>
          <div className="medicine-detail__actions">
            <Button variant="ghost" icon={<CircleOff size={16} />} onClick={() => void hide()}>{item.isHidden ? 'Restore' : 'Hide'}</Button>
            <Button variant="secondary" icon={<Pencil size={16} />} onClick={() => onEdit(item)}>Edit record</Button>
          </div>
        </div>
      </div>
    </Dialog>
  )
}

function MedicineFact({ label, value }: { label: string; value: string | null }) {
  if (!value) return null
  return <div><dt>{label}</dt><dd>{value}</dd></div>
}

function MedicineDate({ label, value }: { label: string; value: string | null }) {
  return (
    <div className={!value ? 'is-empty' : ''}>
      <CalendarDays size={17} />
      <span><small>{label}</small><strong>{formatDate(value) ?? 'Not recorded'}</strong></span>
    </div>
  )
}

interface MedicineFormState {
  name: string
  status: MedicineStatus
  strengthOrForm: string
  category: string
  manufacturerExpiryDate: string
  openedDate: string
  discardAfterDate: string
  prescribedFor: string
  reason: string
  prescriptionDate: string
  dosage: string
  doctorInstructions: string
  storageLocation: string
  barcode: string
}

function MedicineEditor({ item, onClose }: { item: MedicineItem | null; onClose: () => void }) {
  const [form, setForm] = useState<MedicineFormState>(() => createMedicineForm(item))
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState<string | null>(item?.photoUrl ?? null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [prescriptionFile, setPrescriptionFile] = useState<File | null>(null)
  const [removePrescription, setRemovePrescription] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const parentMode = useParentMode()
  const queryClient = useQueryClient()
  const { showToast } = useToast()

  useEffect(() => {
    return () => {
      if (photoPreview?.startsWith('blob:')) URL.revokeObjectURL(photoPreview)
    }
  }, [photoPreview])

  const save = useMutation({
    mutationFn: async () => {
      if (!parentMode.token) throw new Error('Parent Mode is required.')
      const request = toUpsertRequest(form)
      const saved = await apiRequest<MedicineItem>(item ? `/api/medicines/${item.id}` : '/api/medicines', {
        method: item ? 'PUT' : 'POST',
        parentModeToken: parentMode.token,
        body: JSON.stringify(request),
      })

      try {
        if (photoFile) {
          await apiRequest<void>(`/api/medicines/${saved.id}/photo`, {
            method: 'PUT',
            parentModeToken: parentMode.token,
            body: photoFile,
            headers: { 'Content-Type': photoFile.type },
          })
        } else if (removePhoto && item?.photoUrl) {
          await apiRequest<void>(`/api/medicines/${saved.id}/photo`, {
            method: 'DELETE',
            parentModeToken: parentMode.token,
          })
        }
        if (prescriptionFile) {
          await apiRequest<void>(`/api/medicines/${saved.id}/prescription`, {
            method: 'PUT',
            parentModeToken: parentMode.token,
            body: prescriptionFile,
            headers: { 'Content-Type': prescriptionFile.type },
          })
        } else if (removePrescription && item?.prescriptionDocumentUrl) {
          await apiRequest<void>(`/api/medicines/${saved.id}/prescription`, {
            method: 'DELETE',
            parentModeToken: parentMode.token,
          })
        }
      } catch (photoError) {
        if (!item) {
          await apiRequest<void>(`/api/medicines/${saved.id}`, {
            method: 'DELETE',
            parentModeToken: parentMode.token,
          }).catch(() => undefined)
        }
        throw photoError
      }
      return saved
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['medicines'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      showToast(item ? 'Medicine record updated.' : 'Medicine added to the cabinet.', 'success')
      onClose()
    },
    onError: (mutationError) => {
      setError(mutationError instanceof Error ? mutationError.message : 'The medicine could not be saved.')
    },
  })

  const remove = useMutation({
    mutationFn: () => apiRequest<void>(`/api/medicines/${item?.id}`, {
      method: 'DELETE',
      parentModeToken: parentMode.token,
    }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['medicines'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      showToast('Medicine record deleted.', 'success')
      setDeleteOpen(false)
      onClose()
    },
    onError: () => showToast('The medicine record could not be deleted.', 'error'),
  })

  const update = <K extends keyof MedicineFormState>(key: K, value: MedicineFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const choosePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Use a JPEG, PNG or WebP image. iPad camera photos are normally supplied as JPEG.', 'error')
      event.target.value = ''
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast('Choose an image no larger than 8 MB.', 'error')
      event.target.value = ''
      return
    }
    if (photoPreview?.startsWith('blob:')) URL.revokeObjectURL(photoPreview)
    setPhotoFile(file)
    setPhotoPreview(URL.createObjectURL(file))
    setRemovePhoto(false)
  }

  const clearPhoto = () => {
    if (photoPreview?.startsWith('blob:')) URL.revokeObjectURL(photoPreview)
    setPhotoFile(null)
    setPhotoPreview(null)
    setRemovePhoto(Boolean(item?.photoUrl))
  }

  const choosePrescription = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) {
      showToast('Use a JPEG, PNG, WebP or PDF prescription attachment.', 'error')
      event.target.value = ''
      return
    }
    if (file.size > 12 * 1024 * 1024) {
      showToast('Choose a prescription image or PDF no larger than 12 MB.', 'error')
      event.target.value = ''
      return
    }
    setPrescriptionFile(file)
    setRemovePrescription(false)
  }

  const clearPrescription = () => {
    setPrescriptionFile(null)
    setRemovePrescription(Boolean(item?.prescriptionDocumentUrl))
  }

  const selectedRecipients = extractKnownRecipients(form.prescribedFor)
  const toggleRecipient = (name: typeof medicineRecipientChoices[number]) => {
    const current = extractKnownRecipients(form.prescribedFor)
    const next = name === 'Everyone'
      ? (current.includes('Everyone') ? [] : ['Everyone'])
      : current.includes(name)
        ? current.filter((itemName) => itemName !== name)
        : [...current.filter((itemName) => itemName !== 'Everyone'), name]
    update('prescribedFor', medicineRecipientChoices.filter((choice) => next.includes(choice)).join(', '))
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.name.trim()) {
      setError('Enter the medicine name.')
      return
    }
    if (!parentMode.active || !parentMode.token) {
      parentMode.openUnlock()
      return
    }
    save.mutate()
  }

  return (
    <>
      <Drawer open onClose={onClose} title={item ? `Edit ${item.name}` : 'Add medicine'} eyebrow="Medicine cabinet">
        <form className="medicine-editor" onSubmit={submit}>
          {!parentMode.active && (
            <button type="button" className="medicine-editor__locked" onClick={parentMode.openUnlock}>
              <LockKeyhole size={18} /><span><strong>Parent Mode is locked</strong><small>Unlock to save changes.</small></span>
            </button>
          )}

          <section className="medicine-photo-editor">
            <div className="medicine-photo-editor__preview">
              {photoPreview ? <img src={photoPreview} alt="Medicine preview" /> : <span><Camera size={31} /><small>Add a clear photo of the front</small></span>}
            </div>
            <div>
              <div className="medicine-photo-editor__actions">
                <label className="button button--secondary medicine-photo-editor__choose">
                  <Camera size={17} /> Take photo
                  <input type="file" accept="image/*" capture="environment" onChange={choosePhoto} />
                </label>
                <label className="button button--secondary medicine-photo-editor__choose">
                  <ImagePlus size={17} /> {photoPreview ? 'Replace from library' : 'Choose photo'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} />
                </label>
              </div>
              {photoPreview && <button type="button" className="medicine-photo-editor__remove" onClick={clearPhoto}><Trash2 size={14} /> Remove photo</button>}
              <p>A photo helps the family identify the exact bottle or packet.</p>
            </div>
          </section>

          <div className="medicine-editor__section">
            <h3>Essential details</h3>
            <div className="medicine-editor__priority-grid">
              <label className="field"><span>Name *</span><input autoFocus value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="Name on the bottle or packet" /></label>
              <label className="field medicine-editor__expiry-field"><span>Pack expiry</span><input type="date" value={form.manufacturerExpiryDate} onChange={(event) => update('manufacturerExpiryDate', event.target.value)} /></label>
            </div>
            <label className="field"><span>Strength or form</span><input value={form.strengthOrForm} onChange={(event) => update('strengthOrForm', event.target.value)} placeholder="As printed on the packet" /></label>
            <label className="field"><span>Storage location</span><input value={form.storageLocation} onChange={(event) => update('storageLocation', event.target.value)} placeholder="For example: fridge, top shelf" /></label>
            <fieldset className="medicine-recipient-picker">
              <legend>For</legend>
              <div>
                {medicineRecipientChoices.map((name) => (
                  <button type="button" className={selectedRecipients.includes(name) ? 'is-active' : ''} aria-pressed={selectedRecipients.includes(name)} onClick={() => toggleRecipient(name)} key={name}>
                    {name}
                  </button>
                ))}
              </div>
              <small>Choose Everyone or one or more family members.</small>
            </fieldset>
            <label className="field"><span>Reason / prescribed for</span><textarea rows={2} value={form.reason} onChange={(event) => update('reason', event.target.value)} placeholder="For example: baby throwing up, ear infection, fever" /></label>
            <fieldset className="medicine-status-picker">
              <legend>Status</legend>
              {(['InStock', 'Low', 'Finished'] as const).map((status) => (
                <label className={form.status === status ? 'is-active' : ''} key={status}>
                  <input type="radio" name="status" value={status} checked={form.status === status} onChange={() => update('status', status)} />
                  {getMedicineStatusLabel(status)}
                </label>
              ))}
            </fieldset>
          </div>

          <details className="medicine-editor__optional" open={Boolean(item?.prescriptionDocumentUrl)}>
            <summary>Prescription photo or PDF</summary>
            <section className="medicine-prescription-editor">
            <span><Paperclip size={24} /></span>
            <div>
              <h3>Prescription paper</h3>
              <p>Keep a photo or PDF of the prescription beside this medicine.</p>
              {(prescriptionFile || item?.prescriptionDocumentUrl) && !removePrescription && (
                <div className="medicine-prescription-editor__file">
                  <FileText size={17} />
                  <strong>{prescriptionFile?.name ?? 'Prescription attached'}</strong>
                  {item?.prescriptionDocumentUrl && !prescriptionFile && <a href={item.prescriptionDocumentUrl} target="_blank" rel="noreferrer">Open</a>}
                </div>
              )}
              <div className="medicine-prescription-editor__actions">
                <label className="button button--secondary medicine-photo-editor__choose"><Camera size={16} />Take photo<input type="file" accept="image/*" capture="environment" onChange={choosePrescription} /></label>
                <label className="button button--secondary medicine-photo-editor__choose"><FileText size={16} />Choose image or PDF<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={choosePrescription} /></label>
                {(prescriptionFile || item?.prescriptionDocumentUrl) && !removePrescription && <button type="button" className="medicine-photo-editor__remove" onClick={clearPrescription}><Trash2 size={14} /> Remove</button>}
              </div>
            </div>
            </section>
          </details>

          <details className="medicine-editor__optional" open={Boolean(item?.doctorInstructions || item?.dosage || item?.openedDate || item?.discardAfterDate || item?.barcode)}>
            <summary>Prescription, dates and other details</summary>
            <div className="medicine-editor__optional-body">
              <label className="field"><span>Dosage as instructed</span><textarea rows={2} value={form.dosage} onChange={(event) => update('dosage', event.target.value)} placeholder="Record the wording you were given" /></label>
              <label className="field"><span>Doctor's instructions</span><textarea rows={4} value={form.doctorInstructions} onChange={(event) => update('doctorInstructions', event.target.value)} placeholder="Record the instructions exactly; House Hub will not interpret them" /></label>
              <div className="medicine-editor__date-grid">
                <label className="field"><span>Prescription date</span><input type="date" value={form.prescriptionDate} onChange={(event) => update('prescriptionDate', event.target.value)} /></label>
                <label className="field"><span>Opened date</span><input type="date" value={form.openedDate} onChange={(event) => update('openedDate', event.target.value)} /></label>
                <label className="field"><span>Discard after</span><input type="date" value={form.discardAfterDate} onChange={(event) => update('discardAfterDate', event.target.value)} /></label>
              </div>
              <label className="field"><span>Category</span><input value={form.category} onChange={(event) => update('category', event.target.value)} placeholder="Optional grouping" /></label>
              <label className="field"><span>Barcode</span><input inputMode="numeric" value={form.barcode} onChange={(event) => update('barcode', event.target.value)} placeholder="Number on the pack" /></label>
            </div>
          </details>

          {error && <p className="medicine-editor__error" role="alert">{error}</p>}
          <footer className="medicine-editor__footer">
            {item ? <Button type="button" variant="ghost" icon={<Trash2 size={16} />} onClick={() => setDeleteOpen(true)}>Delete</Button> : <span />}
            <div>
              <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
              <Button type="submit" busy={save.isPending}>{item ? 'Save changes' : 'Add medicine'}</Button>
            </div>
          </footer>
        </form>
      </Drawer>
      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete medicine?"
        description={item ? `${item.name}, its photo and any prescription attachment will be permanently removed.` : undefined}
        className="medicine-delete-dialog"
      >
        <div className="medicine-delete-confirmation">
          <p>This cannot be undone. If the medicine is simply used up, setting it to Finished keeps the record available.</p>
          <div><Button variant="secondary" onClick={() => setDeleteOpen(false)}>Keep record</Button><Button variant="danger" icon={<Trash2 size={16} />} busy={remove.isPending} onClick={() => remove.mutate()}>Delete permanently</Button></div>
        </div>
      </Dialog>
    </>
  )
}

function MedicinePageState({ icon, title, message, action }: { icon: React.ReactNode; title: string; message: string; action: React.ReactNode }) {
  return (
    <section className="medicine-page-state">
      <span>{icon}</span><h2>{title}</h2><p>{message}</p>{action}
    </section>
  )
}

function MedicinePageSkeleton() {
  return (
    <div className="medicine-skeleton" aria-label="Loading medicine cabinet">
      <div className="skeleton medicine-skeleton__summary" />
      <div className="medicine-grid">
        {Array.from({ length: 4 }, (_, index) => <div className="skeleton medicine-skeleton__card" key={index} />)}
      </div>
    </div>
  )
}

function createMedicineForm(item: MedicineItem | null): MedicineFormState {
  const structuredRecipients = extractKnownRecipients(item?.prescribedFor ?? '')
  return {
    name: item?.name ?? '', status: item?.status ?? 'InStock', strengthOrForm: item?.strengthOrForm ?? '',
    category: item?.category ?? '', manufacturerExpiryDate: item?.manufacturerExpiryDate ?? '',
    openedDate: item?.openedDate ?? '', discardAfterDate: item?.discardAfterDate ?? '',
    prescribedFor: structuredRecipients.join(', '), reason: item?.reason ?? extractLegacyReason(item?.prescribedFor ?? ''), prescriptionDate: item?.prescriptionDate ?? '',
    dosage: item?.dosage ?? '', doctorInstructions: item?.doctorInstructions ?? '',
    storageLocation: item?.storageLocation ?? '', barcode: item?.barcode ?? '',
  }
}

function toUpsertRequest(form: MedicineFormState): MedicineUpsertRequest {
  return {
    name: form.name.trim(), status: form.status, strengthOrForm: toNullableText(form.strengthOrForm),
    category: toNullableText(form.category), manufacturerExpiryDate: form.manufacturerExpiryDate || null,
    openedDate: form.openedDate || null, discardAfterDate: form.discardAfterDate || null,
    prescribedFor: toNullableText(form.prescribedFor), reason: toNullableText(form.reason), prescriptionDate: form.prescriptionDate || null,
    dosage: toNullableText(form.dosage), doctorInstructions: toNullableText(form.doctorInstructions),
    storageLocation: toNullableText(form.storageLocation), barcode: toNullableText(form.barcode),
  }
}

function extractKnownRecipients(value: string) {
  const normalised = value.toLocaleLowerCase()
  if (normalised.includes('everyone') || normalised.includes('general household')) return ['Everyone']
  return medicineRecipientChoices.filter((name) => name !== 'Everyone' && new RegExp(`\\b${name}\\b`, 'i').test(value))
}

function extractLegacyReason(value: string) {
  if (!value.trim()) return ''
  if (/^general household$/i.test(value.trim())) return ''
  const recipients = extractKnownRecipients(value)
  const exactStructured = value.split(',').map((part) => part.trim()).filter(Boolean)
    .every((part) => medicineRecipientChoices.some((name) => name.toLocaleLowerCase() === part.toLocaleLowerCase()))
  if (exactStructured) return ''
  return recipients.reduce((reason, name) => reason.replace(new RegExp(`\\b${name}\\b`, 'ig'), ''), value)
    .replace(/^[\s,;:\-]+|[\s,;:\-]+$/g, '')
    .replace(/\s{2,}/g, ' ')
}

function getMedicineRecipientLabel(item: MedicineItem) {
  const recipients = extractKnownRecipients(item.prescribedFor ?? '')
  if (recipients.length > 0) return recipients.join(', ')
  return item.prescribedFor?.trim() || 'Everyone'
}

function formatDate(value: string | null) {
  if (!value) return null
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T12:00:00`))
}
