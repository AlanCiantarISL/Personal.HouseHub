import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  BatteryMedium,
  Bot,
  LoaderCircle,
  Power,
  RefreshCw,
  Snowflake,
  Thermometer,
  WifiOff,
} from 'lucide-react'
import { apiRequest } from '../../api/client'
import type {
  HomeAssistantQuickControl,
  HomeAssistantQuickControlsSnapshot,
} from '../../api/types'
import { useToast } from '../../components/feedback/ToastProvider'
import { Dialog } from '../../components/overlays/Dialog'
import { Button } from '../../components/ui/Button'
import { useParentMode } from '../parent-mode/ParentModeContext'

interface HomeAssistantQuickMenuProps {
  open: boolean
  onClose: () => void
}

export function HomeAssistantQuickMenu({ open, onClose }: HomeAssistantQuickMenuProps) {
  const controls = useQuery({
    queryKey: ['home-assistant', 'quick-controls'],
    queryFn: () => apiRequest<HomeAssistantQuickControlsSnapshot>('/api/integrations/home-assistant/quick-controls'),
    enabled: open,
    refetchInterval: open ? 15_000 : false,
  })
  const [busyControlIds, setBusyControlIds] = useState<Set<string>>(new Set())
  const parentMode = useParentMode()
  const { showToast } = useToast()

  const setControl = async (control: HomeAssistantQuickControl) => {
    if (!parentMode.active || !parentMode.token) {
      onClose()
      showToast('Parent Mode expired. Unlock it, then open Quick action again.', 'info')
      parentMode.openUnlock()
      return
    }

    const enabled = !control.isOn
    setBusyControlIds((current) => new Set(current).add(control.id))
    try {
      await apiRequest<void>(`/api/integrations/home-assistant/quick-controls/${encodeURIComponent(control.id)}`, {
        method: 'POST',
        body: JSON.stringify({ enabled }),
        parentModeToken: parentMode.token,
      })
      showToast(getSuccessMessage(control, enabled), 'success')
      await controls.refetch()
    } catch (error) {
      showToast(error instanceof Error ? error.message : `${control.displayName} could not be changed.`, 'error')
    } finally {
      setBusyControlIds((current) => {
        const next = new Set(current)
        next.delete(control.id)
        return next
      })
    }
  }

  const climateControls = controls.data?.controls.filter((control) => control.kind === 'Climate') ?? []
  const vacuumControls = controls.data?.controls.filter((control) => control.kind === 'Vacuum') ?? []
  const description = controls.data?.state === 'Connected'
    ? 'Live controls from Home Assistant'
    : 'Fast controls for the rooms and robots you use most'

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Quick action"
      description={description}
      className="home-controls-dialog"
    >
      {controls.isLoading ? (
        <QuickControlsSkeleton />
      ) : controls.isError ? (
        <QuickControlsUnavailable
          message={controls.error instanceof Error ? controls.error.message : 'House Hub could not reach Home Assistant.'}
          retry={() => void controls.refetch()}
        />
      ) : controls.data?.state !== 'Connected' || controls.data.controls.length === 0 ? (
        <QuickControlsUnavailable
          message={controls.data?.message ?? 'No Home Assistant quick controls have been configured yet.'}
          retry={() => void controls.refetch()}
        />
      ) : (
        <div className="home-control-groups">
          {climateControls.length > 0 && (
            <ControlGroup title="Air conditioning" detail="Tap once to turn a room on or off" className="home-control-grid--climate">
              {climateControls.map((control) => (
                <HomeControlCard
                  key={control.id}
                  control={control}
                  busy={busyControlIds.has(control.id)}
                  onToggle={() => void setControl(control)}
                />
              ))}
            </ControlGroup>
          )}
          {vacuumControls.length > 0 && (
            <ControlGroup title="Vacuum cleaners" detail="Start cleaning or send a robot back to its dock" className="home-control-grid--vacuum">
              {vacuumControls.map((control) => (
                <HomeControlCard
                  key={control.id}
                  control={control}
                  busy={busyControlIds.has(control.id)}
                  onToggle={() => void setControl(control)}
                />
              ))}
            </ControlGroup>
          )}
        </div>
      )}
    </Dialog>
  )
}

function ControlGroup({
  title,
  detail,
  className,
  children,
}: {
  title: string
  detail: string
  className: string
  children: React.ReactNode
}) {
  return (
    <section className="home-control-group">
      <header>
        <strong>{title}</strong>
        <small>{detail}</small>
      </header>
      <div className={`home-control-grid ${className}`}>{children}</div>
    </section>
  )
}

function HomeControlCard({
  control,
  busy,
  onToggle,
}: {
  control: HomeAssistantQuickControl
  busy: boolean
  onToggle: () => void
}) {
  const isClimate = control.kind === 'Climate'
  const Icon = isClimate ? Snowflake : Bot
  const actionLabel = isClimate
    ? control.isOn ? 'Turn off' : 'Turn on'
    : control.isOn ? 'Return to dock' : 'Start'
  const stateLabel = control.isAvailable ? humaniseState(control.state, control.kind) : 'Unavailable'

  return (
    <article
      className={`home-control-card home-control-card--${control.kind.toLowerCase()} ${control.isOn ? 'home-control-card--on' : ''} ${!control.isAvailable ? 'home-control-card--unavailable' : ''}`.trim()}
      aria-busy={busy}
    >
      <header className="home-control-card__header">
        <span><Icon size={23} strokeWidth={1.8} /></span>
        <div>
          <strong>{control.displayName}</strong>
          <small aria-live="polite">{stateLabel}</small>
        </div>
      </header>

      <div className="home-control-card__reading">
        {isClimate ? (
          <>
            <div className="home-control-card__temperature">
              <strong>{formatTemperature(control.targetTemperatureC)}</strong>
              <small>Set temperature</small>
            </div>
            <div className="home-control-card__secondary-reading">
              <Thermometer size={15} />
              <span>Room {formatTemperature(control.currentTemperatureC)}</span>
            </div>
          </>
        ) : (
          <div className="home-control-card__vacuum-reading">
            <strong>{stateLabel}</strong>
            <small>
              <BatteryMedium size={15} />
              {control.batteryPercentage === null ? 'Battery unavailable' : `${Math.round(control.batteryPercentage)}% battery`}
            </small>
          </div>
        )}
      </div>

      <button
        type="button"
        className="home-control-switch"
        role="switch"
        aria-checked={control.isOn}
        aria-label={`${actionLabel} ${control.displayName}`}
        disabled={!control.isAvailable || busy}
        onClick={onToggle}
      >
        <span className="home-control-switch__track" aria-hidden="true"><i /></span>
        <strong>{busy ? 'Sending…' : actionLabel}</strong>
        {busy ? <LoaderCircle className="button__spinner" size={18} /> : <Power size={18} />}
      </button>
    </article>
  )
}

function QuickControlsSkeleton() {
  return (
    <div className="home-controls-skeleton" aria-busy="true" aria-label="Loading Home Assistant controls">
      {Array.from({ length: 5 }, (_, index) => <div className="skeleton" key={index} />)}
    </div>
  )
}

function QuickControlsUnavailable({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="home-controls-unavailable">
      <span><WifiOff size={36} /></span>
      <strong>Quick controls are unavailable</strong>
      <p>{message}</p>
      <Button variant="secondary" icon={<RefreshCw size={17} />} onClick={retry}>Try again</Button>
    </div>
  )
}

function formatTemperature(value: number | null) {
  return value === null ? '—' : `${Math.round(value * 10) / 10}°C`
}

function humaniseState(state: string, kind: HomeAssistantQuickControl['kind']) {
  const normalised = state.trim().toLowerCase()
  if (kind === 'Climate') {
    const climateStates: Record<string, string> = {
      cool: 'Cooling',
      heat: 'Heating',
      heat_cool: 'Auto',
      fan_only: 'Fan only',
      dry: 'Drying',
      off: 'Off',
    }
    if (climateStates[normalised]) return climateStates[normalised]
  }

  const vacuumStates: Record<string, string> = {
    cleaning: 'Cleaning',
    docked: 'Docked',
    returning: 'Returning to dock',
    paused: 'Paused',
    idle: 'Ready',
    error: 'Needs attention',
  }
  if (vacuumStates[normalised]) return vacuumStates[normalised]

  return normalised
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase()) || 'Unknown'
}

function getSuccessMessage(control: HomeAssistantQuickControl, enabled: boolean) {
  if (control.kind === 'Vacuum') {
    return enabled
      ? `${control.displayName} is starting.`
      : `${control.displayName} is returning to its dock.`
  }
  return `${control.displayName} was turned ${enabled ? 'on' : 'off'}.`
}
