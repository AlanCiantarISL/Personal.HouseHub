import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarPlus, ChevronRight, CircleCheckBig, ClipboardList, CookingPot, HousePlug, PackageOpen, Plus, ReceiptText, RefreshCw, Wrench } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { apiRequest } from '../api/client'
import type { DashboardSnapshot, HouseholdSettings } from '../api/types'
import { useToast } from '../components/feedback/ToastProvider'
import { Drawer } from '../components/overlays/Drawer'
import { HomeAssistantQuickMenu } from '../features/home-assistant/HomeAssistantQuickMenu'
import { MarketBag, PantryShelf } from '../features/inventory/GroceryArt'
import { CabinetArt } from '../features/medicine/CabinetArt'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import { InventoryShoppingAdd } from '../features/shopping/InventoryShoppingAdd'
import { FamilyAgenda } from '../features/today/FamilyAgenda'
import { Harbour } from '../features/today/Harbour'
import { essentials, homeReminders, householdDate, type CabinetOverview } from '../features/today/home-day'
import { formatLongDate } from '../lib/format'
import { getInventoryCategories, type InventoryPrototypeState } from '../lib/inventory-prototype'
import { createEmptyLists, type HouseholdList } from '../lib/lists'
import { addShoppingProduct, type ShoppingProductDraft } from '../lib/shopping-add'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import '../styles/today.css'

const KitchenCheck = lazy(() => import('../features/today/KitchenCheck'))
const emptyStock = (): InventoryPrototypeState => ({ items: [], shopping: [] })

export function DashboardPage() {
  const inventory = useSharedHouseholdState<InventoryPrototypeState>('inventory', emptyStock)
  const lists = useSharedHouseholdState<HouseholdList[]>('lists', createEmptyLists)
  const schedule = useQuery({
    queryKey: ['dashboard', 'today'],
    queryFn: () => apiRequest<DashboardSnapshot>('/api/dashboard/today'),
    refetchInterval: 60_000, refetchOnWindowFocus: true,
  })
  const cabinet = useQuery({
    queryKey: ['cabinet-overview'],
    queryFn: () => apiRequest<CabinetOverview>('/api/medicines/summary'),
    refetchInterval: 60_000, refetchOnWindowFocus: true,
  })
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => apiRequest<HouseholdSettings>('/api/settings'), staleTime: 60_000 })
  const [now, setNow] = useState(() => new Date())
  const [kitchen, setKitchen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [controls, setControls] = useState(false)
  const parent = useParentMode()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { day, period, timeZone } = householdDate(now, settings.data?.timeZone)
  const { open, low, dates } = essentials(inventory.value, day)
  const todos = lists.value.reduce((sum, list) => sum + list.tasks.filter(task => !task.completed).length, 0)
  const reminders = homeReminders(schedule.data?.needsAttention ?? [], settings.data?.showChores !== false)

  useEffect(() => {
    const update = () => setNow(new Date())
    const timer = window.setInterval(update, 30_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  useEffect(() => {
    if (!parent.active) setControls(false)
  }, [parent.active])

  const addItem = async (draft: ShoppingProductDraft) => {
    let changed = false
    await inventory.saveValue(current => {
      const next = addShoppingProduct(current, draft)
      changed = current !== next
      return next
    })
    if (!changed) return false
    setAdding(false)
    showToast('Added to the shared shopping list.', 'success')
    return true
  }

  const create = (path: string) => parent.openProtected(() => navigate(path, { state: { create: true } }))
  const stockUnavailable = inventory.error ? 'Check connection' : inventory.loading ? 'Checking…' : ''
  const shoppingText = open.length ? open.length + ' to buy' : 'List clear'
  const stockText = !inventory.value.items.length ? 'Add products' : low.length ? low.length + ' running low' : dates.length ? dates.length + ' dates to check' : 'Stock looks good'
  const cabinetText = cabinet.isError ? 'Check connection' : !cabinet.data ? 'Checking…'
    : cabinet.data.reviewCount ? cabinet.data.reviewCount + ' to check'
    : cabinet.data.totalCount ? 'No alerts' : 'Set up cabinet'
  const weather = schedule.data?.weather

  return <div className="today">
    <header className={'today-banner today-banner--' + period}>
      <Harbour />
      <div className="today-intro">
        <time dateTime={day}>{formatLongDate(day)}</time>
        <h1>Good {period}<span>.</span></h1>
        {weather?.state === 'Connected' && weather.isLiveData && weather.temperatureC !== null && !schedule.isError &&
          <p>{Math.round(weather.temperatureC)}°C{weather.condition ? ' · ' + weather.condition : ''}</p>}
      </div>
    </header>

    <nav className="today-essentials" aria-label="Household essentials">
      <EssentialsLink to="/shopping" title="Shopping" detail={stockUnavailable || shoppingText}><MarketBag /></EssentialsLink>
      <EssentialsLink to="/inventory" title="Inventory" detail={stockUnavailable || stockText}><PantryShelf /></EssentialsLink>
      <EssentialsLink to={cabinet.data?.reviewCount ? '/medicine?filter=review' : '/medicine'} title="Medicine" detail={cabinetText}><CabinetArt /></EssentialsLink>
    </nav>

    <div className="today-quick" role="group" aria-label="Quick actions">
      <button onClick={() => setAdding(true)} aria-label="Add grocery" disabled={Boolean(stockUnavailable || inventory.saveError)}>
        <Plus size={21} /><span>Add item</span>
      </button>
      <button onClick={() => create('/calendar')} aria-label="Add event"><CalendarPlus size={19} /><span>Add event</span></button>
      <button onClick={() => create('/expenses')} aria-label="Add expense"><ReceiptText size={19} /><span>Expense</span></button>
      <button onClick={() => parent.openProtected(() => setControls(true))} aria-label="Home controls"><HousePlug size={20} /><span>Controls</span></button>
    </div>
    {(inventory.error || inventory.saveError) && <div className="today-error" role="alert">
      {inventory.saveError ? 'Addition not confirmed. Check the list before trying again.' : 'Shopping and stock could not refresh.'}
      <button onClick={() => void inventory.refresh()}><RefreshCw size={17} /> Check list</button>
    </div>}

    <div className="today-pair">
      <FamilyAgenda data={schedule.data} error={schedule.isError} now={now} timeZone={timeZone} retry={() => void schedule.refetch()} />
      <section className="today-panel" aria-label="Around the house">
        <div className="today-panel-head">
          <h2>Around the house</h2>
          {!stockUnavailable && inventory.value.items.length > 0 &&
            <button className="today-kitchen" type="button" aria-label="Kitchen check" onClick={() => setKitchen(true)}>
              <CookingPot size={17} /> Kitchen
            </button>}
        </div>
        <div className="today-reminders">
          <Reminder to="/lists" label="Shared lists" detail={lists.error ? 'Unavailable' : lists.loading ? 'Checking…' : todos ? todos + ' to do' : 'All clear'} icon={<ClipboardList />} />
          {!stockUnavailable && dates.length > 0 && <Reminder to="/inventory?filter=dates" label="Check dates" detail={dates.length + (dates.length === 1 ? ' product' : ' products')} icon={<PackageOpen />} />}
          {schedule.isError ? <small role="status">Reminders unavailable. Try again shortly.</small> : reminders.map(item => (
            <Reminder key={item.to} {...item} icon={item.to === '/upkeep' ? <Wrench /> : <CircleCheckBig />} />
          ))}
          {!reminders.some(item => item.to === '/upkeep') && <Reminder to="/upkeep" label="Upkeep" detail="See schedule" icon={<Wrench />} />}
          {reminders.length === 0 && dates.length === 0 &&
            <Reminder to="/kids" label="Kids" detail="Star Quest" icon={<CircleCheckBig />} />}
        </div>
      </section>
    </div>

    {kitchen && <Suspense fallback={<p role="status">Opening stock…</p>}><KitchenCheck close={() => setKitchen(false)} /></Suspense>}
    <Drawer open={adding} onClose={() => !inventory.saving && setAdding(false)} title="Add to shopping" eyebrow="Shared list" className="quick-entry-sheet">
      {inventory.saveError || inventory.error ? <div className="today-message" role="alert">
        <strong>Check the list before trying again</strong>
        <Link to="/shopping">Open shopping <ChevronRight size={17} /></Link>
      </div> : <InventoryShoppingAdd items={inventory.value.items} categories={getInventoryCategories(inventory.value)} autoFocus onAdd={addItem} disabled={inventory.saving} />}
    </Drawer>
    <HomeAssistantQuickMenu open={controls && parent.active} onClose={() => setControls(false)} />
  </div>
}

function EssentialsLink({ to, title, detail, children }: { to: string; title: string; detail: string; children: ReactNode }) {
  return <Link to={to} className={'today-tile today-tile--' + title.toLowerCase()}>
    <div className="today-tile-art">{children}</div>
    <div><strong>{title}</strong><span>{detail}</span></div>
    <ChevronRight className="today-tile-arrow" size={17} />
  </Link>
}

function Reminder({ to, label, detail, icon }: { to: string; label: string; detail: string; icon: ReactNode }) {
  return <Link to={to}><i aria-hidden="true">{icon}</i><strong>{label}</strong><span>{detail}</span><ChevronRight size={17} /></Link>
}
