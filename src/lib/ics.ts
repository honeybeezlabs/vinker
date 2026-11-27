// One-lesson ICS file so the student can drop it into the phone calendar.
const pad = (n: number) => String(n).padStart(2, '0')
const utc = (d: Date) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')

export interface IcsLesson {
  uid: string
  startsAt: Date
  endsAt: Date
  title: string
  description?: string
}

export function buildIcs(lesson: IcsLesson, now = new Date()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Winker//Driving Lessons//HE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${lesson.uid}@hege.app`,
    `DTSTAMP:${utc(now)}`,
    `DTSTART:${utc(lesson.startsAt)}`,
    `DTEND:${utc(lesson.endsAt)}`,
    `SUMMARY:${escape(lesson.title)}`,
    ...(lesson.description ? [`DESCRIPTION:${escape(lesson.description)}`] : []),
    'BEGIN:VALARM',
    'TRIGGER:-PT1H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escape(lesson.title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.join('\r\n') + '\r\n'
}

export function downloadIcs(filename: string, ics: string) {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
