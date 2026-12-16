import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowRight, ArrowUpDown, Check, ChevronRight, LockKeyhole, MapPin, Plus, ScanBarcode,
  Search, SlidersHorizontal, X,
} from 'lucide-react'
import { ApiError, apiRequest } from '../api/client'
import type { MedicineCatalogSnapshot, MedicineItem } from '../api/types'
import { Dialog } from '../components/overlays/Dialog'
import { Button } from '../components/ui/Button'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import { CabinetArt } from '../features/medicine/CabinetArt'
import { PackPhoto } from '../features/medicine/CabinetMedia'
import { CabinetScanner } from '../features/medicine/CabinetScanner'
import { CabinetDetail, PackDate } from '../features/medicine/CabinetDetail'
import { CabinetEditor } from '../features/medicine/CabinetEditor'
import { filters, recipientChoices, shelfItems, sorts, type Order, type Shelf } from '../features/medicine/cabinet'
import { cabinetApi, type CabinetApi } from '../features/medicine/cabinetApi'
import { getMedicineStatusLabel, needsMedicineReview } from '../lib/medicine'
import '../styles/cabinet.css'

const cabinetKey = ['medicines'] as const
const blank = { search: '', person: '', shelf: 'All' as Shelf }
type Sheet = { type: 'scan' | 'filters' } | { type: 'edit'; item: MedicineItem | null; barcode?: string }

export function MedicinePage() {
  const parent = useParentMode()
  if (!parent.active || !parent.token) {
    return (
      <div className="page cab cab-locked">
        <section>
          <CabinetArt />
          <div>
            <span className="cab-private"><LockKeyhole size={16} /> Parents only</span>
            <h1>Medicine cabinet</h1>
            <p>Check stock, dates and saved instructions. Your family’s records stay hidden until you unlock.</p>
            <Button icon={<LockKeyhole size={18} />} onClick={parent.openUnlock}>Unlock cabinet</Button>
          </div>
        </section>
      </div>
    )
  }
  // The entire private tree, including files and form drafts, unmounts on lock.
  return <Cabinet token={parent.token} lock={parent.lock} />
}

function Cabinet({ token, lock }: { token: string; lock: () => Promise<void> }) {
  const api = useMemo(() => cabinetApi(token, lock), [token, lock])
  const client = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [selected, setSelected] = useState(() => params.get('medicine'))
  const [view, setView] = useState<typeof blank>(() => params.get('filter') === 'review' ? { ...blank, shelf: 'Review' } : blank)
  // Consume the home review link or an old bookmark only after Parent Mode unlocks.
  useEffect(() => {
    if (!params.has('medicine') && params.get('filter') !== 'review') return
    const next = new URLSearchParams(params)
    next.delete('medicine')
    next.delete('filter')
    setParams(next, { replace: true })
  }, [params, setParams])
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [order, setOrder] = useState<Order>('priority')
  const catalog = useQuery({
    queryKey: cabinetKey,
    queryFn: async ({ signal }) => {
      try {
        return await apiRequest<MedicineCatalogSnapshot>('/api/medicines', { parentModeToken: token, cache: 'no-store', signal })
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) void lock()
        throw error
      }
    },
    staleTime: 0, gcTime: 0, retry: false, refetchOnWindowFocus: true, refetchInterval: 60_000,
  })

  const items = catalog.data?.items ?? []
  const item = items.find(row => row.id === selected)
  const people = recipientChoices(catalog.data?.recipients ?? [])
  const shown = shelfItems(items, view.shelf, view.search, view.person, order)
  const active = items.filter(row => !row.isHidden)
  const filtered = view.shelf !== 'All' || Boolean(view.person)
  const choose = (id: string | null) => {
    setSelected(id)
    setSheet(null)
  }
  const changed = (updated?: MedicineItem) => {
    // Replace a row only after confirmation, then refresh both devices' source of truth.
    void client.cancelQueries({ queryKey: cabinetKey })
    if (updated && client.getQueryData(cabinetKey)) {
      client.setQueryData<MedicineCatalogSnapshot>(cabinetKey, previous => previous && ({
        ...previous, items: [...previous.items.filter(row => row.id !== updated.id), updated],
      }))
    }
    void client.invalidateQueries({ queryKey: cabinetKey })
    void client.invalidateQueries({ queryKey: ['cabinet-overview'] })
    void client.invalidateQueries({ queryKey: ['dashboard'] })
  }

  return (
    <div className="page cab">
      <header className="cab-heading">
        <h1>Medicine<span> cabinet</span></h1>
        {catalog.data && <>
          <Button variant="secondary" icon={<ScanBarcode size={21} />} aria-label="Scan medicine" onClick={() => setSheet({ type: 'scan' })}>Scan</Button>
          <Button icon={<Plus size={20} />} aria-label="Add medicine" onClick={() => setSheet({ type: 'edit', item: null })}>
            <span>Add<span className="cab-wide"> medicine</span></span>
          </Button>
        </>}
      </header>

      {catalog.isError || catalog.isPaused ? (
        <div role="alert" className="cab-warning">
          <span>{catalog.data ? 'Could not refresh. These records may be out of date.' : 'The cabinet is unavailable. Check your connection.'}</span>
          <Button variant="secondary" onClick={() => void catalog.refetch()}>Retry</Button>
        </div>
      ) : !catalog.data && <p role="status">Opening your cabinet…</p>}

      {catalog.data && (items.length === 0 ? (
        <section className="cab-empty">
          <CabinetArt />
          <h2>Start with one pack</h2>
          <p>Save its name, a photo and where you keep it. Add a date now or later.</p>
          <Button icon={<Plus size={19} />} onClick={() => setSheet({ type: 'edit', item: null })}>Add first medicine</Button>
        </section>
      ) : (
        <>
          <CabinetOverview items={active} shelf={view.shelf} onSelect={shelf => setView({ ...blank, shelf })} />
          <div className="cab-tools">
            <label className="cab-find">
              <Search size={20} />
              <input aria-label="Search medicines" type="search" autoComplete="off" placeholder="Pack or shelf"
                value={view.search} onChange={event => setView({ ...view, search: event.target.value })} />
            </label>
            <Button variant="secondary" icon={<SlidersHorizontal size={18} />} aria-pressed={filtered} onClick={() => setSheet({ type: 'filters' })}>Filters</Button>
          </div>
          <div className="cab-results">
            <h2 role="status">{filters[view.shelf]}{view.person && ' · ' + view.person} <span>{shown.length}</span></h2>
            {filtered || view.search ? (
              <button type="button" className="cab-link" onClick={() => setView(blank)}><X size={15} />Clear</button>
            ) : (
              <label className="cab-order">
                <ArrowUpDown size={16} />{sorts[order]}
                <select aria-label="Sort medicines" value={order} onChange={event => setOrder(event.target.value as Order)}>
                  {Object.entries(sorts).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                </select>
              </label>
            )}
          </div>

          {shown.length === 0 ? (
            <section className="cab-empty cab-empty--small">
              <h2>{view.shelf === 'All' && active.length === 0 ? 'All your records are in history'
                : view.shelf === 'Review' && !view.search && !view.person ? 'No stock or date alerts'
                : 'No matching medicines'}</h2>
              <Button variant="secondary" onClick={() => setView(active.length ? blank : { ...blank, shelf: 'History' })}>
                {active.length ? 'Show all medicines' : 'Show history'}
              </Button>
            </section>
          ) : (
            <ul className="cab-list" aria-label="Medicine records">
              {shown.map(row => <PackRow key={row.id} item={row} api={api} onClick={() => choose(row.id)} />)}
            </ul>
          )}
        </>
      ))}
      {sheet?.type === 'filters' && <CabinetFilters items={items} people={people} view={view} order={order} close={() => setSheet(null)}
        apply={(next, sort) => { setView(next); setOrder(sort); setSheet(null) }} />}
      {sheet?.type === 'scan' && <CabinetScanner api={api} items={items} onOpen={choose} onClose={() => setSheet(null)}
        onCreate={barcode => setSheet({ type: 'edit', item: null, barcode })} />}
      {sheet?.type === 'edit' && <CabinetEditor api={api} people={people} original={sheet.item} barcode={sheet.barcode}
        onChanged={changed} onClose={() => setSheet(null)} onDeleted={() => choose(null)} onSaved={id => {
          if (!sheet.item) setView(blank)
          choose(id)
        }} />}
      {!sheet && item && <CabinetDetail key={item.id} api={api} item={item} onChanged={changed}
        onEdit={() => setSheet({ type: 'edit', item })} onClose={() => choose(null)} />}
      {!sheet && selected && !item && catalog.data && (
        <Dialog open title="Record no longer available" className="cab-panel" onClose={() => choose(null)}>
          <p>It may have been removed from another device.</p>
          <Button onClick={() => choose(null)}>Back to cabinet</Button>
        </Dialog>
      )}
    </div>
  )
}

function CabinetOverview({ items, shelf, onSelect }: { items: MedicineItem[]; shelf: Shelf; onSelect: (value: Shelf) => void }) {
  const count = items.filter(needsMedicineReview).length
  const past = items.filter(item => item.status !== 'Finished' && item.expiryState === 'Expired').length
  const soon = items.filter(item => item.status !== 'Finished' && item.expiryState === 'Soon').length
  const low = items.filter(item => item.status === 'Low').length
  const finished = items.filter(item => item.status === 'Finished').length
  const missing = items.filter(item => item.status !== 'Finished' && !item.effectiveExpiryDate).length
  const target = count ? 'Review' : missing ? 'NoDate' : 'All'
  const selected = target !== 'All' && target === shelf
  const summary = [past && past + ' past date', soon && soon + ' due soon', low && low + ' low', finished && finished + ' finished'].filter(Boolean).join(' · ')
  const heading = count ? count + (count === 1 ? ' pack to review' : ' packs to review')
    : missing ? missing + (missing === 1 ? ' date missing' : ' dates missing') : items.length ? 'Nothing due soon' : 'No active packs'
  return (
    <section className="cab-overview">
      <div>
        <h2>{heading}</h2>
        <p>{summary || (missing ? 'Add dates to see what’s coming up.' : items.length ? 'No low stock or dates in the next 30 days.' : 'Restore a record from history or add a new one.')}</p>
        {target !== 'All' && <button type="button" className="cab-link" aria-pressed={selected}
          onClick={() => onSelect(selected ? 'All' : target)}>
          {selected ? 'Show all' : count ? (count === 1 ? 'Review pack' : 'Review packs') : 'See missing dates'}<ArrowRight size={17} />
        </button>}
      </div>
      <CabinetArt />
    </section>
  )
}

function PackRow({ item, api, onClick }: { item: MedicineItem; api: CabinetApi; onClick: () => void }) {
  return (
    <li>
      <button className="cab-pack" type="button" onClick={onClick}>
        <PackPhoto source={item.photoUrl} api={api} />
        <span className="cab-identity">
          <strong>{item.name}</strong>
          {item.strengthOrForm && <span>{item.strengthOrForm}</span>}
          {item.storageLocation && <span className="cab-location"><MapPin size={14} />{item.storageLocation}</span>}
        </span>
        <span className="cab-note">
          <span className={'cab-stock cab-stock--' + item.status}>{getMedicineStatusLabel(item.status)}</span>
          <PackDate item={item} />
        </span>
        <ChevronRight className="cab-chevron" aria-hidden="true" size={18} />
      </button>
    </li>
  )
}

function CabinetFilters({ items, people, view, order, close, apply }: {
  items: MedicineItem[]; people: string[]; view: typeof blank; order: Order; close: () => void; apply: (next: typeof blank, order: Order) => void
}) {
  const [next, setNext] = useState(view)
  const [sort, setSort] = useState(order)
  const total = shelfItems(items, next.shelf, next.search, next.person, sort).length
  return (
    <Dialog open title="Filter cabinet" className="cab-panel" onClose={close}>
      <div className="cab-stack">
        <div className="cab-options" role="group" aria-label="Show medicines">
          {Object.entries(filters).map(([value, label]) => {
            const amount = shelfItems(items, value as Shelf, next.search, next.person, sort).length
            return (
              <button type="button" key={value} aria-pressed={next.shelf === value}
                onClick={() => setNext({ ...next, shelf: value as Shelf })}>
                {label}<span>{amount}</span>
              </button>
            )
          })}
        </div>
        <label className="cab-field">For
          <select value={next.person} onChange={event => setNext({ ...next, person: event.target.value })}>
            <option value="">All people</option>
            {shelfItems(items, next.shelf, '', 'Kids', sort).length > 0 && <option>Kids</option>}
            {people.map(name => <option key={name} value={name}>{name === 'Everyone' ? 'General or unspecified' : name}</option>)}
          </select>
        </label>
        <label className="cab-field">Sort by
          <select value={sort} onChange={event => setSort(event.target.value as Order)}>
            {Object.entries(sorts).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
        <div className="cab-actions">
          <Button variant="ghost" onClick={() => apply(blank, 'priority')}>Reset</Button>
          <Button icon={<Check size={18} />} onClick={() => apply(next, sort)}>Show {total} {total === 1 ? 'record' : 'records'}</Button>
        </div>
      </div>
    </Dialog>
  )
}
