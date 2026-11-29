/**
 * 逆算。「毎月いくら残したいか」から、必要な売上と数を出す。
 * 積み上げ（入力した見込み）と並べて、足りない分を見せるために使う。
 * 基準にするのは、軌道に乗ったころ（12か月目。計画がそれより短ければ最後の月）。
 */
import type { Plan } from './types'
import type { SimResult } from './engine'

export interface GoalStream {
  id: string
  /** 数えるもの。unit: 月に売れる数 / subscription: 契約数 */
  unit: 'quantity' | 'customers'
  /** いまの見込み */
  now: number
  /** 1つ増えたときに増える利益（値段 − 仕入れ − 売上に比例する経費 − 1つあたりの経費） */
  margin: number
  /** 目標に届くために必要な数（ほかの売上は入力どおりとして）。出せないときは null */
  need: number | null
}

export interface Goal {
  /** 毎月残したい額 */
  target: number
  /** 基準の月 */
  month: number
  /** その月の利益（税金を払う前） */
  profit: number
  /** 足りない額（0以下なら届いている） */
  gap: number
  /** その月に、売れても売れなくても出ていくお金（人件費＋固定の経費＋設備の月割り） */
  fixed: number
  /** 目標に届くために必要な月の売上（売上の中身の割合は入力どおりとして）。出せないときは null */
  needRevenue: number | null
  streams: GoalStream[]
}

export function goal(plan: Plan, res: SimResult): Goal | null {
  const target = plan.targetProfit ?? 0
  if (!(target > 0) || !res.months.length) return null
  const month = Math.min(11, res.months.length - 1)
  const m = res.months[month]
  const ratio = plan.costs.reduce((a, c, i) => a + (c.kind === 'ratio' && m.costBy[i] > 0 ? c.ratio : 0), 0) / 100
  const per = (basis: 'quantity' | 'customers') =>
    plan.costs.reduce((a, c, i) => a + (c.kind === 'per' && (c.basis ?? 'quantity') === basis && m.costBy[i] > 0 ? c.amount : 0), 0)
  const fixed = m.staff + plan.costs.reduce((a, c, i) => a + (c.kind === 'fixed' ? m.costBy[i] : 0), 0) + m.depreciation
  const gap = target - m.operatingProfit

  const streams: GoalStream[] = []
  plan.revenues.forEach((r, i) => {
    const s = m.streams[i]
    if (r.kind === 'fixed' || !s || s.price <= 0) return
    const unit = r.kind === 'unit' ? 'quantity' as const : 'customers' as const
    const now = unit === 'quantity' ? s.quantity : s.customers
    const margin = s.price * (1 - r.cogsRate / 100 - ratio) - per(unit)
    streams.push({ id: r.id, unit, now, margin, need: margin > 0 ? Math.max(0, now + gap / margin) : null })
  })

  const variable = m.revenue > 0 ? (m.cogs + plan.costs.reduce((a, c, i) => a + (c.kind !== 'fixed' && !(c.kind === 'per' && c.basis === 'headcount') ? m.costBy[i] : 0), 0)) / m.revenue : null
  const needRevenue = variable != null && variable < 1 ? Math.max(0, m.revenue + gap / (1 - variable)) : null
  return { target, month, profit: m.operatingProfit, gap, fixed, needRevenue, streams }
}
