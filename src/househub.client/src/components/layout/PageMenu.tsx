import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LayoutGrid } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { apiRequest } from '../../api/client'
import type { HouseholdSettings } from '../../api/types'
import { navigationGroups, settingsNavigation } from '../../navigation'
import { Drawer } from '../overlays/Drawer'

export function PageMenu({ className }: { className?: string }) {
  const [open, setOpen] = useState(false)
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => apiRequest<HouseholdSettings>('/api/settings'), staleTime: 60_000 })

  // Links close this menu immediately. Do not close it again when a lazy page
  // finishes loading: someone may already have opened the menu a second time.
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('popstate', close)
    return () => window.removeEventListener('popstate', close)
  }, [open])

  return <>
    <button type="button" className={className ?? "hh-menu-trigger"} aria-label="All pages" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <LayoutGrid size={22} strokeWidth={1.9} />{!className && <span>Menu</span>}
    </button>
    <Drawer open={open} onClose={() => setOpen(false)} title="All pages" eyebrow="House Hub" className="hh-menu" keyboardAware={false}>
      <nav aria-label="All pages">
        {[...navigationGroups, { label: 'Manage', items: [settingsNavigation] }].map((group) => (
          <section key={group.label}>
            <h3>{group.label}</h3>
            {group.items.filter((item) => item.path !== '/chores' || settings.data?.showChores !== false).map((item) => {
              const Icon = item.icon
              return <NavLink key={item.path} to={item.path} end={item.path === '/'} onClick={() => setOpen(false)}>
                <Icon size={20} /><span>{item.label}</span>
              </NavLink>
            })}
          </section>
        ))}
      </nav>
    </Drawer>
  </>
}
