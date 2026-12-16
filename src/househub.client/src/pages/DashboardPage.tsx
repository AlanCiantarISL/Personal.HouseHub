import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import {
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronRight,
  CircleAlert,
  Minus,
  PackageOpen,
  Plus,
  ReceiptText,
  RefreshCw,
  ShoppingBasket,
  SlidersHorizontal,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { apiRequest } from '../api/client'
import type {
  AttentionItem,
  CalendarSummary,
  DashboardSnapshot,
  FamilyMemberSummary,
  GoogleCalendarStatus,
} from '../api/types'
import { Button } from '../components/ui/Button'
import { Drawer } from '../components/overlays/Drawer'
import { useToast } from '../components/feedback/ToastProvider'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import { HomeAssistantQuickMenu } from '../features/home-assistant/HomeAssistantQuickMenu'
import { buildDashboardAgendaRows, type DashboardAgendaDay } from '../lib/dashboard-agenda'
import { formatEventTime, getInitials } from '../lib/format'
import { getInventoryCategories, type InventoryPrototypeState } from '../lib/inventory-prototype'
import { addShoppingProduct, type ShoppingProductDraft } from '../lib/shopping-add'
import { InventoryShoppingAdd } from '../features/shopping/InventoryShoppingAdd'
import type { Expense } from '../lib/expenses-prototype'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'

const quickActions = [
  { id: 'add-event', label: 'Add event', icon: CalendarPlus, tone: 'red', destination: '/calendar', protected: true },
  { id: 'add-grocery', label: 'Add grocery', icon: ShoppingBasket, tone: 'green', destination: '/inventory', protected: false },
  { id: 'log-expense', label: 'Add expense', icon: ReceiptText, tone: 'blue', destination: '/expenses', protected: true },
  { id: 'home-controls', label: 'Quick action', icon: SlidersHorizontal, tone: 'yellow', destination: null, protected: true },
] as const

type DashboardAction = (typeof quickActions)[number]
type QuickAction = Exclude<DashboardAction, { id: 'home-controls' }>
type RightPanel = 'kitchen' | 'attention'
const kitchenItemNames = ['Milk', 'Chocolate milk', 'Bread', 'Eggs', 'Butter', 'Bananas', 'Coffee']
const emptyInventoryState = (): InventoryPrototypeState => ({ items: [], shopping: [] })
const emptyExpenses = (): Expense[] => []

export function DashboardPage() {
  const inventory = useSharedHouseholdState<InventoryPrototypeState>('inventory', emptyInventoryState)
  const expenses = useSharedHouseholdState<Expense[]>('expenses', emptyExpenses)
  const dashboard = useQuery({
    queryKey: ['dashboard', 'today'],
    queryFn: () => apiRequest<DashboardSnapshot>('/api/dashboard/today'),
    refetchInterval: 60_000,
  })
  const [activeAction, setActiveAction] = useState<QuickAction | null>(null)
  const [homeControlsOpen, setHomeControlsOpen] = useState(false)
  const [rightPanel, setRightPanel] = useState<RightPanel>('kitchen')
  const parentMode = useParentMode()
  const { showToast } = useToast()

  if (dashboard.isLoading || inventory.loading || expenses.loading) return <DashboardSkeleton />
  if (dashboard.isError || !dashboard.data || inventory.error || expenses.error) {
    return <DashboardError retry={() => {
      void dashboard.refetch()
      void inventory.refresh()
      void expenses.refresh()
    }} />
  }

  const data = dashboard.data
  const inventoryState = inventory.value
  const attention = mergeAttention(
    data.needsAttention,
    createLocalAttention(inventoryState),
  )
  const displayDate = parseDashboardDate(data.date)
  const chooseAction = (action: DashboardAction) => {
    if (action.protected && !parentMode.active) {
      showToast(`${action.label} is protected. Unlock Parent Mode, then choose it again.`, 'info')
      parentMode.openUnlock()
      return
    }

    if (action.id === 'home-controls') {
      setHomeControlsOpen(true)
      return
    }

    setActiveAction(action)
  }

  const changeInventoryQuantity = (itemId: string, delta: number) => {
    inventory.setValue((current) => ({
      ...current,
      items: current.items.map((item) => item.id === itemId ? { ...item, quantity: Math.max(0, item.quantity + delta) } : item),
    }))
  }

  return (
    <div className="page merged-dashboard">
      <header className="dashboard-overview">
        <div className="dashboard-date">
          <span className="dashboard-kicker">Home · at a glance</span>
          <h1>{displayDate.toLocaleDateString('en-GB', { weekday: 'long' })}</h1>
          <div className="dashboard-date__detail">
            <strong>{displayDate.getDate()}</strong>
            <span>{displayDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</span>
          </div>
        </div>

        <div className="dashboard-action-strip">
          <div className="dashboard-action-group" aria-label="Quick actions">
            {quickActions.map((action) => {
              const Icon = action.icon
              return (
                <motion.button
                  key={action.id}
                  className={`dashboard-action dashboard-action--${action.tone}`}
                  onClick={() => chooseAction(action)}
                  whileTap={{ scale: 0.975 }}
                >
                  <span><Icon size={32} strokeWidth={1.8} /></span>
                  <strong>{action.label}</strong>
                </motion.button>
              )
            })}
          </div>
        </div>
      </header>

      <section className="glance-board" aria-label="Family dashboard">
        <FamilySchedulePanel
          today={data.today}
          tomorrow={data.tomorrow}
          family={data.familyMembers}
        />
        <ContextPanel
          active={rightPanel}
          onChange={setRightPanel}
          inventory={inventoryState}
          onQuantityChange={changeInventoryQuantity}
          attention={attention}
        />
      </section>

      <AttentionRail items={attention} />
      {inventory.saveError && <p role="alert">The shopping change could not be saved. Check your connection and add the item again.</p>}
      <QuickActionDrawer
        action={activeAction}
        inventory={inventoryState}
        onClose={() => setActiveAction(null)}
        onSaveGrocery={(draft) => inventory.setValue((current) => addShoppingProduct(current, draft))}
        onSaveExpense={(expense) => expenses.setValue((current) => [expense, ...current])}
      />
      <HomeAssistantQuickMenu open={homeControlsOpen} onClose={() => setHomeControlsOpen(false)} />
    </div>
  )
}

function FamilySchedulePanel({
  today,
  tomorrow,
  family,
}: {
  today: CalendarSummary
  tomorrow: CalendarSummary
  family: FamilyMemberSummary[]
}) {
  const rows = buildDashboardAgendaRows(family, today.events, tomorrow.events)
  const todayHiddenEventCount = Math.max(
    today.additionalEventCount,
    rows.reduce((total, row) => total + row.today.hiddenEventCount, 0),
  )
  const tomorrowHiddenEventCount = Math.max(
    tomorrow.additionalEventCount,
    rows.reduce((total, row) => total + row.tomorrow.hiddenEventCount, 0),
  )
  const hasConnectedCalendar = today.state === 'Connected' || tomorrow.state === 'Connected'
  const calendarNeedsAttention = today.state === 'Unavailable' || tomorrow.state === 'Unavailable'

  return (
    <article className="glance-panel family-schedule-panel">
      <header className="family-schedule-header">
        <div className="family-schedule-header__identity">
          <CalendarDays size={18} />
          <h2>Family</h2>
        </div>
        <div className="family-schedule-header__day">
          <strong>Today</strong>
        </div>
        <div className="family-schedule-header__day">
          <strong>Tomorrow</strong>
        </div>
      </header>

      {!hasConnectedCalendar || rows.length === 0 ? (
        <PanelEmpty
          icon={<CalendarPlus size={23} />}
          title={calendarNeedsAttention ? 'Calendar connection needs attention' : hasConnectedCalendar ? 'No events scheduled' : 'Calendar ready to connect'}
          message={calendarNeedsAttention
            ? today.message ?? tomorrow.message ?? 'Google Calendar could not refresh. Reconnect it from Settings.'
            : hasConnectedCalendar
              ? 'Your connected family calendars have no events for today or tomorrow.'
              : today.message ?? tomorrow.message ?? 'Configure family members and Google Calendar in Settings.'}
        />
      ) : (
        <div className="family-schedule-list">
          {rows.map((row, index) => (
            <SharedFamilyAgendaRow
              key={row.person.id}
              person={row.person}
              today={row.today}
              tomorrow={row.tomorrow}
              todayCalendar={today}
              tomorrowCalendar={tomorrow}
              index={index}
            />
          ))}
        </div>
      )}

      {hasConnectedCalendar && rows.length > 0 && (
        <footer className="family-schedule-footer">
          <span>Calendar</span>
          <CalendarFooterLink
            calendar={today}
            hiddenEventCount={todayHiddenEventCount}
            day="today"
          />
          <CalendarFooterLink
            calendar={tomorrow}
            hiddenEventCount={tomorrowHiddenEventCount}
            day="tomorrow"
          />
        </footer>
      )}
    </article>
  )
}

function SharedFamilyAgendaRow({
  person,
  today,
  tomorrow,
  todayCalendar,
  tomorrowCalendar,
  index,
}: {
  person: FamilyMemberSummary
  today: DashboardAgendaDay
  tomorrow: DashboardAgendaDay
  todayCalendar: CalendarSummary
  tomorrowCalendar: CalendarSummary
  index: number
}) {
  return (
    <motion.div
      className="family-schedule-row"
      initial={{ opacity: 0, x: -6 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.04 }}
    >
      <div className="family-schedule-identity">
        <PersonAvatar person={person} />
        <strong title={person.name}>{person.name}</strong>
      </div>
      <FamilyScheduleCell
        day="today"
        personName={person.name}
        agenda={today}
        calendar={todayCalendar}
      />
      <FamilyScheduleCell
        day="tomorrow"
        personName={person.name}
        agenda={tomorrow}
        calendar={tomorrowCalendar}
      />
    </motion.div>
  )
}

function FamilyScheduleCell({
  day,
  personName,
  agenda,
  calendar,
}: {
  day: 'today' | 'tomorrow'
  personName: string
  agenda: DashboardAgendaDay
  calendar: CalendarSummary
}) {
  const preparationNote = agenda.visibleEvents.find((event) => event.description?.trim())?.description
  const calendarDestination = `/calendar?${day === 'tomorrow' ? 'day=tomorrow&' : ''}person=${encodeURIComponent(personName)}`

  return (
    <div className="family-schedule-cell">
      <span className="family-schedule-cell__day">{day === 'today' ? 'Today' : 'Tomorrow'}</span>
      {calendar.state !== 'Connected' ? (
        <p className="family-schedule-cell__empty" title={calendar.message ?? undefined}>Unavailable</p>
      ) : agenda.visibleEvents.length === 0 ? (
        <p className="family-schedule-cell__empty">No events</p>
      ) : (
        <>
          <div className="family-schedule-cell__events">
            {agenda.visibleEvents.map((event) => (
              <div className="family-agenda-event" key={event.id}>
                <span className="family-agenda-event__time">{event.isAllDay ? 'All day' : formatEventTime(event.startsAt)}</span>
                <span className="family-agenda-event__title" title={event.title}>{event.title}</span>
              </div>
            ))}
            {agenda.hiddenEventCount > 0 && (
              <Link className="family-agenda-row__more" to={calendarDestination}>
                +{agenda.hiddenEventCount} later
              </Link>
            )}
          </div>
          {preparationNote && (
            <small className="family-schedule-cell__note" title={preparationNote}>
              <CircleAlert size={12} />
              {preparationNote}
            </small>
          )}
        </>
      )}
    </div>
  )
}

function CalendarFooterLink({
  calendar,
  hiddenEventCount,
  day,
}: {
  calendar: CalendarSummary
  hiddenEventCount: number
  day: 'today' | 'tomorrow'
}) {
  if (calendar.state !== 'Connected') {
    return <span className="family-schedule-footer__unavailable">Unavailable</span>
  }

  return (
    <Link to={day === 'tomorrow' ? '/calendar?day=tomorrow' : '/calendar'}>
      {hiddenEventCount > 0
        ? `+${hiddenEventCount} ${day === 'today' ? 'later today' : 'more tomorrow'}`
        : day === 'today' ? 'View today' : 'View tomorrow'}
      <ArrowRight size={14} />
    </Link>
  )
}

function PersonAvatar({ person }: { person: FamilyMemberSummary }) {
  return (
    <span className="glance-avatar" style={{ '--person-colour': person.colour } as React.CSSProperties}>
      {person.avatarUrl
        ? <img src={person.avatarUrl} alt="" />
        : <span>{getInitials(person.name)}</span>}
    </span>
  )
}

function ContextPanel({
  active,
  onChange,
  inventory,
  onQuantityChange,
  attention,
}: {
  active: RightPanel
  onChange: (panel: RightPanel) => void
  inventory: InventoryPrototypeState
  onQuantityChange: (itemId: string, delta: number) => void
  attention: AttentionItem[]
}) {
  const kitchenItems = getKitchenItems(inventory)
  const lowCount = kitchenItems.filter((item) => item.quantity <= item.lowAt).length
  return (
    <article className="glance-panel context-panel">
      <div className="context-tabs" role="tablist" aria-label="Dashboard context">
        <button className={active === 'kitchen' ? 'context-tab--active' : ''} onClick={() => onChange('kitchen')} role="tab">
          Kitchen check
          {lowCount > 0 && <span>{lowCount}</span>}
        </button>
        <button className={active === 'attention' ? 'context-tab--active' : ''} onClick={() => onChange('attention')} role="tab">
          Needs attention
          {attention.length > 0 && <span>{attention.length}</span>}
        </button>
      </div>
      {active === 'kitchen'
        ? <KitchenList inventory={inventory} onQuantityChange={onQuantityChange} />
        : <AttentionList items={attention} />}
    </article>
  )
}

function KitchenList({ inventory, onQuantityChange }: { inventory: InventoryPrototypeState; onQuantityChange: (itemId: string, delta: number) => void }) {
  const items = getKitchenItems(inventory)
  if (items.length === 0) {
    return (
      <div className="kitchen-list">
        <PanelEmpty icon={<PackageOpen size={23} />} title="No kitchen stock yet" message="Add the first items in Inventory and the useful everyday ones will appear here." />
        <Link className="glance-panel__footer" to="/inventory">Open inventory <ArrowRight size={14} /></Link>
      </div>
    )
  }

  return (
    <div className="kitchen-list">
      {items.map((item) => (
        <div className={`kitchen-row ${item.quantity <= item.lowAt ? 'kitchen-row--low' : ''}`} key={item.id}>
          <span className="kitchen-row__image">
            {item.photoUrl ? <img src={item.photoUrl} alt="" /> : item.emoji ? <span aria-hidden="true">{item.emoji}</span> : <PackageOpen size={17} />}
          </span>
          <span className="kitchen-row__name"><strong>{item.name}</strong>{item.quantity <= item.lowAt && <small>{item.quantity === 0 ? 'Finished' : 'Low'}</small>}</span>
          <div className="quantity-stepper" aria-label={`${item.name} quantity`}>
            <button onClick={() => onQuantityChange(item.id, -1)} disabled={item.quantity === 0} aria-label={`Reduce ${item.name}`}><Minus size={13} /></button>
            <strong>{item.quantity}</strong>
            <button onClick={() => onQuantityChange(item.id, 1)} aria-label={`Increase ${item.name}`}><Plus size={13} /></button>
          </div>
        </div>
      ))}
      <Link className="glance-panel__footer" to="/inventory">Open inventory <ArrowRight size={14} /></Link>
    </div>
  )
}

function getKitchenItems(inventory: InventoryPrototypeState) {
  return kitchenItemNames.flatMap((name) => (
    inventory.items.find((item) => item.name.localeCompare(name, 'en-GB', { sensitivity: 'base' }) === 0) ?? []
  ))
}

function AttentionList({ items }: { items: AttentionItem[] }) {
  if (items.length === 0) {
    return <PanelEmpty icon={<Check size={23} />} title="Nothing needs attention" message="Relevant items will appear here when a module has something timely to say." />
  }

  return (
    <div className="compact-attention-list">
      {items.slice(0, 5).map((item) => (
        <Link key={item.id} to={item.destination ?? '/'} className={`compact-attention compact-attention--${item.severity}`}>
          <CircleAlert size={16} />
          <span><strong>{item.title}</strong><small>{item.detail}</small></span>
          <ChevronRight size={15} />
        </Link>
      ))}
    </div>
  )
}

function AttentionRail({ items }: { items: AttentionItem[] }) {
  if (items.length === 0) return null
  return (
    <section className="attention-rail" aria-label="Important household reminders">
      {items.slice(0, 4).map((item) => (
        <Link key={item.id} to={item.destination ?? '/'} className={`attention-rail__item attention-rail__item--${item.severity}`}>
          <span>{item.kind}</span>
          <strong>{item.title}</strong>
          <ChevronRight size={15} />
        </Link>
      ))}
    </section>
  )
}

function PanelEmpty({ icon, title, message }: { icon: React.ReactNode; title: string; message: string }) {
  return (
    <div className="panel-empty">
      <span>{icon}</span>
      <strong>{title}</strong>
      <p>{message}</p>
      <Link to="/settings">Open settings <ChevronRight size={14} /></Link>
    </div>
  )
}

function QuickActionDrawer({
  action,
  inventory,
  onClose,
  onSaveGrocery,
  onSaveExpense,
}: {
  action: QuickAction | null
  inventory: InventoryPrototypeState
  onClose: () => void
  onSaveGrocery: (draft: ShoppingProductDraft) => void
  onSaveExpense: (expense: Expense) => void
}) {
  const { showToast } = useToast()
  const navigate = useNavigate()
  const parentMode = useParentMode()
  const queryClient = useQueryClient()
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [time, setTime] = useState('09:00')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('Groceries')
  const [calendarSourceId, setCalendarSourceId] = useState('')
  const [saving, setSaving] = useState(false)
  const nextFieldRef = useRef<HTMLInputElement>(null)
  const calendarConnection = useQuery({
    queryKey: ['integrations', 'google-calendar'],
    queryFn: () => apiRequest<GoogleCalendarStatus>('/api/integrations/google-calendar/status'),
    enabled: action?.id === 'add-event',
  })
  const writableCalendars = calendarConnection.data?.calendars.filter(
    (source) => source.enabled && (source.accessRole === 'owner' || source.accessRole === 'writer'),
  ) ?? []

  useEffect(() => {
    setTitle('')
    setAmount('')
    setCategory('Groceries')
    setCalendarSourceId('')
  }, [action?.id])

  useEffect(() => {
    const firstCalendar = writableCalendars[0]
    if (action?.id !== 'add-event' || calendarSourceId || !firstCalendar) return
    setCalendarSourceId(String(writableCalendars.find((calendar) => calendar.isPrimary)?.id ?? firstCalendar.id))
  }, [action?.id, calendarSourceId, writableCalendars])

  if (!action) return null
  const Icon = action.icon

  const continueToModule = () => {
    onClose()
    navigate(action.destination)
  }

  const saveNow = async () => {
    if (!title.trim()) return
    const parsedAmount = Number(amount)
    if (action.id === 'log-expense' && (!Number.isFinite(parsedAmount) || parsedAmount <= 0)) return
    if (action.id === 'add-grocery') {
      return
    }

    if (action.id === 'log-expense') {
      onSaveExpense({ id: crypto.randomUUID(), description: title.trim(), amount: parsedAmount, paidBy: 'Alan', category, date })
      showToast(`${title.trim()} saved to shared expenses.`, 'success')
      onClose()
      return
    }

    const selectedCalendar = writableCalendars.find((calendar) => String(calendar.id) === calendarSourceId)
      ?? writableCalendars[0]
    if (!selectedCalendar) {
      showToast('Choose a writable Google calendar in Settings first.', 'error')
      return
    }

    setSaving(true)
    try {
      await apiRequest('/api/calendar/events', {
        method: 'POST',
        parentModeToken: parentMode.token,
        body: JSON.stringify({
          calendarSourceId: selectedCalendar.id,
          title: title.trim(),
          date,
          time,
          durationMinutes: 60,
          isAllDay: false,
          description: null,
          location: null,
        }),
      })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['calendar'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
      showToast(`${title.trim()} added to Google Calendar.`, 'success')
      onClose()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The event could not be saved.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const parsedAmount = Number(amount)
  const hasValidAmount = Number.isFinite(parsedAmount) && parsedAmount > 0
  const primaryDisabled = !title.trim()
    || (action.id === 'log-expense' && !hasValidAmount)
    || (action.id === 'add-event' && writableCalendars.length === 0)
  const fieldLabel = action.id === 'add-grocery' ? 'Item' : action.id === 'log-expense' ? 'Description' : 'Event title'
  const fieldPlaceholder = action.id === 'add-grocery' ? 'e.g. Milk' : action.id === 'log-expense' ? 'e.g. Weekly supermarket shop' : 'e.g. Jamie swimming'
  const moduleName = action.id === 'add-grocery' ? 'Inventory' : action.id === 'log-expense' ? 'Expenses' : 'Calendar'

  return (
    <Drawer
      open={Boolean(action)}
      onClose={onClose}
      title={action.label}
      eyebrow="Quick entry"
      className="quick-entry-sheet"
      bodyClassName="quick-entry-sheet__body"
      keyboardAware
    >
      <div className="quick-entry-context">
        <span className={`quick-action__icon quick-action__icon--${action.tone}`}><Icon size={25} /></span>
        <p>{action.id === 'add-event' ? 'Add the essentials now, or continue for the full calendar form.' : `Add the essentials now, or continue to ${moduleName} for more detail.`}</p>
      </div>
      {action.id === 'add-grocery' ? <InventoryShoppingAdd items={inventory.items} categories={getInventoryCategories(inventory)} autoFocus onAdd={(draft) => {
        onSaveGrocery(draft)
        onClose()
      }} /> : <form className="quick-entry-form" onSubmit={(event) => { event.preventDefault(); void saveNow() }}>
        <div className={`quick-entry-fields quick-entry-fields--${action.id}`}>
          <label className="field quick-entry-fields__primary">
            <span>{fieldLabel}</span>
            <input
              autoFocus
              enterKeyHint="next"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                nextFieldRef.current?.focus()
              }}
              placeholder={fieldPlaceholder}
            />
          </label>
          {action.id === 'add-event' && <>
            <label className="field"><span>Date</span><input ref={nextFieldRef} type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
            <label className="field"><span>Time</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>
            {writableCalendars.length > 1 && (
              <label className="field quick-entry-fields__calendar">
                <span>Family calendar</span>
                <select value={calendarSourceId} onChange={(event) => setCalendarSourceId(event.target.value)}>
                  {writableCalendars.map((calendar) => (
                    <option key={calendar.id} value={calendar.id}>{calendar.familyMemberName} · {calendar.displayName}</option>
                  ))}
                </select>
              </label>
            )}
            {!calendarConnection.isLoading && writableCalendars.length === 0 && (
              <p className="quick-entry-form__error">No writable Google calendar is enabled. Continue to Calendar or Settings to reconnect it.</p>
            )}
          </>}
          {action.id === 'log-expense' && <><label className="field"><span>Amount (€)</span><input ref={nextFieldRef} inputMode="decimal" value={amount} onChange={(event) => { const nextAmount = event.target.value.replace(',', '.'); if (/^\d*(?:\.\d{0,2})?$/.test(nextAmount)) setAmount(nextAmount) }} /></label><label className="field"><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option>Groceries</option><option>Kids</option><option>Eating out</option><option>Health</option><option>Home</option><option>Other</option></select></label></>}
        </div>
        <div className="quick-entry-actions">
          <Button type="button" variant="secondary" onClick={continueToModule} icon={<ArrowRight size={18} />}>Continue to {moduleName}</Button>
          <Button type="submit" busy={saving} disabled={primaryDisabled} icon={<Plus size={18} />}>Save now</Button>
        </div>
      </form>}
    </Drawer>
  )
}

function createLocalAttention(inventory: InventoryPrototypeState): AttentionItem[] {
  const items: AttentionItem[] = []
  const lowInventory = inventory.items.filter((item) => item.quantity <= item.lowAt)
  const openShopping = inventory.shopping.filter((item) => !item.checked)

  if (lowInventory.length > 0) {
    items.push({
      id: 'local-inventory-low',
      kind: 'inventory',
      title: `${lowInventory.length} ${lowInventory.length === 1 ? 'item is' : 'items are'} running low`,
      detail: lowInventory.slice(0, 3).map((item) => item.name).join(', '),
      severity: 'warning',
      destination: '/inventory',
    })
  }
  if (openShopping.length > 0) {
    items.push({
      id: 'local-shopping-open',
      kind: 'shopping',
      title: `${openShopping.length} ${openShopping.length === 1 ? 'item' : 'items'} waiting to buy`,
      detail: 'From the shopping handoff shared through House Hub',
      severity: 'info',
      destination: '/inventory',
    })
  }
  return items
}

function mergeAttention(...groups: AttentionItem[][]): AttentionItem[] {
  const seen = new Set<string>()
  return groups
    .flat()
    .filter((item) => {
      if (seen.has(item.id)) return false
      seen.add(item.id)
      return true
    })
}

function parseDashboardDate(value: string) {
  return new Date(`${value}T12:00:00`)
}

function DashboardSkeleton() {
  return (
    <div className="page merged-dashboard" aria-busy="true">
      <div className="dashboard-overview">
        <div className="skeleton skeleton--heading" />
        <div className="skeleton skeleton--heading" />
      </div>
      <div className="merged-dashboard-skeleton">
        <div className="skeleton" /><div className="skeleton" /><div className="skeleton" />
      </div>
    </div>
  )
}

function DashboardError({ retry }: { retry: () => void }) {
  return (
    <div className="page centered-state">
      <CircleAlert size={38} />
      <h1>Home could not refresh</h1>
      <p>The local server may still be starting. Your household data has not been changed.</p>
      <Button onClick={retry} icon={<RefreshCw size={18} />}>Try again</Button>
    </div>
  )
}
