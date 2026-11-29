import type { Ym } from './types'

export function ymToIndex(ym: Ym): number {
  const m = /^(\d{4})-(\d{1,2})$/.exec(ym ?? '')
  if (!m) return NaN
  return Number(m[1]) * 12 + (Number(m[2]) - 1)
}

export function indexToYm(i: number): Ym {
  const y = Math.floor(i / 12)
  const m = i - y * 12 + 1
  return `${y}-${String(m).padStart(2, '0')}`
}

export function addMonths(ym: Ym, n: number): Ym {
  return indexToYm(ymToIndex(ym) + n)
}

/** start から見て ym が何か月目か（0始まり）。start より前は負 */
export function monthsBetween(start: Ym, ym: Ym): number {
  return ymToIndex(ym) - ymToIndex(start)
}

export function isYm(v: unknown): v is Ym {
  return typeof v === 'string' && /^\d{4}-\d{2}$/.test(v) && Number(v.slice(5)) >= 1 && Number(v.slice(5)) <= 12
}

export function ymLabel(ym: Ym): string {
  const i = ymToIndex(ym)
  if (Number.isNaN(i)) return ''
  return `${Math.floor(i / 12)}年${(i % 12) + 1}月`
}

export function ymShort(ym: Ym): string {
  const i = ymToIndex(ym)
  return `${String(Math.floor(i / 12)).slice(2)}/${(i % 12) + 1}`
}

/** 今月の次の月（計画の初期値） */
export function nextMonth(d = new Date()): Ym {
  return indexToYm(d.getFullYear() * 12 + d.getMonth() + 1)
}
