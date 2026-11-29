/**
 * 計算エンジン。入力（Plan）から、月ごとの損益（PL）と資金繰り（CF）を出す。
 * ブラウザだけで動き、外部には何も送らない。
 *
 * 考え方（ビジネスの原理原則）:
 *   売上   = Σ 売上の柱（単価 × 数量 / 月額 × 契約数 / 固定額）
 *   粗利   = 売上 − 原価（売上 × 原価率）
 *   営業利益 = 粗利 − 人件費 − 経費（固定費 + 売上連動費） − 減価償却 − 一括費用
 *   経常利益 = 営業利益 + 補助金 − 支払利息
 *   当期利益 = 経常利益 − 税金（期末にまとめて計上、繰越欠損を考慮）
 *   資金   = 前月の資金 + 入金（売上の回収・借入・出資・補助金） − 出金（仕入れ・人件費・経費・投資・利息・元本・税金）
 */
import type { Plan } from './types'
import { ymToIndex, indexToYm } from './month'

export interface StreamMonth {
  revenue: number
  cogs: number
  price: number
  quantity: number
  customers: number
  newCustomers: number
  churned: number
  ramp: number
  season: number
  /** 上限に達して、売上が頭打ちになった月 */
  capped: boolean
}

/** 数量の分解（Factor の掛け算）の、k 年目の値 */
export function factorProduct(factors: { value: number; unit: string; growth: number; op?: 'mul' | 'div' }[], k = 0): number {
  let v = 1
  for (const f of factors) {
    const x = pos(f.value) * growth(f.growth, k) * (f.unit === '%' ? 0.01 : 1)
    if (f.op === 'div') v = x > 0 ? v / x : 0
    else v *= x
  }
  return v
}

export interface MonthRow {
  i: number
  ym: string
  year: number
  /** 売上の柱ごと（plan.revenues と同じ順番） */
  streams: StreamMonth[]
  revenue: number
  cogs: number
  grossProfit: number
  /** 人件費（plan.staff と同じ順番） */
  staffBy: number[]
  staff: number
  /** 経費（plan.costs と同じ順番） */
  costBy: number[]
  costs: number
  depreciation: number
  oneTimeExpense: number
  operatingProfit: number
  subsidy: number
  interest: number
  ordinaryProfit: number
  tax: number
  netProfit: number
  // ---- 資金 ----
  collections: number
  loanIn: number
  equityIn: number
  subsidyIn: number
  cogsPaid: number
  staffPaid: number
  costsPaid: number
  capex: number
  interestPaid: number
  principal: number
  taxPaid: number
  cashIn: number
  cashOut: number
  netCash: number
  cash: number
  loanBalance: number
  cumNetProfit: number
  /** 年度末の月だけ: 税金の計算の中身 */
  taxInfo?: { ordinary: number; carryUsed: number; carryLeft: number; taxable: number; rate: number; minTax: number }
}

export type SumKey =
  | 'revenue' | 'cogs' | 'grossProfit' | 'staff' | 'costs' | 'depreciation' | 'oneTimeExpense'
  | 'operatingProfit' | 'subsidy' | 'interest' | 'ordinaryProfit' | 'tax' | 'netProfit'
  | 'collections' | 'loanIn' | 'equityIn' | 'subsidyIn' | 'cogsPaid' | 'staffPaid' | 'costsPaid'
  | 'capex' | 'interestPaid' | 'principal' | 'taxPaid' | 'cashIn' | 'cashOut' | 'netCash'

export const SUM_KEYS: SumKey[] = [
  'revenue', 'cogs', 'grossProfit', 'staff', 'costs', 'depreciation', 'oneTimeExpense',
  'operatingProfit', 'subsidy', 'interest', 'ordinaryProfit', 'tax', 'netProfit',
  'collections', 'loanIn', 'equityIn', 'subsidyIn', 'cogsPaid', 'staffPaid', 'costsPaid',
  'capex', 'interestPaid', 'principal', 'taxPaid', 'cashIn', 'cashOut', 'netCash',
]

export type YearRow = Record<SumKey, number> & {
  year: number
  label: string
  fromYm: string
  toYm: string
  streamRevenue: number[]
  staffBy: number[]
  costBy: number[]
  endCash: number
  minCash: number
  loanBalance: number
  endCustomers: number[]
  variableCosts: number
  fixedCosts: number
}

export interface Kpis {
  /** 営業利益が3か月続けてプラスになった最初の月（なければ null） */
  profitMonth: number | null
  /** 累積の当期利益がプラスに戻った月（一度もマイナスにならなければ 0） */
  cumBreakevenMonth: number | null
  minCash: number
  minCashMonth: number
  /** 資金がマイナスになる最初の月（なければ null） */
  shortMonth: number | null
  /** 資金がマイナスにならないために、最初に足りない額（10万円単位で切り上げ。足りていれば 0） */
  fundingGap: number
  endCash: number
  /** 最終年度 */
  lastRevenue: number
  lastOperatingProfit: number
  lastMargin: number
  /** 最終年度の損益分岐点売上（年） = 固定費 ÷ (1 − 変動費率) */
  breakEvenRevenue: number | null
  variableRatio: number
  totalRevenue: number
  totalNetProfit: number
  /** 赤字の底（累積当期利益の最小値） */
  maxCumLoss: number
  /** 上限に達して売上が頭打ちになる最初の月（なければ null） */
  cappedMonth: number | null
}

export interface SimResult {
  months: MonthRow[]
  years: YearRow[]
  kpis: Kpis
}

const pct = (v: number) => (Number.isFinite(v) ? v : 0) / 100
const pos = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0)
const growth = (rate: number, k: number) => Math.pow(1 + pct(rate), k)

export function simulate(plan: Plan): SimResult {
  const start = ymToIndex(plan.startMonth)
  const years = Math.max(1, Math.min(10, Math.round(plan.years || 1)))
  const N = years * 12
  const at = (ym: string | undefined) => {
    const v = ymToIndex(ym ?? '')
    return Number.isNaN(v) ? 0 : Math.max(0, v - start)
  }
  const endAt = (ym: string | undefined) => {
    const v = ymToIndex(ym ?? '')
    return Number.isNaN(v) ? Infinity : v - start
  }

  // ---- 借入の返済表 ----
  const loanSched = plan.loans.map((l) => {
    const interest = new Array(N).fill(0)
    const principal = new Array(N).fill(0)
    const balance = new Array(N).fill(0)
    const P = pos(l.amount)
    const d = at(l.month)
    const r = pct(l.rate) / 12
    const n = Math.max(1, Math.round(pos(l.years) * 12))
    const grace = Math.max(0, Math.round(pos(l.graceMonths)))
    const pay = r > 0 ? (P * r) / (1 - Math.pow(1 + r, -n)) : P / n
    let bal = P
    for (let m = d; m < N; m++) {
      if (m === d) { balance[m] = bal; continue }
      const k = m - d // 1始まり
      if (bal <= 0.5) { balance[m] = 0; continue }
      const it = bal * r
      let pr = 0
      if (k > grace) pr = Math.min(bal, pay - it)
      interest[m] = it
      principal[m] = pr
      bal -= pr
      balance[m] = bal
    }
    return { d, P, interest, principal, balance }
  })

  // ---- 投資（減価償却） ----
  const dep = new Array(N).fill(0)
  const oneTime = new Array(N).fill(0)
  const capex = new Array(N).fill(0)
  for (const inv of plan.investments) {
    const a = pos(inv.amount)
    const m = at(inv.month)
    if (m >= N) continue
    capex[m] += a
    const life = Math.round(pos(inv.usefulLife) * 12)
    if (life <= 0) { oneTime[m] += a; continue }
    for (let k = m; k < Math.min(N, m + life); k++) dep[k] += a / life
  }

  // ---- 出資・補助金 ----
  const equity = new Array(N).fill(0)
  const subsidy = new Array(N).fill(0)
  for (const j of plan.injections) {
    const m = at(j.month)
    if (m >= N) continue
    if (j.kind === 'subsidy') subsidy[m] += pos(j.amount)
    else equity[m] += pos(j.amount)
  }

  // ---- 月ごとの計算 ----
  const months: MonthRow[] = []
  const subsCustomers = plan.revenues.map(() => 0)
  const taxDue = new Array(N + 3).fill(0)
  let carryLoss = 0
  let cash = pos(plan.initialCash)
  let cumNet = 0
  let yearOrdinary = 0

  for (let m = 0; m < N; m++) {
    const abs = start + m
    const cal = ((abs % 12) + 12) % 12 // 0=1月
    const year = Math.floor(m / 12)

    const streams: StreamMonth[] = plan.revenues.map((s, si) => {
      const j = m - (ymToIndex(s.start) - start)
      const z: StreamMonth = { revenue: 0, cogs: 0, price: 0, quantity: 0, customers: 0, newCustomers: 0, churned: 0, ramp: 0, season: 1, capped: false }
      const hasF = !!s.factors && s.factors.length > 0
      const cap = pos(s.capacity ?? 0)
      if (Number.isNaN(j) || j < 0) return z
      const k = Math.floor(j / 12)
      const season = s.seasonality && s.seasonality.length === 12 ? pos(s.seasonality[cal]) / 100 : 1
      const rampN = Math.round(pos(s.rampMonths))
      const ramp = rampN > 0 ? Math.min(1, (j + 1) / rampN) : 1
      z.season = season
      z.ramp = ramp
      if (s.kind === 'unit') {
        z.price = pos(s.price) * growth(s.priceGrowth, k)
        z.quantity = (hasF ? factorProduct(s.factors!, k) : pos(s.quantity) * growth(s.quantityGrowth, k)) * season * ramp
        if (cap > 0 && z.quantity > cap) { z.quantity = cap; z.capped = true }
        z.revenue = z.price * z.quantity
      } else if (s.kind === 'subscription') {
        z.price = pos(s.price) * growth(s.priceGrowth, k)
        const prev = j === 0 ? pos(s.customers0) : subsCustomers[si]
        z.churned = j === 0 ? 0 : prev * Math.min(1, pct(s.churnRate))
        z.newCustomers = hasF ? factorProduct(s.factors!, k) : pos(s.newCustomers) * growth(s.newCustomersGrowth, k)
        if (cap > 0 && prev - z.churned + z.newCustomers > cap) { z.newCustomers = Math.max(0, cap - (prev - z.churned)); z.capped = true }
        z.customers = prev - z.churned + z.newCustomers
        subsCustomers[si] = z.customers
        z.quantity = z.customers
        z.revenue = z.price * z.customers
      } else {
        z.price = pos(s.amount) * growth(s.amountGrowth, k)
        z.quantity = season * ramp
        z.revenue = z.price * z.quantity
      }
      z.cogs = z.revenue * Math.min(1, pct(s.cogsRate))
      return z
    })
    const revenue = streams.reduce((a, s) => a + s.revenue, 0)
    const cogs = streams.reduce((a, s) => a + s.cogs, 0)

    const staffBy = plan.staff.map((r) => {
      const s0 = ymToIndex(r.start) - start
      const e = endAt(r.end)
      if (Number.isNaN(s0) || m < s0 || m > e) return 0
      const k = Math.floor((m - Math.max(0, s0)) / 12)
      const salary = pos(r.monthlySalary) * growth(r.raise, k)
      return pos(r.count) * salary * (1 + pos(r.bonusMonths) / 12) * (1 + pct(r.welfareRate))
    })
    const staff = staffBy.reduce((a, b) => a + b, 0)

    // 「1つあたり」の経費が比例する相手
    const basisOf = (b: string | undefined) => {
      if (b === 'customers') return streams.reduce((a, s, si) => a + (plan.revenues[si].kind === 'subscription' ? s.customers : 0), 0)
      if (b === 'newCustomers') return streams.reduce((a, s) => a + s.newCustomers, 0)
      if (b === 'headcount') return plan.staff.reduce((a, r, ri) => a + (staffBy[ri] > 0 ? pos(r.count) : 0), 0)
      return streams.reduce((a, s, si) => a + (plan.revenues[si].kind === 'unit' ? s.quantity : 0), 0)
    }
    const costBy = plan.costs.map((c) => {
      const s0 = ymToIndex(c.start) - start
      const e = endAt(c.end)
      if (Number.isNaN(s0) || m < s0 || m > e) return 0
      if (c.kind === 'ratio') return revenue * pct(c.ratio)
      const k = Math.floor((m - Math.max(0, s0)) / 12)
      if (c.kind === 'per') return pos(c.amount) * growth(c.growth, k) * basisOf(c.basis)
      return pos(c.amount) * growth(c.growth, k)
    })
    const costs = costBy.reduce((a, b) => a + b, 0)

    const interest = loanSched.reduce((a, l) => a + l.interest[m], 0)
    const principal = loanSched.reduce((a, l) => a + l.principal[m], 0)
    const loanIn = loanSched.reduce((a, l) => a + (l.d === m ? l.P : 0), 0)
    const loanBalance = loanSched.reduce((a, l) => a + l.balance[m], 0)

    const grossProfit = revenue - cogs
    const operatingProfit = grossProfit - staff - costs - dep[m] - oneTime[m]
    const ordinaryProfit = operatingProfit + subsidy[m] - interest
    yearOrdinary += ordinaryProfit

    // 税金: 年度末にまとめて計上し、2か月後に払う
    let tax = 0
    let taxInfo: MonthRow['taxInfo']
    if (m % 12 === 11) {
      let taxable = yearOrdinary
      let use = 0
      if (taxable > 0) {
        use = Math.min(carryLoss, taxable)
        taxable -= use
        carryLoss -= use
      } else {
        carryLoss += -taxable
        taxable = 0
      }
      const minTax = plan.entity === 'corp' ? pos(plan.minTax) : 0
      tax = taxable * pct(plan.taxRate) + minTax
      taxDue[m + 2] += tax
      taxInfo = { ordinary: yearOrdinary, carryUsed: use, carryLeft: carryLoss, taxable, rate: plan.taxRate, minTax }
      yearOrdinary = 0
    }
    const netProfit = ordinaryProfit - tax
    cumNet += netProfit

    // 資金
    const rm = Math.max(0, Math.round(pos(plan.receivableMonths)))
    const pm = Math.max(0, Math.round(pos(plan.payableMonths)))
    const collections = m - rm >= 0 ? (m - rm === m ? revenue : months[m - rm].revenue) : 0
    const cogsPaid = m - pm >= 0 ? (m - pm === m ? cogs : months[m - pm].cogs) : 0
    const taxPaid = taxDue[m]
    const cashIn = collections + loanIn + equity[m] + subsidy[m]
    const cashOut = cogsPaid + staff + costs + capex[m] + interest + principal + taxPaid
    const netCash = cashIn - cashOut
    cash += netCash

    months.push({
      i: m, ym: indexToYm(abs), year, streams, revenue, cogs, grossProfit, staffBy, staff, costBy, costs,
      depreciation: dep[m], oneTimeExpense: oneTime[m], operatingProfit, subsidy: subsidy[m], interest,
      ordinaryProfit, tax, netProfit, collections, loanIn, equityIn: equity[m], subsidyIn: subsidy[m],
      cogsPaid, staffPaid: staff, costsPaid: costs, capex: capex[m], interestPaid: interest, principal, taxPaid,
      cashIn, cashOut, netCash, cash, loanBalance, cumNetProfit: cumNet, taxInfo,
    })
  }

  const yearRows: YearRow[] = []
  for (let y = 0; y < years; y++) {
    const ms = months.slice(y * 12, y * 12 + 12)
    const row = { year: y, label: `${y + 1}年目`, fromYm: ms[0].ym, toYm: ms[ms.length - 1].ym } as YearRow
    for (const k of SUM_KEYS) row[k] = ms.reduce((a, r) => a + r[k], 0)
    row.streamRevenue = plan.revenues.map((_, si) => ms.reduce((a, r) => a + r.streams[si].revenue, 0))
    row.staffBy = plan.staff.map((_, si) => ms.reduce((a, r) => a + r.staffBy[si], 0))
    row.costBy = plan.costs.map((_, si) => ms.reduce((a, r) => a + r.costBy[si], 0))
    row.endCash = ms[ms.length - 1].cash
    row.minCash = Math.min(...ms.map((r) => r.cash))
    row.loanBalance = ms[ms.length - 1].loanBalance
    row.endCustomers = plan.revenues.map((s, si) => (s.kind === 'subscription' ? ms[ms.length - 1].streams[si].customers : 0))
    // 売上と一緒に増える経費（売上の何%・売れた数や契約数に比例）は変動費として扱う
    const ratioCosts = plan.costs.reduce((a, c, ci) => a + (c.kind === 'ratio' || (c.kind === 'per' && c.basis !== 'headcount') ? row.costBy[ci] : 0), 0)
    row.variableCosts = row.cogs + ratioCosts
    row.fixedCosts = row.staff + (row.costs - ratioCosts) + row.depreciation + row.oneTimeExpense
    yearRows.push(row)
  }

  return { months, years: yearRows, kpis: kpisOf(months, yearRows) }
}

function kpisOf(months: MonthRow[], years: YearRow[]): Kpis {
  const N = months.length
  let profitMonth: number | null = null
  for (let m = 0; m < N; m++) {
    let ok = true
    for (let k = m; k < Math.min(N, m + 3); k++) if (months[k].operatingProfit <= 0) { ok = false; break }
    if (ok) { profitMonth = m; break }
  }
  // 累積の当期利益が最後にマイナスから戻った月（一度もマイナスにならなければ 0、最後までマイナスなら null）
  let maxCumLoss = 0
  let lastNeg = -1
  for (const r of months) {
    maxCumLoss = Math.min(maxCumLoss, r.cumNetProfit)
    if (r.cumNetProfit < 0) lastNeg = r.i
  }
  const cumBreakevenMonth = lastNeg < 0 ? 0 : lastNeg + 1 < N ? lastNeg + 1 : null
  let minCash = Infinity, minCashMonth = 0
  for (const r of months) if (r.cash < minCash) { minCash = r.cash; minCashMonth = r.i }
  const short = months.find((r) => r.cash < 0)
  const last = years[years.length - 1]
  const variableRatio = last.revenue > 0 ? last.variableCosts / last.revenue : 0
  const breakEvenRevenue = variableRatio < 1 ? last.fixedCosts / (1 - variableRatio) : null
  return {
    profitMonth,
    cumBreakevenMonth,
    minCash,
    minCashMonth,
    shortMonth: short ? short.i : null,
    fundingGap: minCash < 0 ? Math.ceil(-minCash / 1e5) * 1e5 : 0,
    endCash: months[N - 1].cash,
    lastRevenue: last.revenue,
    lastOperatingProfit: last.operatingProfit,
    lastMargin: last.revenue > 0 ? last.operatingProfit / last.revenue : 0,
    breakEvenRevenue,
    variableRatio,
    totalRevenue: years.reduce((a, y) => a + y.revenue, 0),
    totalNetProfit: years.reduce((a, y) => a + y.netProfit, 0),
    maxCumLoss,
    cappedMonth: months.find((r) => r.streams.some((s) => s.capped))?.i ?? null,
  }
}
