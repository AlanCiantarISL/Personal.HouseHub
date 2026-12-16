import {
  BookOpen,
  CalendarDays,
  CarFront,
  ClipboardCheck,
  HeartPulse,
  Home,
  HousePlug,
  ListTodo,
  NotebookPen,
  PackageOpen,
  PawPrint,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react'

export interface NavigationItem {
  label: string
  path: string
  icon: LucideIcon
  description: string
}

const home: NavigationItem = { label: 'Home', path: '/', icon: Home, description: 'Today and tomorrow at a glance' }
const calendar: NavigationItem = { label: 'Calendar', path: '/calendar', icon: CalendarDays, description: 'The complete family schedule' }
const shopping: NavigationItem = { label: 'Shopping', path: '/shopping', icon: ShoppingCart, description: 'The list, grouped by the aisles of the shop you are in' }
const inventory: NavigationItem = { label: 'Inventory', path: '/inventory', icon: PackageOpen, description: 'Household stock and shopping handoff' }
const medicine: NavigationItem = { label: 'Medicine', path: '/medicine', icon: HeartPulse, description: 'Availability, photos and instructions' }
const chores: NavigationItem = { label: 'Chores', path: '/chores', icon: ClipboardCheck, description: 'Household jobs and ownership' }
const kids: NavigationItem = { label: 'Kids', path: '/kids', icon: Sparkles, description: 'Star Quest missions and rewards' }
const recipes: NavigationItem = { label: 'Recipes', path: '/recipes', icon: BookOpen, description: 'Meals and ingredient availability' }
const expenses: NavigationItem = { label: 'Expenses', path: '/expenses', icon: ReceiptText, description: 'Shared household expenses' }
const pet: NavigationItem = { label: 'Pet', path: '/pet', icon: PawPrint, description: 'Health, appointments and recurring care' }
const house: NavigationItem = { label: 'House', path: '/house', icon: HousePlug, description: 'Important Home Assistant signals' }
const energy: NavigationItem = { label: 'Energy', path: '/energy', icon: Zap, description: 'Live solar, battery, home and grid flow' }
const upkeep: NavigationItem = { label: 'Upkeep', path: '/upkeep', icon: Wrench, description: 'Maintenance and recurring care' }
const warranty: NavigationItem = { label: 'Warranty', path: '/warranty', icon: ShieldCheck, description: 'Coverage and supporting documents' }
const vehicle: NavigationItem = { label: 'Vehicle', path: '/vehicle', icon: CarFront, description: 'Vehicle dates and service records' }
const notes: NavigationItem = { label: 'Notes', path: '/notes', icon: NotebookPen, description: 'The family message board' }
const lists: NavigationItem = { label: 'Lists', path: '/lists', icon: ListTodo, description: 'Separate shared to-do lists for the family' }

export const navigationGroups: Array<{ label: string; items: NavigationItem[] }> = [
  { label: 'Daily', items: [home, calendar, shopping, inventory, medicine, lists] },
  { label: 'Family', items: [chores, kids, pet, recipes, expenses] },
  { label: 'Home & records', items: [house, energy, upkeep, warranty, vehicle, notes] },
]

export const settingsNavigation: NavigationItem = {
  label: 'Settings', path: '/settings', icon: Settings, description: 'Configure House Hub',
}

export const allNavigation = [...navigationGroups.flatMap((group) => group.items), settingsNavigation]
export const mobileNavigation = [home, calendar, shopping, inventory, medicine]
