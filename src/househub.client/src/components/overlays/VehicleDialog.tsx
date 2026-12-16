import { BatteryCharging, CarFront, Fan, Gauge } from 'lucide-react'
import type { VehicleSummary } from '../../api/types'
import { Button } from '../ui/Button'
import { Dialog } from './Dialog'

/**
 * Audi Q4 status and Parent Mode climate control.
 *
 * Parked here while the Q4 chip is out of the status bar and the Home Assistant Audi integration is
 * paused. Re-mount it from the status bar (or the Vehicle page) when the vehicle comes back; it
 * still matches the `VehicleSummary` the dashboard endpoint returns.
 */
export const unavailableVehicle: VehicleSummary = {
  state: 'NotConfigured',
  message: 'Vehicle status is waiting for Home Assistant.',
  displayName: 'Audi Q4',
  batteryPercentage: null,
  rangeKm: null,
  chargingState: null,
  isPluggedIn: null,
  climateState: null,
  lastUpdatedAt: null,
  canStartClimate: false,
  canStopClimate: false,
}

export function VehicleDialog({
  vehicle,
  open,
  busy,
  onClose,
  onClimateChange,
}: {
  vehicle: VehicleSummary
  open: boolean
  busy: boolean
  onClose: () => void
  onClimateChange: (enabled: boolean) => void
}) {
  const connected = vehicle.state === 'Connected' && vehicle.batteryPercentage !== null
  const climateRunning = isClimateRunning(vehicle.climateState)
  const canControlClimate = climateRunning ? vehicle.canStopClimate : vehicle.canStartClimate

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={vehicle.displayName}
      description={connected ? 'Live vehicle status from Home Assistant' : 'Waiting for the Audi entity in Home Assistant'}
      className="vehicle-dialog"
    >
      {connected ? (
        <div className="vehicle-dialog__content">
          <section className="vehicle-battery-hero">
            <span><BatteryCharging size={31} /></span>
            <div><small>Battery</small><strong>{vehicle.batteryPercentage}%</strong></div>
            <div className="vehicle-battery-hero__bar"><i style={{ width: `${Math.min(Math.max(vehicle.batteryPercentage ?? 0, 0), 100)}%` }} /></div>
          </section>
          <div className="vehicle-facts">
            <div><Gauge size={20} /><span><small>Range</small><strong>{vehicle.rangeKm === null ? '—' : `${Math.round(vehicle.rangeKm)} km`}</strong></span></div>
            <div><BatteryCharging size={20} /><span><small>Charging</small><strong>{humaniseVehicleState(vehicle.chargingState)}</strong></span></div>
            <div><Fan size={20} /><span><small>Climate</small><strong>{humaniseVehicleState(vehicle.climateState)}</strong></span></div>
          </div>
          <section className="vehicle-climate-control">
            <div><strong>Pre-condition the car</strong><p>Climate commands are protected by Parent Mode.</p></div>
            <Button
              busy={busy}
              disabled={!canControlClimate}
              onClick={() => onClimateChange(!climateRunning)}
              icon={<Fan size={18} />}
            >
              {climateRunning ? 'Stop climate' : 'Start climate'}
            </Button>
          </section>
          {!canControlClimate && <p className="vehicle-control-note">This climate action is not configured in Home Assistant yet.</p>}
          {vehicle.lastUpdatedAt && <p className="vehicle-last-updated">Updated {formatVehicleUpdatedAt(vehicle.lastUpdatedAt)}</p>}
        </div>
      ) : (
        <div className="vehicle-unavailable">
          <span><CarFront size={40} /></span>
          <strong>Vehicle data is unavailable</strong>
          <p>{vehicle.message ?? 'Home Assistant is not currently receiving data from the Audi.'}</p>
        </div>
      )}
    </Dialog>
  )
}

function isClimateRunning(state: string | null) {
  const normalised = state?.trim().toLowerCase() ?? ''
  return normalised !== '' && !['off', 'inactive', 'not active', 'unknown', 'unavailable'].includes(normalised)
}

function humaniseVehicleState(state: string | null) {
  if (!state || ['unknown', 'unavailable'].includes(state.toLowerCase())) return 'Unavailable'
  return state
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function formatVehicleUpdatedAt(value: string) {
  const updatedAt = new Date(value)
  if (Number.isNaN(updatedAt.getTime())) return 'recently'
  return updatedAt.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
