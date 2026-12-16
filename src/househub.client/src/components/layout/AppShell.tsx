import { useEffect, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CloudOff, LockKeyhole, RefreshCw, Search, ShieldCheck } from 'lucide-react'
import { NavLink, Link, useLocation } from 'react-router-dom'
import { allNavigation, mobileNavigation, navigationGroups, settingsNavigation, type NavigationItem } from '../../navigation'
import { householdDate } from '../../features/today/home-day'
import { GlobalSearch } from '../search/GlobalSearch'
import { PageMenu } from './PageMenu'
import { StatusBar } from './StatusBar'
import { useParentMode } from '../../features/parent-mode/ParentModeContext'
import { useHouseholdSync } from '../../hooks/useHouseholdSync'
import { apiRequest } from '../../api/client'
import type { HouseholdSettings } from '../../api/types'

export function AppShell({ children }: { children: ReactNode }) {
  const [searchOpen, setSearchOpen] = useState(false)
  const { pathname } = useLocation()
  const parent = useParentMode()
  const sync = useHouseholdSync()
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => apiRequest<HouseholdSettings>('/api/settings'), staleTime: 60_000 })
  const title = settings.data?.homeTitle?.trim() || 'House Hub'
  const isHome = pathname === '/'
  const currentPage = allNavigation.find((item) => item.path === pathname || (item.path !== '/' && pathname.startsWith(item.path + '/')))
  const brand = <Link to="/" className="hh-brand"><img src="/househub-mark.svg" width="38" height="38" alt="" /><span>{title}</span></Link>

  useEffect(() => {
    const openSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.body.classList.contains('has-modal')) {
        event.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', openSearch)
    return () => window.removeEventListener('keydown', openSearch)
  }, [])

  useEffect(() => {
    if (settings.data?.locale) document.documentElement.lang = settings.data.locale
    document.title = currentPage && !isHome ? currentPage.label + ' | ' + title : title
  }, [title, settings.data?.locale, currentPage, isHome])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname])

  return <div className="hh-shell">
    <a className="hh-skip" href="#content">Skip to content</a>
    <aside className="hh-rail">
      {brand}
      <nav aria-label="Main navigation">
        {navigationGroups[0]!.items.map((item) => <Destination item={item} key={item.path} />)}
        <div className="hh-rule" />
        {allNavigation.filter((item) => ['/kids', '/upkeep'].includes(item.path)).map((item) => <Destination item={item} key={item.path} />)}
        <PageMenu />
      </nav>
      <footer><Destination item={settingsNavigation} /></footer>
    </aside>
    <div className="hh-workspace">
      <header className="hh-header">
        {brand}
        <button type="button" className="hh-find" aria-label="Search House Hub" onClick={() => setSearchOpen(true)}>
          <Search size={20} aria-hidden="true" /><span>Search House Hub</span>
        </button>
        <div className="hh-tools">
          <div className={'hh-connection hh-connection--' + sync.status} role="status">
            <i aria-hidden="true" />{sync.status === 'online' ? 'Connected' : sync.status === 'offline' ? 'Offline' : 'Connecting'}
          </div>
          <HouseholdClock timeZone={settings.data?.timeZone} />
          <button type="button" className="hh-parent" aria-label={parent.active ? 'Lock Parent Mode' : 'Unlock Parent Mode'}
            aria-pressed={parent.active} onClick={() => parent.active ? void parent.lock() : parent.openUnlock()}>
            {parent.active ? <ShieldCheck size={18} /> : <LockKeyhole size={18} />}
            <span>{parent.active ? 'Lock now' : 'Parent mode'}</span>
          </button>
        </div>
      </header>
      {sync.status === 'offline' && <div role="alert" className="hh-disconnected">
        <CloudOff size={20} />
        <span>House Hub is offline. {sync.lastCheckedAt ? 'Last connected at ' + sync.lastCheckedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '.' : 'Check your connection.'} Changes may not save.</span>
        <button type="button" onClick={sync.retry}><RefreshCw size={17} /> Retry</button>
      </div>}
      <main className="hh-main main-content" id="content" tabIndex={-1}>
        <div key={pathname}>{children}</div>
        <div className="hh-status" hidden={!isHome}><StatusBar timeZone={settings.data?.timeZone} /></div>
      </main>
    </div>
    <nav className="hh-dock" aria-label="Mobile navigation">
      {mobileNavigation.map((item) => <Destination item={item} key={item.path} />)}
      <PageMenu />
    </nav>
    <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
  </div>
}

function HouseholdClock({ timeZone }: { timeZone?: string }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const refresh = () => setNow(new Date())
    const timer = window.setInterval(refresh, 15_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  return <time className="hh-clock" dateTime={now.toISOString()}>
    {now.toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: householdDate(now, timeZone).timeZone })}
  </time>
}

function Destination({ item }: { item: NavigationItem }) {
  const Icon = item.icon
  return <NavLink to={item.path} end={item.path === '/'}>
    <Icon size={22} strokeWidth={1.9} aria-hidden="true" /><span>{item.label}</span>
  </NavLink>
}
