import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { Link } from 'react-router-dom'
import { householdDate } from '../../features/today/home-day'
import {
  BatteryLow,
  ChevronUp,
  HousePlug,
  Laptop,
  Smartphone,
  Sun,
  Tablet,
  WashingMachine,
  Watch,
} from 'lucide-react'
import { apiRequest } from '../../api/client'
import type {
  DeviceBattery,
  StatusBarSnapshot,
} from '../../api/types'
import { getBinDay, type BinCollection } from '../../lib/bin-day'
import { formatWatts } from '../../lib/power'
import { formatExactMoment, formatTimeAgo } from '../../lib/relative-time'
import { useToast } from '../feedback/ToastProvider'
import '../../styles/status-bar.css'

export function StatusBar({ timeZone }: { timeZone?: string }) {
  const status = useQuery({
    queryKey: ['status-bar'],
    queryFn: () => apiRequest<StatusBarSnapshot>('/api/status-bar'),
    refetchInterval: 60_000,
  })
  const [devicesOpen, setDevicesOpen] = useState(false)
  const { showToast } = useToast()
  const wasReady = useRef(false)
  const devicesRef = useRef<HTMLDivElement>(null)
  const date = householdDate(new Date(), timeZone).day
  const binDay = getBinDay(new Date(date + 'T12:00:00'))

  useEffect(() => {
    if (!devicesOpen) return
    const closeOnOutside = (event: PointerEvent) => {
      if (!devicesRef.current?.contains(event.target as Node)) setDevicesOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDevicesOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [devicesOpen])

  const data = status.isError ? undefined : status.data
  const appliance = data?.appliance
  const applianceConnected = appliance?.state === 'Connected'
  const applianceStartedAgo = formatTimeAgo(appliance?.startedAt ?? null)
  const homeBattery = data?.homeBattery
  const homeConnected = homeBattery?.state === 'Connected' && homeBattery.percentage !== null
  const audiBattery = data?.audiBattery
  const audiConnected = audiBattery?.state === 'Connected' && audiBattery.percentage !== null
  const devices = data?.devices
  const devicesConnected = devices?.state === 'Connected' && devices.lowestPercentage !== null
  const solar = data?.solar
  const solarConnected = solar?.state === 'Connected' && solar.watts !== null

  useEffect(() => {
    if (appliance?.isReady && !wasReady.current) showToast('Washing ready!', 'success', <WashingMachine size={19} />)
    wasReady.current = Boolean(appliance?.isReady)
  }, [appliance?.isReady, showToast])

  if (!(applianceConnected || homeConnected || audiConnected || devicesConnected || solarConnected)) {
    const unavailable = status.isError || [appliance, homeBattery, audiBattery, devices, solar].some(item => item?.state === 'Unavailable')
    return <aside className="status-bar status-bar--minimal" aria-label="Household status">
      <div className="status-chip">
        <BinBag collection={binDay.next} dimmed={false} />
        <span className="status-chip__copy">
          <small>{binDay.today ? 'Bins today' : 'Bins ' + binDay.nextDayLabel}</small>
          <strong>{binDay.next.label}</strong>
        </span>
      </div>
      <Link to={unavailable ? '/house' : '/settings'} className="status-chip">
        <HousePlug size={20} />
        <span className="status-chip__copy">
          <small>Home Assistant</small>
          <strong>{status.isLoading ? 'Checking…' : unavailable ? 'No readings' : 'Set up devices'}</strong>
        </span>
      </Link>
    </aside>
  }

  return (
    <aside className="status-bar" aria-label="Household status">
      {/*
        Running shows how long the current load has been going, taken from the start automation.
        A machine that is off has no elapsed time worth showing, so it simply reads "Off".
      */}
      <div
        className={`status-chip status-chip--static ${applianceConnected ? '' : 'status-chip--empty'} ${appliance?.isRunning ? 'status-chip--running' : ''}`}
        title={applianceConnected
          ? appliance?.isRunning
            ? formatExactMoment(appliance.startedAt) ?? 'Running'
            : 'Not running'
          : appliance?.message ?? 'The washing machine is unavailable.'}
      >
        <WashingMachine size={19} strokeWidth={1.8} />
        <span className="status-chip__copy">
          <small>Washing</small>
          <strong>
            {!applianceConnected
              ? '—'
              : appliance?.isReady
                ? 'Ready'
              : !appliance?.isRunning
                ? 'Off'
                : applianceStartedAgo ?? 'Running'}
          </strong>
        </span>
      </div>

      {/* Storage and generation are one system, so they share a chip and a single sun. */}
      <div className="status-chip status-chip--static status-chip--energy" aria-label="Household energy">
        <Sun size={19} strokeWidth={1.8} />
        <span className="status-energy">
          <span
            className={`status-energy__reading ${homeConnected ? '' : 'status-energy__reading--empty'} ${homeBattery?.isLow ? 'status-energy__reading--low' : ''}`}
            title={homeConnected ? undefined : homeBattery?.message ?? 'Home battery is unavailable.'}
          >
            <small>Home</small>
            <strong>{homeConnected ? `${homeBattery?.percentage}%` : '—'}</strong>
          </span>
          <span
            className={`status-energy__reading ${audiConnected ? '' : 'status-energy__reading--empty'} ${audiBattery?.isLow ? 'status-energy__reading--low' : ''}`}
            title={audiConnected ? undefined : audiBattery?.message ?? 'Audi battery is unavailable.'}
          >
            <small>Audi</small>
            <strong>{audiConnected ? `${audiBattery?.percentage}%` : '—'}</strong>
          </span>
          <span
            className={`status-energy__reading ${solarConnected ? '' : 'status-energy__reading--empty'}`}
            title={solarConnected ? undefined : solar?.message ?? 'Solar generation is unavailable.'}
          >
            <small>Solar</small>
            <strong>{solarConnected ? formatWatts(solar?.watts ?? 0) : '—'}</strong>
          </span>
        </span>
      </div>

      <div className="status-chip-anchor" ref={devicesRef}>
        <motion.button
          type="button"
          className={`status-chip ${devicesConnected ? '' : 'status-chip--empty'} ${(devices?.lowCount ?? 0) > 0 ? 'status-chip--low' : ''}`}
          onClick={() => setDevicesOpen((open) => !open)}
          whileTap={{ scale: 0.97 }}
          aria-expanded={devicesOpen}
          aria-label={devicesConnected
            ? `Devices, lowest battery ${devices?.lowestPercentage}%. Show every device.`
            : 'Device batteries are unavailable. Show every device.'}
        >
          <DeviceIcon kind={lowestDevice(devices?.devices)?.kind ?? 'device'} />
          <span className="status-chip__copy">
            <small>Devices</small>
            <strong>{devicesConnected ? `${devices?.lowestPercentage}%` : '—'}</strong>
          </span>
          <ChevronUp size={14} className={`status-chip__caret ${devicesOpen ? 'status-chip__caret--open' : ''}`} />
        </motion.button>

        {devicesOpen && (
          <div className="status-popover" role="dialog" aria-label="Device batteries">
            {(devices?.devices.length ?? 0) === 0 ? (
              <p className="status-popover__empty">{devices?.message ?? 'No devices are configured.'}</p>
            ) : (
              <ul className="status-popover__list">
                {devices?.devices.map((device) => (
                  <li key={device.id} className={device.isLow ? 'status-device--low' : ''}>
                    <DeviceIcon kind={device.kind} />
                    <span className="status-device__copy">
                      <span>{device.displayName}</span>
                      <small>Since last update: {formatTimeAgo(device.lastUpdatedAt) ?? 'N/A'}</small>
                    </span>
                    <strong>{device.percentage === null ? 'N/A' : `${device.percentage}%`}</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="status-chip status-chip--static status-chip--bins">
        <BinBag collection={binDay.today ?? binDay.next} dimmed={binDay.today === null} />
        <span className="status-chip__copy">
          <small>{binDay.today ? 'Bins today' : `Bins ${binDay.nextDayLabel}`}</small>
          <strong>{(binDay.today ?? binDay.next).label}</strong>
        </span>
      </div>

    </aside>
  )
}

function lowestDevice(devices: DeviceBattery[] | undefined): DeviceBattery | undefined {
  const readable = devices?.filter((device) => device.percentage !== null) ?? []
  if (readable.length === 0) return undefined
  return readable.reduce((lowest, device) =>
    (device.percentage ?? 100) < (lowest.percentage ?? 100) ? device : lowest)
}

function DeviceIcon({ kind }: { kind: string }) {
  const size = 19
  const strokeWidth = 1.8
  if (kind === 'phone') return <Smartphone size={size} strokeWidth={strokeWidth} />
  if (kind === 'watch') return <Watch size={size} strokeWidth={strokeWidth} />
  if (kind === 'tablet') return <Tablet size={size} strokeWidth={strokeWidth} />
  if (kind === 'laptop') return <Laptop size={size} strokeWidth={strokeWidth} />
  return <BatteryLow size={size} strokeWidth={strokeWidth} />
}

function BinBag({ collection, dimmed }: { collection: BinCollection; dimmed: boolean }) {
  return (
    <svg
      className={`bin-bag ${dimmed ? 'bin-bag--dimmed' : ''}`}
      viewBox="0 0 24 24"
      width="21"
      height="21"
      aria-hidden="true"
    >
      <path
        d="M8.2 6.4h7.6l2 12.1a1.6 1.6 0 0 1-1.6 1.9H7.8a1.6 1.6 0 0 1-1.6-1.9Z"
        fill={collection.bagColour}
        stroke={collection.bagOutline}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M9.6 6.4c0-2 1-3.4 2.4-3.4s2.4 1.4 2.4 3.4"
        fill="none"
        stroke={collection.bagOutline}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}
