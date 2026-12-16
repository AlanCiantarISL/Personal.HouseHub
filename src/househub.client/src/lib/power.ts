/**
 * Formats an instantaneous power reading for the status bar, which has room for roughly four
 * characters. The API always supplies watts, so the unit choice happens here.
 */
export function formatWatts(watts: number): string {
  if (Math.abs(watts) < 1000) return `${Math.round(watts)} W`
  const kilowatts = watts / 1000
  return `${Math.abs(kilowatts) >= 10 ? Math.round(kilowatts) : Number(kilowatts.toFixed(1))} kW`
}
