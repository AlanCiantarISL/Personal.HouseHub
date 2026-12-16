import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  BatteryCharging,
  Bot,
  CarFront,
  CircleAlert,
  CircleCheck,
  HousePlug,
  RefreshCw,
  Smartphone,
  Sun,
  UtilityPole,
  WashingMachine,
  WifiOff,
  Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { apiRequest } from '../api/client'
import type { DashboardSnapshot, StatusBarSnapshot } from '../api/types'
import { Dialog } from '../components/overlays/Dialog'
import { Button } from '../components/ui/Button'
import type { EnergyLiveSnapshot } from '../features/energy/energy-types'
import { HomeAssistantQuickMenu } from '../features/home-assistant/HomeAssistantQuickMenu'
import { formatWatts } from '../lib/power'
import { formatTimeAgo } from '../lib/relative-time'
import './ShowcasePages.css'

interface HouseTile {
  id: string
  label: string
  value: string
  detail: string
  icon: LucideIcon
  tone: 'good' | 'warn' | 'muted'
  source: 'Live' | 'Unavailable'
  updatedAt?: string | null
}

export function HousePage() {
  const status = useQuery({
    queryKey: ['status-bar'],
    queryFn: () => apiRequest<StatusBarSnapshot>('/api/status-bar'),
    refetchInterval: 30_000,
  })
  const energy = useQuery({
    queryKey: ['energy', 'live'],
    queryFn: () => apiRequest<EnergyLiveSnapshot>('/api/energy/live'),
    refetchInterval: 30_000,
  })
  const dashboard = useQuery({
    queryKey: ['dashboard', 'today'],
    queryFn: () => apiRequest<DashboardSnapshot>('/api/dashboard/today'),
    refetchInterval: 60_000,
  })
  const [selected, setSelected] = useState<HouseTile | null>(null)
  const [controlsOpen, setControlsOpen] = useState(false)

  const tiles = useMemo<HouseTile[]>(() => {
    const snapshot = status.data
    const power = energy.data
    const vehicle = dashboard.data?.vehicle
    const next: HouseTile[] = []

    next.push({
      id: 'washer',
      label: snapshot?.appliance.displayName ?? 'Washing machine',
      value: snapshot?.appliance.state === 'Connected'
        ? snapshot.appliance.isReady ? 'Ready' : snapshot.appliance.isRunning ? 'Running' : 'Off'
        : '—',
      detail: snapshot?.appliance.state === 'Connected'
        ? snapshot.appliance.isReady
          ? 'Washing ready!'
          : snapshot.appliance.isRunning
            ? formatTimeAgo(snapshot.appliance.startedAt) ?? 'Cycle in progress'
            : 'Not running'
        : snapshot?.appliance.message ?? 'Waiting for Home Assistant',
      icon: WashingMachine,
      tone: snapshot?.appliance.isRunning ? 'warn' : snapshot?.appliance.state === 'Connected' ? 'good' : 'muted',
      source: snapshot?.appliance.state === 'Connected' ? 'Live' : 'Unavailable',
      updatedAt: snapshot?.appliance.startedAt,
    })

    next.push({
      id: 'home-load',
      label: 'Home now',
      value: power?.state === 'Connected' && power.homeLoadPowerW !== null ? formatWatts(power.homeLoadPowerW) : '—',
      detail: power?.state === 'Connected' ? 'Current household demand' : power?.message ?? 'Energy reading unavailable',
      icon: Zap,
      tone: power?.state === 'Connected' ? 'good' : 'muted',
      source: power?.state === 'Connected' ? 'Live' : 'Unavailable',
      updatedAt: power?.lastUpdatedAt,
    })

    next.push({
      id: 'solar',
      label: snapshot?.solar.displayName ?? 'Solar',
      value: snapshot?.solar.state === 'Connected' && snapshot.solar.watts !== null ? formatWatts(snapshot.solar.watts) : '—',
      detail: snapshot?.solar.state === 'Connected' ? 'Generating for the house' : snapshot?.solar.message ?? 'Solar unavailable',
      icon: Sun,
      tone: snapshot?.solar.state === 'Connected' ? 'good' : 'muted',
      source: snapshot?.solar.state === 'Connected' ? 'Live' : 'Unavailable',
      updatedAt: snapshot?.solar.lastUpdatedAt,
    })

    next.push({
      id: 'grid',
      label: 'Grid',
      value: power?.state === 'Connected' && power.gridPowerW !== null ? formatWatts(Math.abs(power.gridPowerW)) : '—',
      detail: power?.state === 'Connected'
        ? (power.gridPowerW ?? 0) > 0 ? 'Importing from the grid' : 'No grid import right now'
        : power?.message ?? 'Grid reading unavailable',
      icon: UtilityPole,
      tone: power?.state === 'Connected' ? ((power.gridPowerW ?? 0) > 2500 ? 'warn' : 'good') : 'muted',
      source: power?.state === 'Connected' ? 'Live' : 'Unavailable',
      updatedAt: power?.lastUpdatedAt,
    })

    next.push({
      id: 'home-battery',
      label: snapshot?.homeBattery.displayName ?? 'Home battery',
      value: snapshot?.homeBattery.state === 'Connected' && snapshot.homeBattery.percentage !== null
        ? `${snapshot.homeBattery.percentage}%`
        : '—',
      detail: power?.state === 'Connected' && power.batteryPowerW !== null
        ? `${formatWatts(Math.abs(power.batteryPowerW))} battery flow`
        : snapshot?.homeBattery.message ?? 'Battery flow unavailable',
      icon: BatteryCharging,
      tone: snapshot?.homeBattery.isLow ? 'warn' : snapshot?.homeBattery.state === 'Connected' ? 'good' : 'muted',
      source: snapshot?.homeBattery.state === 'Connected' ? 'Live' : 'Unavailable',
      updatedAt: snapshot?.homeBattery.lastUpdatedAt,
    })

    snapshot?.devices.devices.forEach((device) => {
      next.push({
        id: `device-${device.id}`,
        label: device.displayName,
        value: device.percentage === null ? '—' : `${device.percentage}%`,
        detail: device.lastUpdatedAt ? `Updated ${formatTimeAgo(device.lastUpdatedAt) ?? 'recently'}` : 'Device battery',
        icon: Smartphone,
        tone: device.isLow ? 'warn' : device.percentage === null ? 'muted' : 'good',
        source: device.percentage === null ? 'Unavailable' : 'Live',
        updatedAt: device.lastUpdatedAt,
      })
    })

    next.push({
      id: 'audi',
      label: 'Audi Q4 battery',
      value: vehicle?.state === 'Connected' && vehicle.batteryPercentage !== null ? `${vehicle.batteryPercentage}%` : '—',
      detail: vehicle?.state === 'Connected'
        ? `${vehicle.rangeKm ? `${Math.round(vehicle.rangeKm)} km range` : 'Range unavailable'} · ${vehicle.chargingState ?? 'Charge state unavailable'}`
        : 'Audi integration is waiting to become available again',
      icon: CarFront,
      tone: vehicle?.state === 'Connected' ? 'good' : 'muted',
      source: vehicle?.state === 'Connected' ? 'Live' : 'Unavailable',
    })

    return next
  }, [dashboard.data?.vehicle, energy.data, status.data])

  const liveCount = tiles.filter((tile) => tile.source === 'Live').length
  const refreshing = status.isFetching || energy.isFetching || dashboard.isFetching
  const refresh = () => {
    void status.refetch()
    void energy.refetch()
    void dashboard.refetch()
  }

  return (
    <div className="page showcase-page house-page">
      <header className="showcase-heading">
        <div>
          <p className="eyebrow">Home Assistant</p>
          <h1>House<span className="heading-dot">.</span></h1>
          <p>The household signals worth walking up to the kitchen iPad for. Home Assistant remains the full control system.</p>
        </div>
        <div className="showcase-heading__actions">
          <Button variant="secondary" icon={<RefreshCw size={17} className={refreshing ? 'spin' : ''} />} onClick={refresh}>Refresh</Button>
          <Button icon={<Bot size={17} />} onClick={() => setControlsOpen(true)}>House controls</Button>
        </div>
      </header>

      <div className={`preview-callout ${liveCount === 0 ? 'preview-callout--danger' : ''}`}>
        <HousePlug size={18} />
        <span>{liveCount > 0
          ? `${liveCount} live household ${liveCount === 1 ? 'reading' : 'readings'} · only configured Home Assistant entities are shown.`
          : 'Home Assistant is unavailable. House Hub keeps records and family features working while it reconnects.'}</span>
        <Link className="text-action" to="/energy">Open Energy</Link>
      </div>

      <section className="tile-grid" aria-label="Important household signals">
        {tiles.map((tile) => {
          const Icon = tile.icon
          return (
            <button className="status-tile" key={tile.id} onClick={() => setSelected(tile)}>
              <span className="status-tile__top"><span>{tile.label}</span><Icon size={20} /></span>
              <strong>{tile.value}</strong>
              <p><span className={`status-dot ${tile.tone === 'warn' ? 'status-dot--warn' : tile.tone === 'muted' ? 'status-dot--muted' : ''}`} />{tile.detail}</p>
            </button>
          )
        })}
      </section>

      <Dialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.label ?? 'House status'}
        description={selected?.source === 'Live' ? 'Live from Home Assistant' : 'Waiting for its Home Assistant integration'}
      >
        {selected && (
          <div className="stack">
            <div className="day-status" style={{ width: '100%' }}>
              <span className="day-status__icon">
                {selected.tone === 'good' ? <CircleCheck size={22} /> : selected.tone === 'warn' ? <CircleAlert size={22} /> : <WifiOff size={22} />}
              </span>
              <span><strong>{selected.value}</strong><small>{selected.detail}</small></span>
            </div>
            <p className="form-hint">{selected.updatedAt ? `Last reported ${formatTimeAgo(selected.updatedAt) ?? 'recently'}.` : 'House Hub will update this automatically when Home Assistant reports a new state.'}</p>
          </div>
        )}
      </Dialog>
      <HomeAssistantQuickMenu open={controlsOpen} onClose={() => setControlsOpen(false)} />
    </div>
  )
}
