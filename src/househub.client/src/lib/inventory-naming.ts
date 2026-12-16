/** Preserve names and aisle numbers in inventory records imported by older versions. */
export function stripLegacyAislePrefix(value: string) {
  return value.replace(/^\s*\[\s*aisle\b[^\]]*\]\s*/i, '').trim()
}

export function readLegacyPamaAisle(value: string) {
  const match = value.match(/^\s*\[\s*aisle\s+(\d+)\s*\]/i)
  const aisle = match ? Number(match[1]) : undefined
  return Number.isInteger(aisle) && Number(aisle) >= 0 ? aisle : undefined
}
