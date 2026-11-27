// The team day's pure parts: lanes, hours, the day in the address. No network here (unit-tested).

export type TeamRole = 'owner' | 'instructor' | 'employee'
export interface TeamMember { instructor_id: string; full_name: string; role: TeamRole; is_me: boolean }
export interface TeamLesson {
  lesson_id: string; instructor_id: string; instructor_name: string; student_id: string; student_name: string
  starts_at: string; ends_at: string; kind: string; status: string; vehicle_name: string | null
}

/** Minutes of the lessons, as hours with one decimal ("4.5"). */
export function teachingHours(lessons: readonly Pick<TeamLesson, 'starts_at' | 'ends_at'>[]): number {
  const minutes = lessons.reduce((n, l) => n + (new Date(l.ends_at).getTime() - new Date(l.starts_at).getTime()) / 60000, 0)
  return Math.round((minutes / 60) * 10) / 10
}

/** One lane per instructor, in the team's order (me first), each with its lessons in time order. */
export function lanesFor(team: readonly TeamMember[], lessons: readonly TeamLesson[]) {
  const known = new Set(team.map((m) => m.instructor_id))
  const lanes = team.map((m) => ({ member: m, lessons: lessons.filter((l) => l.instructor_id === m.instructor_id) }))
  // A lesson of someone no longer on the team list (released a moment ago) still shows, under its name.
  for (const l of lessons) {
    if (known.has(l.instructor_id)) continue
    known.add(l.instructor_id)
    lanes.push({ member: { instructor_id: l.instructor_id, full_name: l.instructor_name, role: 'instructor', is_me: false }, lessons: lessons.filter((x) => x.instructor_id === l.instructor_id) })
  }
  for (const lane of lanes) lane.lessons.sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  return lanes
}

/** A `?day=YYYY-MM-DD` query value, or null when it is missing or not a real date. */
export function parseDayKey(q: unknown): string | null {
  const v = Array.isArray(q) ? q[0] : q
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
  const d = new Date(`${v}T12:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v
}
