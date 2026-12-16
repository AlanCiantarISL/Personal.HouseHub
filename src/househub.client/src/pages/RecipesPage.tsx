import { useMemo, useState } from 'react'
import { Clock3, Pencil, Plus, Search, ShoppingBasket, Trash2, UtensilsCrossed } from 'lucide-react'
import { Button } from '../components/ui/Button'
import { Drawer } from '../components/overlays/Drawer'
import { useToast } from '../components/feedback/ToastProvider'
import { useParentMode } from '../features/parent-mode/ParentModeContext'
import type { InventoryPrototypeState } from '../lib/inventory-prototype'
import { useSharedHouseholdState } from '../lib/use-shared-household-state'
import './ShowcasePages.css'

interface Recipe {
  id: string
  name: string
  category: string
  minutes: number
  missing: string[]
  colour: string
  ingredients?: string[]
  instructions?: string
}

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function RecipesPage() {
  const { showToast } = useToast()
  const parentMode = useParentMode()
  const recipesStore = useSharedHouseholdState<Recipe[]>('recipes', [])
  const mealPlanStore = useSharedHouseholdState<Record<string, string>>('meal-plan', {})
  const inventoryStore = useSharedHouseholdState<InventoryPrototypeState>('inventory', { items: [], shopping: [] })
  const recipes = recipesStore.value
  const setRecipes = recipesStore.setValue
  const mealPlan = mealPlanStore.value
  const setMealPlan = mealPlanStore.setValue
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'ready' | 'quick'>('all')
  const [editor, setEditor] = useState<Recipe | 'new' | null>(null)

  const visibleRecipes = useMemo(() => recipes.filter((recipe) => {
    if (query && !`${recipe.name} ${recipe.category} ${(recipe.ingredients ?? []).join(' ')} ${recipe.instructions ?? ''}`.toLowerCase().includes(query.toLowerCase())) return false
    if (filter === 'ready' && recipe.missing.length > 0) return false
    if (filter === 'quick' && recipe.minutes > 25) return false
    return true
  }), [filter, query, recipes])

  const openEditor = (recipe: Recipe | 'new') => {
    if (!parentMode.active) {
      showToast('Unlock Parent Mode to change the recipe box.', 'info')
      parentMode.openUnlock()
      return
    }
    setEditor(recipe)
  }

  const addMissing = (recipe: Recipe) => {
    inventoryStore.setValue((inventory) => {
      const knownNames = new Set(inventory.shopping.map((item) => item.name.toLocaleLowerCase()))
      const additions = recipe.missing
        .filter((name) => !knownNames.has(name.toLocaleLowerCase()))
        .map((name) => {
          knownNames.add(name.toLocaleLowerCase())
          return { id: crypto.randomUUID(), name, quantity: 1, checked: false }
        })
      return { ...inventory, shopping: [...additions, ...inventory.shopping] }
    })
    showToast(`${recipe.missing.join(' and ')} added to Need to buy.`, 'success')
  }

  return (
    <div className="page showcase-page recipes-page">
      <header className="showcase-heading">
        <div>
          <p className="eyebrow">Meal planning</p>
          <h1>Recipes<span className="heading-dot">.</span></h1>
          <p>Family favourites, what can be made now, and a calm view of the week ahead.</p>
        </div>
        <Button icon={<Plus size={18} />} onClick={() => openEditor('new')}>Add recipe</Button>
      </header>

      <div className="showcase-toolbar">
        <label className="showcase-search"><Search size={18} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search family recipes" /></label>
        <div className="segmented-control" aria-label="Filter recipes">
          {([['all', 'All'], ['ready', 'Ready now'], ['quick', 'Under 25 min']] as const).map(([value, label]) => (
            <button className={filter === value ? 'is-active' : ''} onClick={() => setFilter(value)} key={value}>{label}</button>
          ))}
        </div>
      </div>

      <div className="recipes-layout">
        <section>
          <div className="section-title-row"><div><p className="eyebrow">Recipe box</p><h2>{visibleRecipes.length} ideas</h2></div><small>Green means no missing items are noted</small></div>
          <div className="recipe-grid">
            {!recipesStore.loading && visibleRecipes.length === 0 && (
              <button className="showcase-empty-state" type="button" onClick={() => openEditor('new')}>
                <UtensilsCrossed size={30} />
                <strong>{recipes.length === 0 ? 'Start the family recipe box' : 'No recipes match this view'}</strong>
                <span>{recipes.length === 0 ? 'Add a reliable favourite, then build a simple week around it.' : 'Clear the search or use another filter.'}</span>
              </button>
            )}
            {visibleRecipes.map((recipe) => (
              <article className="recipe-card" key={recipe.id}>
                <div className="recipe-card__art" style={{ background: recipe.colour }}><UtensilsCrossed size={34} /><span>{recipe.category}</span></div>
                <div className="recipe-card__body">
                  <h3>{recipe.name}</h3>
                  <div className="recipe-card__meta"><span><Clock3 size={15} />{recipe.minutes} min</span><span>{recipe.category}</span></div>
                  {recipe.missing.length === 0
                    ? <span className="status-label status-label--good">No missing items noted</span>
                    : <><span className="status-label status-label--warn">Missing {recipe.missing.length}</span><button className="text-action" onClick={() => addMissing(recipe)}><ShoppingBasket size={15} />Add missing items</button></>}
                  <button className="recipe-card__edit" type="button" onClick={() => openEditor(recipe)}><Pencil size={14} /> View & edit recipe</button>
                </div>
              </article>
            ))}
          </div>
        </section>

        <aside className="meal-plan-panel">
          <header><p className="eyebrow">This week</p><h2>Meal plan</h2></header>
          <div>
            {weekdays.map((day) => (
              <label className="meal-plan-row" key={day}>
                <span>{day}</span>
                <select value={mealPlan[day] ?? ''} onChange={(event) => setMealPlan((current) => ({ ...current, [day]: event.target.value }))}>
                  <option value="">Not planned</option>
                  {recipes.map((recipe) => <option key={recipe.id} value={recipe.name}>{recipe.name}</option>)}
                  <option value="Leftovers">Leftovers</option><option value="Eating out">Eating out</option><option value="Roast dinner">Roast dinner</option>
                </select>
              </label>
            ))}
          </div>
          <p className="panel-footnote">Meal choices are shared across every House Hub device. Missing ingredients can be handed to the household shopping list.</p>
        </aside>
      </div>

      {editor && (
        <RecipeEditor
          recipe={editor === 'new' ? null : editor}
          onClose={() => setEditor(null)}
          onSave={(recipe) => {
            setRecipes((current) => current.some((item) => item.id === recipe.id)
              ? current.map((item) => item.id === recipe.id ? recipe : item)
              : [recipe, ...current])
            setEditor(null)
            showToast(`${recipe.name} saved.`, 'success')
          }}
          onDelete={(id) => {
            setRecipes((current) => current.filter((recipe) => recipe.id !== id))
            setMealPlan((current) => Object.fromEntries(Object.entries(current).map(([day, meal]) => [day, recipes.find((recipe) => recipe.id === id)?.name === meal ? '' : meal])))
            setEditor(null)
            showToast('Recipe removed.', 'success')
          }}
        />
      )}
    </div>
  )
}

function RecipeEditor({
  recipe,
  onClose,
  onSave,
  onDelete,
}: {
  recipe: Recipe | null
  onClose: () => void
  onSave: (recipe: Recipe) => void
  onDelete: (id: string) => void
}) {
  const [draft, setDraft] = useState({
    name: recipe?.name ?? '',
    category: recipe?.category ?? 'Family recipe',
    minutes: String(recipe?.minutes ?? 30),
    ingredients: (recipe?.ingredients ?? []).join('\n'),
    missing: recipe?.missing.join('\n') ?? '',
    instructions: recipe?.instructions ?? '',
    colour: recipe?.colour ?? '#7757a8',
  })
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!draft.name.trim()) return
    onSave({
      id: recipe?.id ?? crypto.randomUUID(),
      name: draft.name.trim(),
      category: draft.category.trim() || 'Family recipe',
      minutes: Math.max(Number(draft.minutes) || 30, 5),
      ingredients: lines(draft.ingredients),
      missing: lines(draft.missing),
      instructions: draft.instructions.trim(),
      colour: draft.colour,
    })
  }
  return (
    <Drawer open onClose={onClose} title={recipe ? recipe.name : 'Add a recipe'} eyebrow="Recipe box">
      <form className="stack recipe-editor" onSubmit={submit}>
        <div className="recipe-editor__hero" style={{ '--recipe-colour': draft.colour } as React.CSSProperties}>
          <UtensilsCrossed size={26} /><span><strong>{draft.name || 'New family recipe'}</strong><small>{draft.category || 'Recipe'}</small></span>
        </div>
        <label className="field"><span>Recipe name *</span><input autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Mum’s lasagne" /></label>
        <div className="form-grid form-grid--2">
          <label className="field"><span>Category</span><input value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} /></label>
          <label className="field"><span>Minutes</span><input inputMode="numeric" value={draft.minutes} onChange={(event) => setDraft({ ...draft, minutes: event.target.value.replace(/\D/g, '') })} /></label>
        </div>
        <label className="field"><span>Ingredients</span><textarea rows={5} value={draft.ingredients} onChange={(event) => setDraft({ ...draft, ingredients: event.target.value })} placeholder={'One ingredient per line\n500g mince\n1 onion'} /></label>
        <label className="field"><span>Currently missing</span><textarea rows={3} value={draft.missing} onChange={(event) => setDraft({ ...draft, missing: event.target.value })} placeholder="One item per line; these can be added to shopping" /></label>
        <label className="field"><span>Method / family notes</span><textarea rows={7} value={draft.instructions} onChange={(event) => setDraft({ ...draft, instructions: event.target.value })} placeholder="Steps, oven temperature, child-friendly variations…" /></label>
        <label className="field"><span>Card colour</span><input type="color" value={draft.colour} onChange={(event) => setDraft({ ...draft, colour: event.target.value })} /></label>
        <div className="recipe-editor__actions">
          {recipe ? <Button type="button" variant="ghost" icon={<Trash2 size={16} />} onClick={() => onDelete(recipe.id)}>Delete</Button> : <span />}
          <Button type="submit" icon={<UtensilsCrossed size={16} />} disabled={!draft.name.trim()}>Save recipe</Button>
        </div>
      </form>
    </Drawer>
  )
}

function lines(value: string) {
  return value.split(/\r?\n|,/).map((item) => item.trim()).filter(Boolean)
}
