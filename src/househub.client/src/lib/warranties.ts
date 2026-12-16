export interface WarrantyRecord {
  id: string
  name: string
  place: string
  retailer?: string
  purchased: string
  expires: string
  length: string
  serialNumber?: string
  notes?: string
  documents: string[]
}

export type WarrantyTone = 'danger' | 'warn' | 'good'

export interface WarrantyCoverageState {
  days: number
  label: string
  detail: string
  tone: WarrantyTone
}

const dayMilliseconds = 86_400_000

export function getWarrantyCoverageState(expires: string, today = new Date()): WarrantyCoverageState {
  const expiry = toLocalDate(expires)
  const base = startOfDay(today)
  const days = Math.round((expiry.getTime() - base.getTime()) / dayMilliseconds)

  if (days < 0) {
    return {
      days,
      label: 'Expired',
      detail: `Expired ${formatLargestDuration(Math.abs(days))} ago`,
      tone: 'danger',
    }
  }

  if (days === 0) {
    return { days, label: 'Expires today', detail: 'Expires today', tone: 'warn' }
  }

  if (days <= 60) {
    return {
      days,
      label: 'Expiring soon',
      detail: `Expires in ${formatLargestDuration(days)}`,
      tone: 'warn',
    }
  }

  return {
    days,
    label: 'Covered',
    detail: `Covered for ${formatLargestDuration(days)}`,
    tone: 'good',
  }
}

export function calculateWarrantyExpiry(purchased: string, warrantyYears: number) {
  if (!purchased || !Number.isFinite(warrantyYears) || warrantyYears <= 0) return ''

  const purchaseDate = toLocalDate(purchased)
  const expiry = new Date(
    purchaseDate.getFullYear() + Math.round(warrantyYears),
    purchaseDate.getMonth(),
    purchaseDate.getDate(),
  )
  return toDateInputValue(expiry)
}

export function parseWarrantyYears(length: string) {
  const value = Number.parseFloat(length)
  return Number.isFinite(value) && value > 0 ? value : 2
}

export function formatWarrantyLength(years: number) {
  const rounded = Math.max(1, Math.round(years))
  return `${rounded} ${rounded === 1 ? 'year' : 'years'}`
}

export function formatLargestDuration(days: number) {
  const wholeDays = Math.max(0, Math.floor(days))
  if (wholeDays >= 365) return pluralise(Math.floor(wholeDays / 365), 'year')
  if (wholeDays >= 30) return pluralise(Math.floor(wholeDays / 30), 'month')
  if (wholeDays >= 7) return pluralise(Math.floor(wholeDays / 7), 'week')
  return pluralise(wholeDays, 'day')
}

export function formatWarrantyDate(dateValue: string) {
  return toLocalDate(dateValue).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function canonicalRecordName(value: string) {
  return value
    .trim()
    .toLocaleLowerCase('en-GB')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function mergeWarrantyRecords(current: WarrantyRecord[], additions: WarrantyRecord[]) {
  const knownNames = new Set(current.map((record) => canonicalRecordName(record.name)))
  const merged = [...current]

  for (const addition of additions) {
    const nameKey = canonicalRecordName(addition.name)
    if (!nameKey || knownNames.has(nameKey)) continue
    knownNames.add(nameKey)
    merged.push(addition)
  }

  return merged
}

function toLocalDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return startOfDay(new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1))
}

function toDateInputValue(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function pluralise(value: number, unit: string) {
  return `${value} ${unit}${value === 1 ? '' : 's'}`
}
