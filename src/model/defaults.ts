import type { CostItem, Factor, Injection, Investment, Loan, Plan, RevenueStream, StaffRole, Entity } from './types'
import { isYm, nextMonth, ymToIndex } from './month'

let seq = 0
export function uid(prefix = 'x'): string {
  seq = (seq + 1) % 1e6
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export function newRevenue(start: string, kind: RevenueStream['kind'] = 'unit', p: Partial<RevenueStream> = {}): RevenueStream {
  return {
    id: uid('r'), name: kind === 'subscription' ? '月額サービス' : kind === 'fixed' ? '固定の売上' : '商品・サービス',
    kind, start, price: kind === 'subscription' ? 5000 : 3000, priceGrowth: 0, quantity: 100, quantityGrowth: 0,
    rampMonths: 0, customers0: 0, newCustomers: 10, newCustomersGrowth: 0, churnRate: 3, amount: 300000,
    amountGrowth: 0, cogsRate: kind === 'unit' ? 30 : 0, ...p,
  }
}

export function newFactor(name: string, value: number, unit: string, p: Partial<Factor> = {}): Factor {
  return { id: uid('f'), name, value, unit, growth: 0, ...p }
}

export function newStaff(start: string, p: Partial<StaffRole> = {}, entity: Entity = 'corp'): StaffRole {
  return { id: uid('s'), name: 'スタッフ', count: 1, monthlySalary: 250000, raise: 0, bonusMonths: 0, welfareRate: entity === 'corp' ? 15 : 0, start, ...p }
}

export function newCost(start: string, kind: CostItem['kind'] = 'fixed', p: Partial<CostItem> = {}): CostItem {
  return { id: uid('c'), name: kind === 'ratio' ? '広告費' : kind === 'per' ? '送料' : '家賃', kind, amount: kind === 'per' ? 500 : 100000, growth: 0, ratio: 5, ...(kind === 'per' ? { basis: 'quantity' as const } : {}), start, ...p }
}

export function newInvestment(month: string, p: Partial<Investment> = {}): Investment {
  return { id: uid('i'), name: '設備', amount: 1000000, month, usefulLife: 5, ...p }
}

export function newLoan(month: string, p: Partial<Loan> = {}): Loan {
  return { id: uid('l'), name: '借入', amount: 5000000, month, rate: 2, years: 7, graceMonths: 0, ...p }
}

export function newInjection(month: string, p: Partial<Injection> = {}): Injection {
  return { id: uid('j'), name: '出資', kind: 'equity', amount: 1000000, month, ...p }
}

export const ENTITY_DEFAULTS: Record<Entity, { taxRate: number; minTax: number; welfareRate: number }> = {
  corp: { taxRate: 30, minTax: 70000, welfareRate: 15 },
  sole: { taxRate: 20, minTax: 0, welfareRate: 0 },
}

export function blankPlan(p: Partial<Plan> = {}): Plan {
  const start = p.startMonth ?? nextMonth()
  return {
    version: 1, id: uid('p'), name: '標準', businessName: '新しい事業', description: '', entity: 'corp', startMonth: start, years: 5,
    taxRate: 30, minTax: 70000, initialCash: 3000000, receivableMonths: 0, payableMonths: 0,
    revenues: [newRevenue(start)], staff: [], costs: [newCost(start)], investments: [], loans: [], injections: [],
    notes: '', updatedAt: Date.now(), ...p,
  }
}

// ---------------------------------------------------------------------------
// どんなJSONが来ても壊れないように整える（AIの出力・共有リンク・古い保存データ）
// ---------------------------------------------------------------------------
type AnyObj = Record<string, unknown>
const isObj = (v: unknown): v is AnyObj => typeof v === 'object' && v !== null && !Array.isArray(v)
function num(v: unknown, d: number, min = -Infinity, max = Infinity): number {
  const n = typeof v === 'string' ? Number(v.replace(/[,，円%％\s]/g, '')) : typeof v === 'number' ? v : NaN
  if (!Number.isFinite(n)) return d
  return Math.min(max, Math.max(min, n))
}
const str = (v: unknown, d: string) => (typeof v === 'string' ? v.slice(0, 200) : d)
function ym(v: unknown, d: string): string {
  if (isYm(v)) return v
  if (typeof v === 'string') {
    const m = /^(\d{4})[-/年.](\d{1,2})/.exec(v)
    if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${m[1]}-${m[2].padStart(2, '0')}`
  }
  return d
}
const optYm = (v: unknown) => (v == null || v === '' ? undefined : ym(v, '') || undefined)
const arr = (v: unknown): AnyObj[] => (Array.isArray(v) ? v.filter(isObj).slice(0, 50) : [])
const pick = <T extends string>(v: unknown, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d)

export function normalizePlan(raw: unknown): Plan {
  const o = isObj(raw) ? raw : {}
  const entity = pick(o.entity, ['corp', 'sole'] as const, 'corp')
  const ed = ENTITY_DEFAULTS[entity]
  const startMonth = ym(o.startMonth, nextMonth())
  const base = blankPlan({ startMonth })
  const S = startMonth
  return {
    version: 1,
    id: str(o.id, base.id) || base.id,
    name: str(o.name, '標準') || '標準',
    businessName: str(o.businessName, '新しい事業') || '新しい事業',
    description: str(o.description, ''),
    entity,
    startMonth,
    years: Math.round(num(o.years, 5, 1, 10)),
    taxRate: num(o.taxRate, ed.taxRate, 0, 70),
    minTax: num(o.minTax, ed.minTax, 0),
    initialCash: num(o.initialCash, 0, 0),
    receivableMonths: Math.round(num(o.receivableMonths, 0, 0, 6)),
    payableMonths: Math.round(num(o.payableMonths, 0, 0, 6)),
    revenues: arr(o.revenues).map((r) => {
      const kind = pick(r.kind, ['unit', 'subscription', 'fixed'] as const, 'unit')
      const d = newRevenue(S, kind)
      const season = Array.isArray(r.seasonality) && r.seasonality.length === 12 ? r.seasonality.map((x) => num(x, 100, 0, 1000)) : undefined
      const factors: Factor[] = kind === 'fixed' ? [] : arr(r.factors).slice(0, 8).map((f) => {
        const fd = newFactor('数字', 1, '')
        return { id: str(f.id, fd.id) || fd.id, name: str(f.name, fd.name), value: num(f.value, 1, 0), unit: str(f.unit, '').slice(0, 12), growth: num(f.growth, 0, -100, 10000), ...(f.op === 'div' ? { op: 'div' as const } : {}) }
      })
      const capacity = num(r.capacity, 0, 0)
      return {
        id: str(r.id, d.id) || d.id, name: str(r.name, d.name), kind, start: ym(r.start, S),
        price: num(r.price, kind === 'unit' || kind === 'subscription' ? d.price : 0, 0),
        priceGrowth: num(r.priceGrowth, 0, -100, 1000), quantity: num(r.quantity, d.quantity, 0),
        quantityGrowth: num(r.quantityGrowth, 0, -100, 10000), rampMonths: Math.round(num(r.rampMonths, 0, 0, 60)),
        customers0: num(r.customers0, 0, 0), newCustomers: num(r.newCustomers, d.newCustomers, 0),
        newCustomersGrowth: num(r.newCustomersGrowth, 0, -100, 10000), churnRate: num(r.churnRate, d.churnRate, 0, 100),
        amount: num(r.amount, d.amount, 0), amountGrowth: num(r.amountGrowth, 0, -100, 1000),
        cogsRate: num(r.cogsRate, d.cogsRate, 0, 100), ...(season ? { seasonality: season } : {}),
        ...(factors.length ? { factors } : {}), ...(capacity > 0 ? { capacity } : {}),
      }
    }),
    staff: arr(o.staff).map((r) => {
      const d = newStaff(S, {}, entity)
      return {
        id: str(r.id, d.id) || d.id, name: str(r.name, d.name), count: num(r.count, 1, 0, 10000),
        monthlySalary: num(r.monthlySalary, d.monthlySalary, 0), raise: num(r.raise, 0, -50, 100),
        bonusMonths: num(r.bonusMonths, 0, 0, 24), welfareRate: num(r.welfareRate, ed.welfareRate, 0, 100),
        start: ym(r.start, S), end: optYm(r.end),
      }
    }),
    costs: arr(o.costs).map((r) => {
      const kind = pick(r.kind, ['fixed', 'ratio', 'per'] as const, 'fixed')
      const d = newCost(S, kind)
      return {
        id: str(r.id, d.id) || d.id, name: str(r.name, d.name), kind, amount: num(r.amount, kind !== 'ratio' ? d.amount : 0, 0),
        ...(kind === 'per' ? { basis: pick(r.basis, ['quantity', 'customers', 'newCustomers', 'headcount'] as const, 'quantity') } : {}),
        growth: num(r.growth, 0, -100, 1000), ratio: num(r.ratio, kind === 'ratio' ? d.ratio : 0, 0, 100),
        start: ym(r.start, S), end: optYm(r.end),
      }
    }),
    investments: arr(o.investments).map((r) => {
      const d = newInvestment(S)
      return { id: str(r.id, d.id) || d.id, name: str(r.name, d.name), amount: num(r.amount, 0, 0), month: ym(r.month, S), usefulLife: num(r.usefulLife, 0, 0, 50) }
    }),
    loans: arr(o.loans).map((r) => {
      const d = newLoan(S)
      return {
        id: str(r.id, d.id) || d.id, name: str(r.name, d.name), amount: num(r.amount, 0, 0), month: ym(r.month, S),
        rate: num(r.rate, d.rate, 0, 30), years: num(r.years, d.years, 0.5, 40), graceMonths: Math.round(num(r.graceMonths, 0, 0, 60)),
      }
    }),
    injections: arr(o.injections).map((r) => {
      const d = newInjection(S)
      return { id: str(r.id, d.id) || d.id, name: str(r.name, d.name), kind: pick(r.kind, ['equity', 'subsidy'] as const, 'equity'), amount: num(r.amount, 0, 0), month: ym(r.month, S) }
    }),
    notes: typeof o.notes === 'string' ? o.notes.slice(0, 4000) : '',
    ...(typeof o.targetProfit === 'number' && Number.isFinite(o.targetProfit) && o.targetProfit > 0 ? { targetProfit: o.targetProfit } : {}),
    ...(typeof o.bizType === 'string' ? { bizType: o.bizType.slice(0, 20) } : {}),
    ...(Array.isArray(o.tentative) ? { tentative: o.tentative.filter((x): x is string => typeof x === 'string').slice(0, 20) } : {}),
    updatedAt: num(o.updatedAt, Date.now()),
  }
}

/** プランの開始月を変えたとき、各項目の月を同じだけずらす */
export function shiftPlanStart(plan: Plan, newStart: string): Plan {
  const d = ymToIndex(newStart) - ymToIndex(plan.startMonth)
  if (!d || Number.isNaN(d)) return { ...plan, startMonth: newStart }
  const sh = (v: string) => {
    const i = ymToIndex(v)
    if (Number.isNaN(i)) return v
    const n = i + d
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`
  }
  const shO = (v?: string) => (v ? sh(v) : v)
  return {
    ...plan, startMonth: newStart,
    revenues: plan.revenues.map((r) => ({ ...r, start: sh(r.start) })),
    staff: plan.staff.map((r) => ({ ...r, start: sh(r.start), end: shO(r.end) })),
    costs: plan.costs.map((r) => ({ ...r, start: sh(r.start), end: shO(r.end) })),
    investments: plan.investments.map((r) => ({ ...r, month: sh(r.month) })),
    loans: plan.loans.map((r) => ({ ...r, month: sh(r.month) })),
    injections: plan.injections.map((r) => ({ ...r, month: sh(r.month) })),
  }
}

/** プランを複製（IDを振り直す） */
export function clonePlan(plan: Plan, name: string): Plan {
  const p = structuredClone(plan)
  p.id = uid('p')
  p.name = name
  p.updatedAt = Date.now()
  // 「質問で作る」が目印にしている id（wz-…）はそのまま残す
  for (const list of [p.revenues, p.staff, p.costs, p.investments, p.loans, p.injections] as { id: string }[][]) for (const x of list) if (!x.id.startsWith('wz-')) x.id = uid('x')
  return p
}
