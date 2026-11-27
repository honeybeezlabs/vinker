// Read-only lookups against the Ministry of Transport's open data on data.gov.il.
// The API is public, needs no key and allows browser calls (CORS *), so this runs client-side.
import { t } from '@/i18n'

const API = 'https://data.gov.il/api/3/action/datastore_search'
const CARS = '053cea08-09bc-40ec-8f7a-156f0677aff3' // מספרי רישוי של כלי רכב פרטיים ומסחריים
const BIKES = 'bf9df4e2-d90d-4c0a-a400-19e15af8e95f' // מספרי רישוי של כלי רכב דו גלגליים

export interface GovVehicle {
  source: 'car' | 'motorcycle'
  plate: string
  make: string
  model: string
  year: number | null
  color: string | null
  fuel: string | null
  /** Annual test (רישוי) valid until, YYYY-MM-DD. Cars only. */
  testUntil: string | null
  /** A short name for the vehicle list: "מאזדה 3 2010". */
  label: string
}

async function query(resource: string, plate: number, signal?: AbortSignal) {
  const url = `${API}?resource_id=${resource}&limit=1&filters=${encodeURIComponent(JSON.stringify({ mispar_rechev: plate }))}`
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`data.gov.il ${res.status}`)
  const body = (await res.json()) as { success: boolean; result: { records: Array<Record<string, unknown>> } }
  return body.success ? body.result.records[0] ?? null : null
}

const str = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v).trim())
// "מזדה יפן" → "מזדה": the dataset appends the country of manufacture.
const COUNTRIES = /\s+(יפן|גרמניה|קוריאה|צרפת|איטליה|ארה"ב|ארהב|צ'כיה|ספרד|בריטניה|אנגליה|שבדיה|סין|הודו|טורקיה|תאילנד|רומניה|מכסיקו|מקסיקו|טאיוואן|הונגריה|אוסטריה|בלגיה|פולין|סלובקיה|ישראל|קנדה|דרום אפריקה|ברזיל|מרוקו)$/

/** Look a plate up in the car registry, then the motorcycle registry. Null when not found. */
export async function lookupPlate(input: string, signal?: AbortSignal): Promise<GovVehicle | null> {
  const digits = input.replace(/\D/g, '')
  if (digits.length < 5 || digits.length > 8) return null
  const plate = Number(digits)

  const car = await query(CARS, plate, signal)
  if (car) {
    const make = (str(car.tozeret_nm) ?? '').replace(COUNTRIES, '')
    const model = str(car.kinuy_mishari) ?? str(car.degem_nm) ?? ''
    const year = Number(car.shnat_yitzur) || null
    return {
      source: 'car', plate: digits, make, model, year,
      color: str(car.tzeva_rechev), fuel: str(car.sug_delek_nm),
      testUntil: str(car.tokef_dt)?.slice(0, 10) ?? null,
      label: [make, model, year].filter(Boolean).join(' '),
    }
  }
  const bike = await query(BIKES, plate, signal)
  if (bike) {
    const make = (str(bike.tozeret_nm) ?? '').replace(COUNTRIES, '')
    const model = str(bike.degem_nm) ?? ''
    const year = Number(bike.shnat_yitzur) || null
    return {
      source: 'motorcycle', plate: digits, make, model, year,
      color: null, fuel: str(bike.sug_delek_nm), testUntil: null,
      label: [make, model, year].filter(Boolean).join(' '),
    }
  }
  return null
}

/** "16.9" in the ministry's notation is sixteen years and nine months. */
export function formatMinistryAge(age: number | string | null | undefined): string {
  if (age == null || age === '') return ''
  const v = Number(age)
  const years = Math.floor(v)
  const months = Math.round((v - years) * 10)
  return months ? t('vehicles.ministryAge', { years, count: months }) : `${years}`
}
