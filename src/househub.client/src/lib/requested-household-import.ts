import {
  mergeWarrantyRecords,
  type WarrantyRecord,
} from './warranties'
import {
  type PetHouseholdState,
  type PetProfile,
  type PetReminder,
} from './pets'

/**
 * This file intentionally contains only the household details explicitly supplied
 * by this House Hub's owner. Nothing imports it from application startup, so these
 * records are never seeded into unrelated installations.
 */

export const requestedMachineWarranties: WarrantyRecord[] = [
  {
    id: 'imported-warranty-bosch-washing-machine-2025-11-28',
    name: 'Bosch Washing Machine',
    place: '',
    retailer: 'Oxford House',
    purchased: '2025-11-28',
    expires: '2030-11-28',
    length: '5 years',
    documents: [],
  },
  {
    id: 'imported-warranty-jamie-mattress-2024-04-27',
    name: 'Jamie Mattress',
    place: '',
    retailer: 'OSS',
    purchased: '2024-04-27',
    expires: '2029-04-27',
    length: '5 years',
    documents: [],
  },
  {
    id: 'imported-warranty-bosch-dishwasher-2022-03-09',
    name: 'Bosch Dishwasher',
    place: '',
    retailer: 'Oxford House',
    purchased: '2022-03-09',
    expires: '2027-03-09',
    length: '5 years',
    documents: [],
  },
  {
    id: 'imported-warranty-smeg-tumble-dryer-2020-12-01',
    name: 'Smeg Tumble Dryer',
    place: '',
    retailer: 'Forestals',
    purchased: '2020-12-01',
    expires: '2022-12-01',
    length: '2 years',
    documents: [],
  },
  {
    id: 'imported-warranty-liebherr-fridge-2019-07-16',
    name: 'Liebherr Fridge',
    place: '',
    retailer: 'Vitel',
    purchased: '2019-07-16',
    expires: '2024-07-16',
    length: '5 years',
    documents: [],
  },
]

const baileyProfile: PetProfile = {
  id: 'imported-pet-bailey',
  name: 'Bailey',
  species: 'Dog',
  breed: '',
  birthDate: '',
}

const requestedBaileyCare = [
  { id: 'flea', title: 'Flea treatment', intervalMonths: null },
  { id: 'worming', title: 'Worming treatment', intervalMonths: null },
  { id: 'grooming', title: 'Grooming', intervalMonths: null },
  { id: 'yearly-booster', title: 'Yearly booster vaccine', intervalMonths: 12 },
  { id: 'sand-fly', title: 'Sand fly vaccine', intervalMonths: null },
] as const

export function mergeRequestedMachineWarranties(current: WarrantyRecord[]) {
  return mergeWarrantyRecords(current, requestedMachineWarranties)
}

export function mergeRequestedBaileyCare(current: PetHouseholdState): PetHouseholdState {
  const matchingPet = current.pets.find((pet) => canonicalName(pet.name) === 'bailey')
  const bailey = matchingPet ?? baileyProfile
  const existingTitles = new Set(
    current.reminders
      .filter((reminder) => reminder.petId === bailey.id)
      .map((reminder) => canonicalName(reminder.title)),
  )

  const additions: PetReminder[] = requestedBaileyCare
    .filter((reminder) => !existingTitles.has(canonicalName(reminder.title)))
    .map((reminder) => ({
      id: `imported-pet-bailey-${reminder.id}`,
      petId: bailey.id,
      title: reminder.title,
      intervalMonths: reminder.intervalMonths,
      nextDueDate: null,
      notes: 'Set the real treatment schedule before using this reminder.',
    }))

  return {
    pets: matchingPet ? current.pets : [...current.pets, bailey],
    records: [...current.records],
    reminders: [...current.reminders, ...additions],
  }
}

function canonicalName(value: string) {
  return value
    .trim()
    .toLocaleLowerCase('en-GB')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
