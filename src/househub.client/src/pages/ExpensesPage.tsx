import { useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useMemo, useState } from 'react'
import { CircleAlert, LockKeyhole, Plus, ReceiptText, RefreshCw, Trash2, WalletCards } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Drawer } from '../components/overlays/Drawer'
import { useToast } from '../components/feedback/ToastProvider'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import type { Expense } from '../lib/expenses-prototype'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import './ShowcasePages.css'
import '../styles/expenses-page.css'

const categories = ['Groceries', 'Kids', 'Eating out', 'Health', 'Home', 'Other']

interface ExpenseDraft {
  description: string
  amount: string
  date: string
  paidBy: string
  category: string
}

export function ExpensesPage() {
  const parentMode = useParentMode()
  const { showToast } = useToast()
  const expenses = useSharedHouseholdState<Expense[]>('expenses', [])
  const location = useLocation()
  const navigate = useNavigate()
  const [drawerOpen, setDrawerOpen] = useState(() => parentMode.active && location.state?.create === true)
  useEffect(() => {
    if (location.state?.create) void navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate])
  useEffect(() => {
    if (!parentMode.active) setDrawerOpen(false)
  }, [parentMode.active])
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [currencyCode, setCurrencyCode] = useState('EUR')
  const [draft, setDraft] = useState<ExpenseDraft>(createEmptyDraft)
  const [pendingAction, setPendingAction] = useState<'add' | 'remove' | null>(null)

  const currencyCodes = [...new Set(['EUR', ...expenses.value.map((expense) => expense.currencyCode ?? 'EUR')])]
  const allRows = useMemo(() => expenses.value
    .filter((expense) => (expense.currencyCode ?? 'EUR') === currencyCode
      && (categoryFilter === 'all' || normaliseCategory(expense.category) === categoryFilter))
    .sort((left, right) => right.date.localeCompare(left.date)), [categoryFilter, currencyCode, expenses.value])
  const currentMonthKey = localDate().slice(0, 7)
  const currentMonthExpenses = allRows.filter((expense) => expense.date.startsWith(currentMonthKey))
  const total = currentMonthExpenses.reduce((sum, expense) => sum + expense.amount, 0)
  const categoriesSummary = categories.map((category) => ({
    category,
    total: currentMonthExpenses.filter((expense) => normaliseCategory(expense.category) === category)
      .reduce((sum, expense) => sum + expense.amount, 0),
  })).filter((item) => item.total > 0).sort((left, right) => right.total - left.total)
  const maxCategory = Math.max(...categoriesSummary.map((item) => item.total), 1)
  const busy = expenses.saving || pendingAction !== null
  const formatCurrency = (value: number) => new Intl.NumberFormat('en-GB', {
    style: 'currency', currency: currencyCode,
  }).format(value)

  // The shared-state hook is optimistic. Only announce success after persistence completes.
  useEffect(() => {
    if (!pendingAction || expenses.saving) return
    if (expenses.saveError) {
      showToast('The expense change could not be saved. Please try again.', 'error')
    } else if (pendingAction === 'add') {
      setDrawerOpen(false)
      showToast('Expense saved in House Hub.', 'success')
    } else {
      showToast('Expense removed.', 'success')
    }
    setPendingAction(null)
  }, [expenses.saving, expenses.saveError, pendingAction, showToast])

  const requireParentMode = () => {
    if (parentMode.active) return true
    parentMode.openUnlock()
    showToast('Unlock Parent Mode to change shared expenses.', 'info')
    return false
  }

  const beginAdd = () => parentMode.openProtected(() => {
    setDraft(createEmptyDraft())
    setDrawerOpen(true)
  })

  const saveExpense = (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || expenses.loading || expenses.error || !requireParentMode()) return
    const amount = Number(draft.amount)
    if (!draft.description.trim() || !Number.isFinite(amount) || amount <= 0 || !draft.date) return
    const expense: Expense = {
      id: crypto.randomUUID(),
      description: draft.description.trim(),
      amount,
      paidBy: draft.paidBy.trim() || 'Household',
      category: draft.category,
      date: draft.date,
      currencyCode,
    }
    setPendingAction('add')
    expenses.setValue((current) => [expense, ...current])
  }

  const removeExpense = (expense: Expense) => {
    if (busy || expenses.loading || expenses.error || !requireParentMode()) return
    if (!window.confirm(`Delete the expense "${expense.description}"?`)) return
    setPendingAction('remove')
    expenses.setValue((current) => current.filter((item) => item.id !== expense.id))
  }

  return (
    <div className="page showcase-page expenses-page">
      <header className="showcase-heading">
        <div>
          <p className="eyebrow">Shared spending</p>
          <h1>Expenses<span className="heading-dot">.</span></h1>
          <p>Record household spending and see where this month's money went.</p>
        </div>
        <Button icon={<ReceiptText size={18} />} onClick={beginAdd} disabled={busy || expenses.loading || Boolean(expenses.error)}>Add expense</Button>
      </header>
      <div className={`expenses-source-banner expenses-source-banner--${expenses.error || expenses.saveError ? 'unavailable' : 'local'}`} role="status">
        <WalletCards size={20} />
        <div>
          <strong>{expenses.loading ? 'Loading expenses' : expenses.saving ? 'Saving changes…' : expenses.error || expenses.saveError ? 'Expenses need attention' : 'House Hub shared expenses'}</strong>
          <span>{expenses.error?.message ?? expenses.saveError?.message ?? 'Saved on your household server and shared across your devices.'}</span>
        </div>
        <button type="button" onClick={() => void expenses.refresh()} disabled={busy} aria-label="Refresh expenses"><RefreshCw size={16} /></button>
      </div>
      <section className="stat-strip" aria-label="Expense summary">
        <div><small>This month · {currencyCode}</small><strong>{formatCurrency(total)}</strong></div>
        <div><small>Transactions this month</small><strong>{currentMonthExpenses.length}</strong></div>
        <div><small>Transactions shown</small><strong>{allRows.length}</strong></div>
        <div><small>Categories this month</small><strong>{categoriesSummary.length}</strong></div>
      </section>
      <div className="records-split">
        <section className="record-panel">
          <header className="expenses-record-header">
            <h2>Recent transactions</h2>
            <label><span className="sr-only">Currency</span><select value={currencyCode} onChange={(event) => setCurrencyCode(event.target.value)}>{currencyCodes.map((code) => <option key={code}>{code}</option>)}</select></label>
            <label><span className="sr-only">Filter by category</span><select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}><option value="all">All categories</option>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
          </header>
          {allRows.map((expense) => (
            <article className="record-row expenses-record-row" key={expense.id}>
              <div><strong>{expense.description}</strong><small>{expense.paidBy} · {expense.category}</small></div>
              <time dateTime={expense.date}>{new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(`${expense.date}T12:00:00`))}</time>
              <div className="expenses-record-amount">
                <b>{formatCurrency(expense.amount)}</b>
                <div className="expenses-record-source"><button type="button" onClick={() => removeExpense(expense)} disabled={busy || Boolean(expenses.error)} aria-label={`Delete ${expense.description}`}><Trash2 size={16} /></button></div>
              </div>
            </article>
          ))}
          {!allRows.length && !expenses.loading && !expenses.error && (
            <div className="expenses-empty"><WalletCards size={28} /><strong>{expenses.value.length ? 'No matching expenses' : 'No expenses yet'}</strong><span>{expenses.value.length ? 'Choose another category or currency to see more transactions.' : 'Add your first household expense to get started.'}</span></div>
          )}
        </section>
        <aside className="record-panel">
          <header><h2>This month by category</h2></header>
          <div className="category-bars">
            {categoriesSummary.map((item) => (
              <div className="category-bar" key={item.category}><div><span>{item.category}</span><strong>{formatCurrency(item.total)}</strong></div><div className="category-bar__track"><i style={{ width: `${item.total / maxCategory * 100}%` }} /></div></div>
            ))}
            {!categoriesSummary.length && <p className="expenses-category-empty">Category totals will appear here.</p>}
          </div>
        </aside>
      </div>
      <Drawer open={drawerOpen && parentMode.active} onClose={() => { if (!busy) setDrawerOpen(false) }} title="Add an expense" eyebrow="Household spending" className="expenses-drawer quick-entry-sheet" bodyClassName="quick-entry-sheet__body">
        <form className="stack" onSubmit={saveExpense}>
          <label className="field"><span>What was it?</span><input autoFocus required maxLength={200} disabled={busy} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="e.g. Weekly supermarket shop" /></label>
          <label className="field"><span>Amount ({currencyCode})</span><input type="number" inputMode="decimal" min="0.01" step="0.01" required disabled={busy} value={draft.amount} onChange={(event) => setDraft({ ...draft, amount: event.target.value })} placeholder="0.00" /></label>
          <div className="form-grid form-grid--2">
            <label className="field"><span>Paid by</span><input maxLength={100} disabled={busy} value={draft.paidBy} onChange={(event) => setDraft({ ...draft, paidBy: event.target.value })} placeholder="Household member" /></label>
            <label className="field"><span>Category</span><select disabled={busy} value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })}>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
          </div>
          <label className="field"><span>Date</span><input type="date" required disabled={busy} value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></label>
          {expenses.saveError && <div className="expenses-save-error" role="alert"><CircleAlert size={17} /><div><strong>Not saved</strong><span>{expenses.saveError.message}</span></div></div>}
          <p className="form-hint"><LockKeyhole size={13} /> Only parents can change shared expenses.</p>
          <div className="expenses-drawer-actions"><Button type="submit" icon={<Plus size={18} />} busy={busy} disabled={!draft.description.trim() || !Number.isFinite(Number(draft.amount)) || Number(draft.amount) <= 0 || !draft.date || expenses.loading || Boolean(expenses.error)}>Save in House Hub</Button></div>
        </form>
      </Drawer>
    </div>
  )
}

function createEmptyDraft(): ExpenseDraft {
  return { description: '', amount: '', date: localDate(), paidBy: '', category: 'Groceries' }
}

function localDate() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function normaliseCategory(value: string) {
  return categories.find((category) => value.toLocaleLowerCase().includes(category.toLocaleLowerCase())) ?? 'Other'
}
