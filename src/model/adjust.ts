/**
 * 「もしも」の調整。プランそのものは変えずに、主要な変数をまとめて上げ下げする。
 * 値は % の増減（+10 = 1.1倍）。
 */
import type { Plan } from './types'

export interface Adjust {
  price: number
  volume: number
  churn: number
  cogs: number
  staff: number
  fixed: number
  invest: number
  delay: number
}

export const NO_ADJUST: Adjust = { price: 0, volume: 0, churn: 0, cogs: 0, staff: 0, fixed: 0, invest: 0, delay: 0 }

export const ADJUST_LABELS: { key: keyof Adjust; label: string; help: string; min: number; max: number; step: number; unit: string }[] = [
  { key: 'price', label: '値段', help: '値段・月額・毎月決まった売上をまとめて上げ下げ', min: -50, max: 50, step: 5, unit: '%' },
  { key: 'volume', label: '売れる数', help: '売れる数・新規契約数・最初の契約数をまとめて上げ下げ', min: -50, max: 50, step: 5, unit: '%' },
  { key: 'churn', label: 'やめる割合', help: '月額サービスをやめる割合を上げ下げ（+50% なら 2% → 3%）', min: -50, max: 100, step: 10, unit: '%' },
  { key: 'cogs', label: '仕入れ・材料', help: '売れた分だけかかるお金の割合をまとめて上げ下げ（+10% なら 30% → 33%）', min: -50, max: 50, step: 5, unit: '%' },
  { key: 'staff', label: '人にかかるお金', help: '給与をまとめて上げ下げ', min: -50, max: 50, step: 5, unit: '%' },
  { key: 'fixed', label: '毎月の支払い', help: '家賃や広告など、毎月の支払いをまとめて上げ下げ', min: -50, max: 50, step: 5, unit: '%' },
  { key: 'invest', label: '始めるときのお金', help: '設備や内装など、まとめて払うお金を上げ下げ', min: -50, max: 100, step: 10, unit: '%' },
  { key: 'delay', label: '売上の始まり', help: '売上の立ち上がりを何か月遅らせるか', min: 0, max: 12, step: 1, unit: 'か月' },
]

export function isAdjusted(a: Adjust): boolean {
  return Object.values(a).some((v) => v !== 0)
}

export function applyAdjust(plan: Plan, a: Adjust): Plan {
  if (!isAdjusted(a)) return plan
  const f = (v: number) => 1 + v / 100
  const shift = (ym: string) => {
    if (!a.delay) return ym
    const [y, m] = ym.split('-').map(Number)
    const n = y * 12 + (m - 1) + a.delay
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`
  }
  return {
    ...plan,
    revenues: plan.revenues.map((r) => ({
      ...r,
      start: shift(r.start),
      price: r.price * f(a.price),
      amount: r.amount * f(a.price),
      quantity: r.quantity * f(a.volume),
      // 数量を分解しているときは、先頭の数字を動かす（掛け算なので全体が同じ割合で動く）
      ...(r.factors?.length ? { factors: r.factors.map((x, i) => (i === 0 ? { ...x, value: x.value * f(a.volume) } : x)) } : {}),
      newCustomers: r.newCustomers * f(a.volume),
      customers0: r.customers0 * f(a.volume),
      churnRate: Math.min(100, r.churnRate * f(a.churn)),
      cogsRate: Math.min(100, r.cogsRate * f(a.cogs)),
    })),
    staff: plan.staff.map((s) => ({ ...s, monthlySalary: s.monthlySalary * f(a.staff) })),
    costs: plan.costs.map((c) => ({ ...c, amount: c.amount * f(a.fixed), ratio: c.ratio * f(a.fixed) })),
    investments: plan.investments.map((i) => ({ ...i, amount: i.amount * f(a.invest) })),
  }
}
