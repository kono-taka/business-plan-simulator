/**
 * 感応度: どの変数が結果にいちばん効くか。
 * 各変数だけを ±10% 動かしたときの、最終年度の営業利益と、期間中の最低資金の変化を出す。
 */
import type { Plan } from './types'
import { simulate } from './engine'
import { applyAdjust, NO_ADJUST, type Adjust } from './adjust'

export interface SensRow {
  key: keyof Adjust
  label: string
  /** +10% のときの差 */
  up: { profit: number; cash: number }
  /** −10% のときの差 */
  down: { profit: number; cash: number }
}

const DRIVERS: { key: keyof Adjust; label: string }[] = [
  { key: 'price', label: '値段' },
  { key: 'volume', label: '売れる数' },
  { key: 'churn', label: 'やめる割合' },
  { key: 'cogs', label: '仕入れ・材料' },
  { key: 'staff', label: '人にかかるお金' },
  { key: 'fixed', label: '毎月の支払い' },
  { key: 'invest', label: '始めるときのお金' },
]

export function sensitivity(plan: Plan, step = 10): SensRow[] {
  const base = simulate(plan).kpis
  const hasSubs = plan.revenues.some((r) => r.kind === 'subscription')
  const hasInv = plan.investments.length > 0
  return DRIVERS.filter((d) => (d.key !== 'churn' || hasSubs) && (d.key !== 'invest' || hasInv))
    .map((d) => {
      const run = (v: number) => {
        const k = simulate(applyAdjust(plan, { ...NO_ADJUST, [d.key]: v })).kpis
        return { profit: k.lastOperatingProfit - base.lastOperatingProfit, cash: k.minCash - base.minCash }
      }
      return { key: d.key, label: d.label, up: run(step), down: run(-step) }
    })
    .sort((a, b) => Math.max(Math.abs(b.up.profit), Math.abs(b.down.profit)) - Math.max(Math.abs(a.up.profit), Math.abs(a.down.profit)))
}
