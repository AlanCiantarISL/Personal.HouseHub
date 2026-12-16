import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import {
  ArrowDownToLine,
  BatteryCharging,
  CircleAlert,
  Gauge,
  Home,
  RefreshCw,
  Sun,
  UtilityPole,
  Zap,
} from 'lucide-react'
import { apiRequest } from '../api/client'
import { Button } from '../components/ui/Button'
import type { EnergyLiveSnapshot } from '../features/energy/energy-types'
import '../styles/energy-page.css'

export function EnergyPage() {
  const energy = useQuery({
    queryKey: ['energy', 'live'],
    queryFn: () => apiRequest<EnergyLiveSnapshot>('/api/energy/live'),
    refetchInterval: 30_000,
  })

  if (energy.isLoading) return <EnergyLoading />
  if (energy.isError || !energy.data) {
    return (
      <div className="page energy-page">
        <EnergyHeader state="Unavailable" refreshing={energy.isFetching} refresh={() => void energy.refetch()} />
        <EnergyUnavailable
          title="Energy could not be loaded"
          message="House Hub could not reach its energy service. The rest of the household app is unaffected."
        />
      </div>
    )
  }

  const snapshot = energy.data
  const connected = snapshot.state === 'Connected'
  const solarKeptAtHome = getSolarKeptAtHome(snapshot)

  return (
    <div className="page energy-page">
      <EnergyHeader
        state={snapshot.state}
        refreshing={energy.isFetching}
        refresh={() => void energy.refetch()}
      />

      {!connected ? (
        <EnergyUnavailable
          title={snapshot.state === 'NotConfigured' ? 'Energy is ready to connect' : 'Live readings are unavailable'}
          message={snapshot.message ?? 'Home Assistant is not currently reporting household energy.'}
        />
      ) : (
        <>
          {snapshot.message && (
            <div className="energy-notice" role="status">
              <CircleAlert size={18} />
              <span>{snapshot.message}</span>
            </div>
          )}

          <section className="energy-flow-section" aria-labelledby="energy-flow-title">
            <header className="energy-section-heading">
              <div>
                <p className="eyebrow">Right now</p>
                <h2 id="energy-flow-title">Where the power is moving</h2>
              </div>
              <span>{formatUpdatedAt(snapshot.lastUpdatedAt)}</span>
            </header>

            <div className="energy-flow-map">
              <EnergyNode
                className="energy-node--solar"
                icon={<Sun size={31} />}
                label="Solar"
                value={formatPower(snapshot.solarPowerW)}
                detail="Generating now"
              />
              <EnergyNode
                className="energy-node--grid"
                icon={<UtilityPole size={29} />}
                label="Grid"
                value={formatPower(snapshot.gridPowerW)}
                detail="Imported now"
              />
              <EnergyNode
                className="energy-node--home"
                icon={<Home size={33} />}
                label="Home"
                value={formatPower(snapshot.homeLoadPowerW)}
                detail="Being used now"
                prominent
              />
              <EnergyNode
                className="energy-node--battery"
                icon={<BatteryCharging size={30} />}
                label="Battery"
                value={formatPercent(snapshot.batteryStateOfChargePercent)}
                detail={`${formatSignedPower(snapshot.batteryPowerW)} flow`}
              />
            </div>
          </section>

          <section className="energy-today" aria-labelledby="energy-today-title">
            <header className="energy-section-heading">
              <div>
                <p className="eyebrow">Since midnight</p>
                <h2 id="energy-today-title">Today’s energy</h2>
              </div>
            </header>

            <div className="energy-metric-grid">
              <EnergyMetric
                icon={<Sun size={22} />}
                label="Solar generated"
                value={formatEnergy(snapshot.solarEnergyTodayKwh)}
                tone="solar"
              />
              <EnergyMetric
                icon={<ArrowDownToLine size={22} />}
                label="Imported from grid"
                value={formatEnergy(snapshot.gridImportTodayKwh)}
                tone="grid"
              />
              <EnergyMetric
                icon={<Zap size={22} />}
                label="Used directly at home"
                value={formatEnergy(snapshot.selfUsedTodayKwh)}
                tone="home"
              />
              <EnergyMetric
                icon={<UtilityPole size={22} />}
                label="Fed back to grid"
                value={formatEnergy(snapshot.feedInTodayKwh)}
                tone="feed"
              />
            </div>
          </section>

          <section className="energy-insight" aria-label="Solar self-use">
            <div className="energy-insight__icon"><Gauge size={26} /></div>
            <div className="energy-insight__copy">
              <span>Solar kept at home today</span>
              <strong>{solarKeptAtHome === null ? 'Not enough data yet' : `${solarKeptAtHome}%`}</strong>
              <p>Generated solar used by the household instead of being fed back to the grid.</p>
            </div>
            <div
              className="energy-insight__track"
              role="progressbar"
              aria-label="Solar kept at home"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={solarKeptAtHome ?? 0}
            >
              <i style={{ width: `${solarKeptAtHome ?? 0}%` }} />
            </div>
          </section>
        </>
      )}
    </div>
  )
}

function EnergyHeader({
  state,
  refreshing,
  refresh,
}: {
  state: EnergyLiveSnapshot['state']
  refreshing: boolean
  refresh: () => void
}) {
  return (
    <header className="energy-page__header">
      <div>
        <p className="eyebrow">Home energy</p>
        <h1>Energy<span className="heading-dot">.</span></h1>
        <p>A live, household-sized view of solar generation, battery charge and grid use.</p>
      </div>
      <div className="energy-page__actions">
        <span className={`energy-live-state energy-live-state--${state.toLocaleLowerCase()}`}>
          <i />
          {state === 'Connected' ? 'Live from Home Assistant' : state === 'NotConfigured' ? 'Not configured' : 'Unavailable'}
        </span>
        <Button
          type="button"
          variant="secondary"
          icon={<RefreshCw size={18} />}
          busy={refreshing}
          onClick={refresh}
        >
          Refresh
        </Button>
      </div>
    </header>
  )
}

function EnergyNode({
  className,
  icon,
  label,
  value,
  detail,
  prominent = false,
}: {
  className: string
  icon: ReactNode
  label: string
  value: string
  detail: string
  prominent?: boolean
}) {
  return (
    <article className={`energy-node ${className} ${prominent ? 'energy-node--prominent' : ''}`}>
      <span className="energy-node__icon">{icon}</span>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  )
}

function EnergyMetric({
  icon,
  label,
  value,
  tone,
}: {
  icon: ReactNode
  label: string
  value: string
  tone: 'solar' | 'grid' | 'home' | 'feed'
}) {
  return (
    <article className={`energy-metric energy-metric--${tone}`}>
      <span className="energy-metric__icon">{icon}</span>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </article>
  )
}

function EnergyUnavailable({ title, message }: { title: string; message: string }) {
  return (
    <section className="energy-unavailable">
      <span><Zap size={34} /></span>
      <div>
        <p className="eyebrow">Home Assistant</p>
        <h2>{title}</h2>
        <p>{message}</p>
      </div>
    </section>
  )
}

function EnergyLoading() {
  return (
    <div className="page energy-page" aria-busy="true">
      <div className="skeleton skeleton--heading" />
      <div className="energy-loading-grid">
        <div className="skeleton" />
        <div className="skeleton" />
        <div className="skeleton" />
        <div className="skeleton" />
      </div>
    </div>
  )
}

function formatPower(value: number | null) {
  if (value === null) return '—'
  const absolute = Math.abs(value)
  return absolute >= 1_000
    ? `${new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(value / 1_000)} kW`
    : `${Math.round(value)} W`
}

function formatSignedPower(value: number | null) {
  if (value === null) return '—'
  const sign = value > 0 ? '+' : ''
  return `${sign}${formatPower(value)}`
}

function formatEnergy(value: number | null) {
  if (value === null) return '—'
  return `${new Intl.NumberFormat('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(value)} kWh`
}

function formatPercent(value: number | null) {
  if (value === null) return '—'
  return `${Math.round(value)}%`
}

function formatUpdatedAt(value: string | null) {
  if (!value) return 'Waiting for update time'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Update time unavailable'
  return `Updated ${new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(date)}`
}

function getSolarKeptAtHome(snapshot: EnergyLiveSnapshot) {
  if (
    snapshot.solarEnergyTodayKwh === null
    || snapshot.solarEnergyTodayKwh <= 0
    || snapshot.selfUsedTodayKwh === null
  ) {
    return null
  }

  return Math.round(Math.min(100, Math.max(
    0,
    (snapshot.selfUsedTodayKwh / snapshot.solarEnergyTodayKwh) * 100,
  )))
}
