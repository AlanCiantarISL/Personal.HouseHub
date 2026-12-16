import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AppShell } from './components/layout/AppShell'
import { DashboardPage } from './pages/DashboardPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { apiRequest } from './api/client'
import type { HouseholdSettings } from './api/types'

const CalendarPage = lazy(() => import('./pages/CalendarPage').then((module) => ({ default: module.CalendarPage })))
const ChoresPage = lazy(() => import('./pages/ChoresPage').then((module) => ({ default: module.ChoresPage })))
const EnergyPage = lazy(() => import('./pages/EnergyPage').then((module) => ({ default: module.EnergyPage })))
const ExpensesPage = lazy(() => import('./pages/ExpensesPage').then((module) => ({ default: module.ExpensesPage })))
const HousePage = lazy(() => import('./pages/HousePage').then((module) => ({ default: module.HousePage })))
const InventoryPage = lazy(() => import('./pages/InventoryPage').then((module) => ({ default: module.InventoryPage })))
const KidsPage = lazy(() => import('./pages/KidsPage').then((module) => ({ default: module.KidsPage })))
const MedicinePage = lazy(() => import('./pages/MedicinePage').then((module) => ({ default: module.MedicinePage })))
const NotesPage = lazy(() => import('./pages/NotesPage').then((module) => ({ default: module.NotesPage })))
const ListsPage = lazy(() => import('./pages/ListsPage').then((module) => ({ default: module.ListsPage })))
const PetPage = lazy(() => import('./pages/PetPage').then((module) => ({ default: module.PetPage })))
const RecipesPage = lazy(() => import('./pages/RecipesPage').then((module) => ({ default: module.RecipesPage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })))
const ShoppingPage = lazy(() => import('./pages/ShoppingPage').then((module) => ({ default: module.ShoppingPage })))
const UpkeepPage = lazy(() => import('./pages/UpkeepPage').then((module) => ({ default: module.UpkeepPage })))
const VehiclePage = lazy(() => import('./pages/VehiclePage').then((module) => ({ default: module.VehiclePage })))
const WarrantyPage = lazy(() => import('./pages/WarrantyPage').then((module) => ({ default: module.WarrantyPage })))

export function App() {
  return (
    <AppShell>
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/shopping" element={<ShoppingPage />} />
          <Route path="/shopping/:groupId" element={<ShoppingPage />} />
          <Route path="/shopping/:groupId/:destinationId" element={<ShoppingPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/medicine" element={<MedicinePage />} />
          <Route path="/medicines" element={<MedicinePage />} />
          <Route path="/recipes" element={<RecipesPage />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route path="/energy" element={<EnergyPage />} />
          <Route path="/kids" element={<KidsPage />} />
          <Route path="/kids/star-quest" element={<KidsPage />} />
          <Route path="/pet" element={<PetPage />} />
          <Route path="/pets" element={<PetPage />} />
          <Route path="/house" element={<HousePage />} />
          <Route path="/home-status" element={<HousePage />} />
          <Route path="/upkeep" element={<UpkeepPage />} />
          <Route path="/notes" element={<NotesPage />} />
          <Route path="/lists" element={<ListsPage />} />
          <Route path="/chores" element={<ChoresRoute />} />
          <Route path="/warranty" element={<WarrantyPage />} />
          <Route path="/vehicle" element={<VehiclePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </AppShell>
  )
}

function ChoresRoute() {
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => apiRequest<HouseholdSettings>('/api/settings'), staleTime: 60_000 })
  if (settings.data?.showChores === false) return <Navigate to="/" replace />
  return <ChoresPage />
}

function RouteLoading() {
  return <div className="page" aria-busy="true"><div className="skeleton skeleton--heading" /><div className="skeleton skeleton--card" /></div>
}
