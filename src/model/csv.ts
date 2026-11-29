import type { Plan } from './types'
import type { SimResult } from './engine'
import { cfLines, plLines, periodValue } from './lines'

/** 年次（または月次）の表を CSV にする。金額は円 */
export function toCsv(plan: Plan, res: SimResult, monthly = false): string {
  const cols = monthly ? res.months.map((m) => m.ym) : res.years.map((y) => y.label)
  const rows: string[][] = [['区分', '項目', ...cols]]
  const add = (sec: string, lines: ReturnType<typeof plLines>) => {
    for (const l of lines) {
      const vals = monthly ? res.months.map((_, i) => periodValue(res, l.key, null, i)) : res.years.map((y) => periodValue(res, l.key, y.year))
      rows.push([sec, (l.kind === 'sub' ? '  ' : '') + l.label, ...vals.map((v) => String(Math.round(v)))])
    }
  }
  add('損益', plLines(plan))
  add('資金', cfLines(plan))
  return '﻿' + rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\r\n')
}

export function download(name: string, body: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
