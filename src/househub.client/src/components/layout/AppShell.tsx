import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useQuery } from '@tanstack/react-query'
import { Clock3, LockKeyhole, Search, ShieldCheck } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import { mobileNavigation, navigationGroups, settingsNavigation, type NavigationItem } from '../../navigation'
import { GlobalSearch } from '../search/GlobalSearch'
import { StatusBar } from './StatusBar'
import { PageMenu } from './PageMenu'
import { useParentMode } from '../../features/parent-mode/ParentModeContext'
import { apiRequest } from '../../api/client'
import type { HouseholdSettings } from '../../api/types'

export function AppShell({ children }: { children: ReactNode }) {
  const [searchOpen, setSearchOpen] = useState(false)
  const location = useLocation()
  const reduceMotion = useReducedMotion()
  const parentMode = useParentMode()
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => apiRequest<HouseholdSettings>('/api/settings'), staleTime: 60_000 })
  const homeTitle = settings.data?.homeTitle?.trim() || 'House Hub'

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    if (settings.data?.locale) document.documentElement.lang = settings.data.locale
    document.title = homeTitle
  }, [homeTitle, settings.data?.locale])

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand__mark" aria-hidden="true"><span>H</span></div>
          <div><strong>{homeTitle}</strong><small>Family, in focus.</small></div>
        </div>

        <nav className="sidebar__nav" aria-label="Main navigation">
          {navigationGroups.map((group, index) => (
            <div className="nav-group" key={group.label}>
              <p className={`nav-label ${index > 0 ? 'nav-label--later' : ''}`}>{group.label}</p>
              {group.items.filter((item) => item.path !== '/chores' || settings.data?.showChores !== false).map((item) => <NavigationLink key={item.path} item={item} />)}
            </div>
          ))}
        </nav>

        <div className="sidebar__footer">
          <NavigationLink item={settingsNavigation} />
          <div className="local-badge"><span /><span>Local household app</span></div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <PageMenu className="topbar__menu" />
          <button className="search-trigger" aria-label="Search House Hub" onClick={() => setSearchOpen(true)}>
            <Search size={19} />
            <span>Search House Hub</span>
            <kbd>⌘ K</kbd>
          </button>
          <div className="topbar__actions">
            <HouseholdClock />
            {parentMode.active ? (
              <button className="parent-button parent-button--active" aria-label="Lock Parent Mode" onClick={() => void parentMode.lock()}>
                <ShieldCheck size={18} /><span>Parent Mode</span><small>Tap to lock</small>
              </button>
            ) : (
              <button className="parent-button" aria-label="Unlock Parent Mode" onClick={parentMode.openUnlock}>
                <LockKeyhole size={18} /><span>Parent Mode</span>
              </button>
            )}
          </div>
        </header>

        <main className={`main-content ${location.pathname === '/' ? 'main-content--dashboard' : ''}`}>
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={reduceMotion ? false : { opacity: 0, y: 7 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: reduceMotion ? 0 : 0.18, ease: 'easeOut' }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <StatusBar />

      <nav
        className="mobile-nav"
        aria-label="Mobile navigation"
        style={{ '--mobile-nav-count': mobileNavigation.length + 1 } as CSSProperties}
      >
        {mobileNavigation.map((item) => {
          const Icon = item.icon
          return (
            <NavLink key={item.path} to={item.path} end={item.path === '/'}>
              <Icon size={21} /><span>{item.label}</span>
            </NavLink>
          )
        })}
        <PageMenu className="mobile-nav__menu" showLabel />
      </nav>

      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  )
}

function HouseholdClock() {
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

  return (
    <div className="appliance-status">
      <Clock3 size={17} aria-hidden="true" />
      <time dateTime={now.toISOString()}>
        {now.toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
      </time>
    </div>
  )
}

function NavigationLink({ item }: { item: NavigationItem }) {
  const Icon = item.icon
  return (
    <NavLink className={({ isActive }) => `nav-item ${isActive ? 'nav-item--active' : ''}`} to={item.path} end={item.path === '/'}>
      <Icon size={20} strokeWidth={1.8} />
      <span>{item.label}</span>
    </NavLink>
  )
}
