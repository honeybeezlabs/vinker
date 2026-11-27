// The vehicles an instructor can put in a lesson, and the small rules that tie a vehicle to a class.
import { supabase, type Vehicle } from './supabase'
import { unwrap } from './api'
import { KIND_FOR_TRACK, licenceTrack } from './domain'

/** Active vehicles I may use: my own and, through RLS, the ones my school shares. */
export async function usableVehicles(): Promise<Vehicle[]> {
  return unwrap(await supabase.from('vehicles').select('*').eq('active', true).order('name'))
}

/** The kind of vehicle a class is taught on: A* motorcycle, C* truck, D* bus, 1 tractor, B car. */
export const kindForCategory = (category: string) => KIND_FOR_TRACK[licenceTrack(category)]

/** "CE" is written "C+E". */
export const classCode = (category: string) => (category === 'CE' ? 'C+E' : category)

/** Classes grouped by the vehicle they are taught on, in the order a picker shows them. */
export const CLASS_GROUPS: ReadonlyArray<{ kind: string; classes: readonly string[] }> = [
  { kind: 'car', classes: ['B'] },
  { kind: 'motorcycle', classes: ['A2', 'A1', 'A'] },
  { kind: 'truck', classes: ['C1', 'C', 'CE'] },
  { kind: 'bus', classes: ['D', 'D1', 'D2', 'D3'] },
  { kind: 'tractor', classes: ['1'] },
]
