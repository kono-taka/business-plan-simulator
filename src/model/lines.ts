/**
 * 表の行の定義と、各セルの「計算の内訳」。
 * 計算の透明性のため、どの数字も月ごとの式までさかのぼれるようにする。
 */
import type { Plan } from './types'
import { factorProduct, type MonthRow, type SimResult, type SumKey } from './engine'
import { num, yen } from './format'
import { ymLabel } from './month'

export type LineKey = SumKey | 'cash' | `stream:${number}` | `staff:${number}` | `cost:${number}`

export interface Line {
  key: LineKey
  label: string
  kind?: 'sum' | 'sub' | 'total'
  /** 費用など、引く項目 */
  minus?: boolean
}

export function plLines(plan: Plan): Line[] {
  const L: Line[] = [{ key: 'revenue', label: '売上', kind: 'total' }]
  if (plan.revenues.length > 1) plan.revenues.forEach((r, i) => L.push({ key: `stream:${i}`, label: r.name || `売上${i + 1}`, kind: 'sub' }))
  L.push({ key: 'cogs', label: '原価', minus: true }, { key: 'grossProfit', label: '粗利', kind: 'sum' })
  if (plan.staff.length) {
    L.push({ key: 'staff', label: '人件費', minus: true })
    plan.staff.forEach((r, i) => L.push({ key: `staff:${i}`, label: r.name || `人員${i + 1}`, kind: 'sub', minus: true }))
  }
  L.push({ key: 'costs', label: '経費', minus: true })
  plan.costs.forEach((r, i) => L.push({ key: `cost:${i}`, label: r.name || `経費${i + 1}`, kind: 'sub', minus: true }))
  if (plan.investments.some((i) => i.usefulLife > 0)) L.push({ key: 'depreciation', label: '減価償却費', minus: true })
  if (plan.investments.some((i) => !(i.usefulLife > 0))) L.push({ key: 'oneTimeExpense', label: '一括の費用', minus: true })
  L.push({ key: 'operatingProfit', label: '営業利益', kind: 'sum' })
  if (plan.injections.some((j) => j.kind === 'subsidy')) L.push({ key: 'subsidy', label: '補助金など' })
  if (plan.loans.length) L.push({ key: 'interest', label: '支払利息', minus: true })
  L.push({ key: 'ordinaryProfit', label: '経常利益', kind: 'sum' }, { key: 'tax', label: '税金', minus: true }, { key: 'netProfit', label: '当期利益', kind: 'sum' })
  return L
}

export function cfLines(plan: Plan): Line[] {
  const L: Line[] = [{ key: 'collections', label: '売上の入金' }]
  if (plan.loans.length) L.push({ key: 'loanIn', label: '借入' })
  if (plan.injections.some((j) => j.kind === 'equity')) L.push({ key: 'equityIn', label: '出資・追加の資金' })
  if (plan.injections.some((j) => j.kind === 'subsidy')) L.push({ key: 'subsidyIn', label: '補助金など' })
  L.push(
    { key: 'cogsPaid', label: '仕入れの支払い', minus: true },
    { key: 'staffPaid', label: '人件費', minus: true },
    { key: 'costsPaid', label: '経費', minus: true },
  )
  if (plan.investments.length) L.push({ key: 'capex', label: '投資', minus: true })
  if (plan.loans.length) L.push({ key: 'interestPaid', label: '利息', minus: true }, { key: 'principal', label: '元本の返済', minus: true })
  L.push({ key: 'taxPaid', label: '税金の支払い', minus: true }, { key: 'netCash', label: '資金の増減', kind: 'sum' }, { key: 'cash', label: '期末の資金', kind: 'total' })
  return L
}

/** 月の値 */
export function monthValue(r: MonthRow, key: LineKey): number {
  if (key === 'cash') return r.cash
  if (key.startsWith('stream:')) return r.streams[Number(key.slice(7))]?.revenue ?? 0
  if (key.startsWith('staff:')) return r.staffBy[Number(key.slice(6))] ?? 0
  if (key.startsWith('cost:')) return r.costBy[Number(key.slice(5))] ?? 0
  return r[key as SumKey]
}

/** 期間（年 or 月）の値 */
export function periodValue(res: SimResult, key: LineKey, year: number | null, month?: number): number {
  if (month != null) return monthValue(res.months[month], key)
  const ms = res.months.filter((r) => year == null || r.year === year)
  if (key === 'cash') return ms[ms.length - 1].cash
  return ms.reduce((a, r) => a + monthValue(r, key), 0)
}

// ---------------------------------------------------------------------------
// 内訳
// ---------------------------------------------------------------------------
export interface Explain {
  title: string
  /** 式（ことば） */
  formula: string
  notes: string[]
  columns: string[]
  rows: { label: string; cells: string[] }[]
  total?: string
}

export const BASIS_LABEL: Record<string, string> = { quantity: '売れた数', customers: '契約数', newCustomers: '新規の契約数', headcount: '人数' }
const r1 = (v: number) => num(v, v < 10 ? 2 : v < 100 ? 1 : 0)

export function explain(plan: Plan, res: SimResult, key: LineKey, year: number): Explain {
  const ms = res.months.filter((r) => r.year === year)
  const label = (r: MonthRow) => ymLabel(r.ym)
  const total = (k: LineKey) => yen(periodValue(res, k, year))
  const yl = `${year + 1}年目（${ymLabel(ms[0].ym)}〜${ymLabel(ms[ms.length - 1].ym)}）`

  if (key.startsWith('stream:')) {
    const i = Number(key.slice(7))
    const s = plan.revenues[i]
    const notes: string[] = []
    if (s.kind !== 'subscription' && s.rampMonths > 0) notes.push(`立ち上がり: 始めてから${s.rampMonths}か月かけて、0%から100%まで直線的に増やしています。`)
    if (s.seasonality) notes.push('季節の波: 月ごとの倍率（100 = ふつう）をかけています。')
    const g = s.kind === 'unit' ? [s.priceGrowth, s.quantityGrowth] : s.kind === 'subscription' ? [s.priceGrowth, s.newCustomersGrowth] : [s.amountGrowth]
    if (g.some((x) => x) || s.factors?.some((f) => f.growth)) notes.push('伸び率: 売上が始まった月から1年ごとに、その割合で増やしています（毎年の階段状）。')
    if (s.kind !== 'fixed' && s.factors?.length) {
      const expr = s.factors.map((f, fi) => `${fi === 0 ? '' : f.op === 'div' ? '÷ ' : '× '}${f.name}（${num(f.value, 2)}${f.unit}）`).join(' ')
      notes.unshift(`${s.kind === 'unit' ? '数量' : '新規'} = ${expr} = ${r1(factorProduct(s.factors))}`)
    }
    if (s.kind !== 'fixed' && (s.capacity ?? 0) > 0) notes.push(`上限: 1か月に${num(s.capacity!)}まで。これを超える分は売上に入れていません${ms.some((r) => r.streams[i].capped) ? '（この年は上限に達した月があります）' : ''}。`)
    if (s.kind === 'unit') {
      return {
        title: `${s.name} の売上 ${yl}`, formula: '売上 = 単価 × 数量', notes,
        columns: ['月', '単価', '数量', '売上'],
        rows: ms.map((r) => ({ label: label(r), cells: [`${num(r.streams[i].price)}円`, r1(r.streams[i].quantity), yen(r.streams[i].revenue)] })),
        total: total(key),
      }
    }
    if (s.kind === 'subscription') {
      notes.unshift(`契約数 = 前月の契約数 − 解約（前月 × 解約率 ${s.churnRate}%）＋ 新規`)
      return {
        title: `${s.name} の売上 ${yl}`, formula: '売上 = 月額 × 契約数', notes,
        columns: ['月', '月額', '解約', '新規', '契約数', '売上'],
        rows: ms.map((r) => {
          const z = r.streams[i]
          return { label: label(r), cells: [`${num(z.price)}円`, z.churned ? `−${r1(z.churned)}` : '0', `+${r1(z.newCustomers)}`, r1(z.customers), yen(z.revenue)] }
        }),
        total: total(key),
      }
    }
    return {
      title: `${s.name} の売上 ${yl}`, formula: '売上 = 毎月の金額 × 季節の波 × 立ち上がり', notes,
      columns: ['月', '毎月の金額', '倍率', '売上'],
      rows: ms.map((r) => ({ label: label(r), cells: [yen(r.streams[i].price), `${Math.round(r.streams[i].quantity * 100)}%`, yen(r.streams[i].revenue)] })),
      total: total(key),
    }
  }

  if (key.startsWith('staff:')) {
    const i = Number(key.slice(6))
    const s = plan.staff[i]
    const k = (1 + s.bonusMonths / 12) * (1 + s.welfareRate / 100)
    return {
      title: `${s.name} の人件費 ${yl}`,
      formula: `人件費 = 人数 × 月給 × (1 + 賞与${s.bonusMonths}か月 ÷ 12) × (1 + 会社負担${s.welfareRate}%)`,
      notes: [`月給に ${num(k, 3)} をかけています。${s.raise ? `昇給: 1年ごとに${s.raise}%。` : ''}`],
      columns: ['月', '人数', '人件費'],
      rows: ms.map((r) => ({ label: label(r), cells: [r.staffBy[i] ? r1(s.count) : '—', yen(r.staffBy[i])] })),
      total: total(key),
    }
  }

  if (key.startsWith('cost:')) {
    const i = Number(key.slice(5))
    const c = plan.costs[i]
    if (c.kind === 'ratio') {
      return {
        title: `${c.name} ${yl}`, formula: `経費 = 売上 × ${c.ratio}%`, notes: ['売上に連動して増減する経費（変動費）です。'],
        columns: ['月', '売上', '経費'],
        rows: ms.map((r) => ({ label: label(r), cells: [yen(r.revenue), yen(r.costBy[i])] })),
        total: total(key),
      }
    }
    if (c.kind === 'per') {
      const b = BASIS_LABEL[c.basis ?? 'quantity']
      return {
        title: `${c.name} ${yl}`, formula: `経費 = ${b}1つあたり ${num(c.amount)}円 × ${b}`, notes: [c.basis === 'headcount' ? '雇っている人数に合わせて増減する経費です。' : `${b}に合わせて増減する経費（変動費）です。`],
        columns: ['月', '経費'],
        rows: ms.map((r) => ({ label: label(r), cells: [yen(r.costBy[i])] })),
        total: total(key),
      }
    }
    return {
      title: `${c.name} ${yl}`, formula: '経費 = 毎月の金額', notes: [c.growth ? `1年ごとに${c.growth}%ずつ変えています。` : '売上に関係なくかかる経費（固定費）です。'],
      columns: ['月', '経費'],
      rows: ms.map((r) => ({ label: label(r), cells: [yen(r.costBy[i])] })),
      total: total(key),
    }
  }

  const cols = (title: string, formula: string, parts: [string, (r: MonthRow) => number][], notes: string[] = []): Explain => ({
    title: `${title} ${yl}`, formula, notes,
    columns: ['月', ...parts.map((p) => p[0])],
    rows: ms.map((r) => ({ label: label(r), cells: parts.map((p) => yen(p[1](r))) })),
    total: total(key),
  })

  switch (key) {
    case 'revenue':
      return cols('売上', '売上 = 各売上の合計', [...plan.revenues.map((s, i) => [s.name, (r: MonthRow) => r.streams[i].revenue] as [string, (r: MonthRow) => number]), ['売上', (r) => r.revenue]])
    case 'cogs':
      return cols('原価', '原価 = 各売上 × その原価率', [...plan.revenues.map((s, i) => [`${s.name}（${s.cogsRate}%）`, (r: MonthRow) => r.streams[i].cogs] as [string, (r: MonthRow) => number]), ['原価', (r) => r.cogs]])
    case 'grossProfit':
      return cols('粗利', '粗利 = 売上 − 原価', [['売上', (r) => r.revenue], ['原価', (r) => r.cogs], ['粗利', (r) => r.grossProfit]])
    case 'staff':
      return cols('人件費', '人件費 = 各人員の人件費の合計', [...plan.staff.map((s, i) => [s.name, (r: MonthRow) => r.staffBy[i]] as [string, (r: MonthRow) => number]), ['合計', (r) => r.staff]])
    case 'costs':
      return cols('経費', '経費 = 各経費の合計', [...plan.costs.map((s, i) => [s.name, (r: MonthRow) => r.costBy[i]] as [string, (r: MonthRow) => number]), ['合計', (r) => r.costs]])
    case 'depreciation':
      return cols('減価償却費', '減価償却費 = 投資額 ÷ (耐用年数 × 12) を毎月', [['減価償却費', (r) => r.depreciation]], [
        '設備などの投資は、買った月に全額を費用にせず、耐用年数に分けて少しずつ費用にします。お金が出ていくのは買った月です。',
        ...plan.investments.filter((i) => i.usefulLife > 0).map((i) => `${i.name}: ${yen(i.amount)} ÷ ${i.usefulLife}年 = 月${yen(i.amount / i.usefulLife / 12)}`),
      ])
    case 'oneTimeExpense':
      return cols('一括の費用', '耐用年数0の投資は、その月に全額を費用にする', [['一括の費用', (r) => r.oneTimeExpense]])
    case 'operatingProfit':
      return cols('営業利益', '営業利益 = 粗利 − 人件費 − 経費 − 減価償却費 − 一括の費用', [
        ['粗利', (r) => r.grossProfit], ['人件費', (r) => r.staff], ['経費', (r) => r.costs], ['償却・一括', (r) => r.depreciation + r.oneTimeExpense], ['営業利益', (r) => r.operatingProfit],
      ])
    case 'subsidy':
      return cols('補助金など', '受け取った月に、利益に足す', [['補助金など', (r) => r.subsidy]])
    case 'interest':
      return cols('支払利息', '利息 = 前月の借入残高 × 年利 ÷ 12', [['利息', (r) => r.interest], ['借入残高', (r) => r.loanBalance]], ['返済は元利均等（毎月の返済額が同じ）。据置期間は利息だけ払います。'])
    case 'ordinaryProfit':
      return cols('経常利益', '経常利益 = 営業利益 + 補助金など − 支払利息', [['営業利益', (r) => r.operatingProfit], ['補助金など', (r) => r.subsidy], ['利息', (r) => r.interest], ['経常利益', (r) => r.ordinaryProfit]])
    case 'tax': {
      const t = ms[ms.length - 1].taxInfo
      const notes = t
        ? [
            `この年の経常利益: ${yen(t.ordinary)}`,
            t.carryUsed ? `過去の赤字（繰越欠損）で差し引き: −${yen(t.carryUsed)}` : '',
            `税金がかかる利益: ${yen(t.taxable)} × 税率 ${t.rate}% = ${yen(t.taxable * t.rate / 100)}`,
            t.minTax ? `赤字でもかかる税金（均等割など）: ${yen(t.minTax)}` : '',
            t.carryLeft ? `来年以降に持ち越す赤字: ${yen(t.carryLeft)}` : '',
            '年度の終わりにまとめて計上し、2か月後に支払う計算です。税率はざっくりした目安です。',
          ].filter(Boolean)
        : []
      return { title: `税金 ${yl}`, formula: '税金 = (経常利益 − 繰越欠損) × 税率 ＋ 均等割', notes, columns: [], rows: [], total: total(key) }
    }
    case 'netProfit':
      return cols('当期利益', '当期利益 = 経常利益 − 税金', [['経常利益', (r) => r.ordinaryProfit], ['税金', (r) => r.tax], ['当期利益', (r) => r.netProfit]])
    case 'collections':
      return cols('売上の入金', `売上は ${plan.receivableMonths}か月後に入金`, [['売上', (r) => r.revenue], ['入金', (r) => r.collections]], plan.receivableMonths ? ['売掛金: 売上が立ってから入金まで時間がかかると、その分の資金が必要になります。'] : [])
    case 'cogsPaid':
      return cols('仕入れの支払い', `原価は ${plan.payableMonths}か月後に支払い`, [['原価', (r) => r.cogs], ['支払い', (r) => r.cogsPaid]])
    case 'principal':
      return cols('元本の返済', '元利均等返済の元本部分', [['元本', (r) => r.principal], ['残高', (r) => r.loanBalance]])
    case 'taxPaid':
      return cols('税金の支払い', '年度末の2か月後に支払う', [['支払い', (r) => r.taxPaid]])
    case 'netCash':
      return cols('資金の増減', '資金の増減 = 入金 − 出金', [['入金', (r) => r.cashIn], ['出金', (r) => r.cashOut], ['増減', (r) => r.netCash]])
    case 'cash':
      return { ...cols('期末の資金', '資金 = 前月の資金 + 入金 − 出金', [['入金', (r) => r.cashIn], ['出金', (r) => r.cashOut], ['資金', (r) => r.cash]], [`最初の資金: ${yen(plan.initialCash)}`]), total: yen(ms[ms.length - 1].cash) }
    default:
      return cols(String(key), '', [[String(key), (r) => monthValue(r, key)]])
  }
}
