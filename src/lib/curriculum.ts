// The curriculum per vehicle track. Skills carry a `track`: 'all' applies to every student,
// the others only to students whose licence class is taught on that kind of vehicle.
import { supabase, type Skill } from './supabase'
import { unwrap } from './api'
import type { Track } from './domain'

export type SkillTrack = 'all' | Track
export const SKILL_TRACKS: readonly SkillTrack[] = ['all', 'car', 'moto', 'heavy', 'bus', 'tractor']

export async function addTrackSkill(instructorId: string, track: SkillTrack, area: string, title: string, sort: number): Promise<Skill> {
  return unwrap(await supabase.from('skills').insert({ instructor_id: instructorId, track, area, title, sort }).select().single())
}

/** Skills grouped by track in a fixed order; empty tracks are left out. */
export function groupByTrack(skills: Skill[]): Array<{ track: SkillTrack; skills: Skill[] }> {
  return SKILL_TRACKS
    .map((track) => ({ track, skills: skills.filter((k) => k.track === track) }))
    .filter((g) => g.skills.length > 0)
}
