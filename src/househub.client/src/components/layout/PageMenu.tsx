import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Menu } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import { apiRequest } from '../../api/client'
import type { HouseholdSettings } from '../../api/types'
import { navigationGroups, settingsNavigation } from '../../navigation'
import { Drawer } from '../overlays/Drawer'

export function PageMenu({ className = '', showLabel = false }: { className?: string; showLabel?: boolean }) {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => apiRequest<HouseholdSettings>('/api/settings'), staleTime: 60_000 })

  useEffect(() => setOpen(false), [location.pathname])

  return <>
    <button type="button" className={`page-menu-trigger ${className}`} aria-label="All pages" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <Menu size={21} />{showLabel && <span>Menu</span>}
    </button>
    <Drawer open={open} onClose={() => setOpen(false)} title="All pages" eyebrow="House Hub" className="page-menu" keyboardAware={false}>
      <nav aria-label="All pages">
        {[...navigationGroups, { label: 'Manage', items: [settingsNavigation] }].map((group) => (
          <section className="page-menu__group" key={group.label}>
            <h3>{group.label}</h3>
            {group.items.filter((item) => item.path !== '/chores' || settings.data?.showChores !== false).map((item) => {
              const Icon = item.icon
              return <NavLink key={item.path} to={item.path} end={item.path === '/'} onClick={() => setOpen(false)}>
                <Icon size={21} /><span><strong>{item.label}</strong><small>{item.description}</small></span>
              </NavLink>
            })}
          </section>
        ))}
      </nav>
    </Drawer>
  </>
}
