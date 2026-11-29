/**
 * 「質問で作る」: 事業計画を初めて作る人のための入口。
 * 1つの質問に答えるたびに、計画（Plan）の1か所を書き換える。計算の中身は engine と同じ。
 *
 * 考え方:
 *   - 事業の種類を選んだ時点で、目安の数字が入った計画ができる（全部「仮」）。
 *   - 質問に答えると、その数字が仮でなくなる。「わからない」は目安のまま先へ進む。
 *   - いつやめても、その時点の計画で結果が出る。
 */
import type { Factor, Plan } from './types'
import type { SimResult } from './engine'
import { factorProduct } from './engine'
import { blankPlan, newCost, newFactor, newInvestment, newRevenue, newStaff, ENTITY_DEFAULTS } from './defaults'
import { yen } from './format'

export type BizType = 'restaurant' | 'retail' | 'service' | 'school' | 'freelance' | 'saas' | 'other'
export type QKey = 'price' | 'volume' | 'churn' | 'cogs' | 'fixed' | 'staff' | 'startup' | 'cash'
export type FieldKey = 'price' | 'volume' | 'churn' | 'cogsYen' | 'fixed' | 'staffCount' | 'staffSalary' | 'startup' | 'cash'

interface QText { title: string; hint: string }
interface FactorSeed { name: string; value: number; unit: string; op?: 'div' }

export interface BizDef {
  key: BizType
  title: string
  desc: string
  /** 月額で積み上がる事業（会員・契約）か */
  sub: boolean
  entity: 'corp' | 'sole'
  streamName: string
  /** お客さん・商品の数え方（人・個・件） */
  unit: string
  d: { price: number; volume: number; churn: number; cogsRate: number; fixed: number; staffCount: number; staffSalary: number; startup: number; cash: number; ramp: number }
  /** 「細かく考える」で出す、数量の分け方 */
  factors: FactorSeed[]
  q: Partial<Record<QKey, QText>>
}

const COMMON: Record<QKey, QText> = {
  price: { title: '1回（1つ）いくらで売りますか', hint: 'お客さんが1回に払う金額。だいたいで大丈夫です。' },
  volume: { title: '1か月にどれくらい売れそうですか', hint: '軌道に乗ったときの、ふつうの1か月の数。' },
  churn: { title: '1か月に、何%くらいの人がやめそうですか', hint: '100人いたら毎月何人やめるか。3人なら3%。' },
  cogs: { title: '1回売るたびに、仕入れや材料にいくらかかりますか', hint: '売れた分だけかかるお金。売れなければかからないもの。' },
  fixed: { title: '売れても売れなくても、毎月出ていくお金はいくらですか', hint: '家賃・光熱費・通信費・リース代など。人に払う給料は次で聞きます。' },
  staff: { title: '人を雇いますか', hint: '雇う人数と、1人あたりの月給。自分ひとりなら0人で大丈夫です。' },
  startup: { title: '始めるときに、まとめてかかるお金はいくらですか', hint: '内装・機械・パソコン・保証金・ホームページなど。' },
  cash: { title: 'いま、事業に使えるお金はいくらありますか', hint: '貯金など、自分で用意できる分。借りるお金はあとで足せます。' },
}

export const BIZ: BizDef[] = [
  {
    key: 'restaurant', title: '飲食店・カフェ', desc: 'お店に来たお客さんに出す', sub: false, entity: 'sole', streamName: '店内の売上', unit: '人',
    d: { price: 1200, volume: 1300, churn: 0, cogsRate: 32, fixed: 350000, staffCount: 2, staffSalary: 200000, startup: 6000000, cash: 3000000, ramp: 6 },
    factors: [{ name: '席数', value: 20, unit: '席' }, { name: '1日の回転数', value: 2.5, unit: '回' }, { name: '月の営業日数', value: 26, unit: '日' }],
    q: {
      price: { title: 'お客さん1人が、1回に使う金額はいくらですか', hint: '客単価といいます。ランチ中心なら900〜1,200円くらいが多いです。' },
      volume: { title: '1か月に、何人くらい来そうですか', hint: 'のべ人数です。同じ人が2回来たら2人と数えます。' },
      cogs: { title: 'お客さん1人分の、食材や飲み物の仕入れはいくらですか', hint: '飲食店は、売値の3割くらいが目安です。' },
    },
  },
  {
    key: 'retail', title: '小売・ネットショップ', desc: '仕入れた物・作った物を売る', sub: false, entity: 'sole', streamName: '商品の売上', unit: '件',
    d: { price: 4500, volume: 300, churn: 0, cogsRate: 45, fixed: 80000, staffCount: 0, staffSalary: 200000, startup: 500000, cash: 1500000, ramp: 6 },
    factors: [{ name: 'お店・サイトに来る人', value: 15000, unit: '人' }, { name: 'そのうち買う人の割合', value: 2, unit: '%' }],
    q: {
      price: { title: '1回の買い物で、お客さんはいくら払いますか', hint: '1回の注文の合計金額（送料を除く）。' },
      volume: { title: '1か月に、何件くらい売れそうですか', hint: '注文の数。' },
      cogs: { title: '1件売るたびに、仕入れ・材料・梱包にいくらかかりますか', hint: '物を売る商売は、売値の4〜6割くらいが目安です。' },
    },
  },
  {
    key: 'service', title: '美容室・サロン・整体', desc: '来てもらって、その場で施術する', sub: false, entity: 'sole', streamName: '施術の売上', unit: '人',
    d: { price: 6000, volume: 150, churn: 0, cogsRate: 10, fixed: 200000, staffCount: 0, staffSalary: 220000, startup: 3000000, cash: 2000000, ramp: 6 },
    factors: [{ name: '1日に受けられる人数', value: 8, unit: '人' }, { name: '月の営業日数', value: 25, unit: '日' }, { name: '予約が埋まる割合', value: 75, unit: '%' }],
    q: {
      price: { title: 'お客さん1人が、1回に払う金額はいくらですか', hint: '施術1回の料金。' },
      volume: { title: '1か月に、何人くらい来そうですか', hint: 'のべ人数です。同じ人が2回来たら2人と数えます。' },
      cogs: { title: 'お客さん1人につき、材料や消耗品にいくらかかりますか', hint: '薬剤・オイル・タオルなど。売値の1割くらいが目安です。' },
    },
  },
  {
    key: 'school', title: '教室・ジム・スクール', desc: '月謝・月会費をもらう', sub: true, entity: 'sole', streamName: '月謝', unit: '人',
    d: { price: 8000, volume: 5, churn: 3, cogsRate: 5, fixed: 150000, staffCount: 0, staffSalary: 200000, startup: 1000000, cash: 1500000, ramp: 0 },
    factors: [{ name: '体験・見学に来る人', value: 10, unit: '人' }, { name: 'そのうち入会する割合', value: 50, unit: '%' }],
    q: {
      price: { title: '月謝（月会費）は、1人いくらですか', hint: '1人が毎月払う金額。' },
      volume: { title: '毎月、何人くらい新しく入りそうですか', hint: '1か月に増える会員の数。' },
      churn: { title: '毎月、会員の何%くらいがやめそうですか', hint: '100人いたら毎月何人やめるか。教室は2〜5%くらいが多いです。' },
      cogs: { title: '会員1人につき、毎月いくらかかりますか', hint: '教材・消耗品など、人数に合わせて増えるお金。なければ0円。' },
    },
  },
  {
    key: 'freelance', title: 'フリーランス・受託', desc: '案件を受けて、納めて、お金をもらう', sub: false, entity: 'sole', streamName: '案件の売上', unit: '件',
    d: { price: 300000, volume: 2, churn: 0, cogsRate: 5, fixed: 30000, staffCount: 0, staffSalary: 250000, startup: 300000, cash: 1000000, ramp: 3 },
    factors: [{ name: '月に働ける日数', value: 20, unit: '日' }, { name: '仕事が入っている割合', value: 70, unit: '%' }, { name: '1件にかかる日数', value: 7, unit: '日', op: 'div' }],
    q: {
      price: { title: '1件の仕事で、いくらもらいますか', hint: '案件1つの金額。ばらつくなら、ふつうの案件の金額。' },
      volume: { title: '1か月に、何件くらい受けられそうですか', hint: '0.5件（2か月に1件）のような数でも大丈夫です。' },
      cogs: { title: '1件につき、外注や素材にいくらかかりますか', hint: '人に頼む分・素材の購入など。全部自分でやるなら0円。' },
      staff: { title: '人を雇いますか', hint: '雇う人数と、1人あたりの月給。自分ひとりなら0人で大丈夫です。自分の生活費はここには入れません。' },
    },
  },
  {
    key: 'saas', title: 'アプリ・月額サービス', desc: '毎月の利用料をもらう', sub: true, entity: 'corp', streamName: '月額プラン', unit: '件',
    d: { price: 9800, volume: 10, churn: 2, cogsRate: 10, fixed: 150000, staffCount: 1, staffSalary: 400000, startup: 1000000, cash: 5000000, ramp: 0 },
    factors: [{ name: '問い合わせ・お試しの数', value: 50, unit: '件' }, { name: 'そのうち契約する割合', value: 20, unit: '%' }],
    q: {
      price: { title: '1契約あたり、月にいくらもらいますか', hint: '月額の料金。' },
      volume: { title: '毎月、何件くらい新しく契約が取れそうですか', hint: '1か月に増える契約の数。' },
      churn: { title: '毎月、契約の何%くらいが解約しそうですか', hint: '100件あったら毎月何件やめるか。1〜3%くらいが多いです。' },
      cogs: { title: '1契約につき、毎月いくらかかりますか', hint: 'サーバー代・決済手数料など、契約の数に合わせて増えるお金。' },
    },
  },
  {
    key: 'other', title: 'そのほか', desc: '何かを、いくらかで、いくつか売る', sub: false, entity: 'sole', streamName: '売上', unit: '個',
    d: { price: 3000, volume: 200, churn: 0, cogsRate: 30, fixed: 100000, staffCount: 0, staffSalary: 220000, startup: 500000, cash: 1500000, ramp: 3 },
    factors: [{ name: '1日に売れる数', value: 8, unit: '個' }, { name: '月の営業日数', value: 25, unit: '日' }],
    q: {},
  },
]

export const ID = { rev: 'wz-rev', fixed: 'wz-fixed', staff: 'wz-staff', startup: 'wz-startup' }
export const Q_LABEL: Record<QKey, string> = { price: '値段', volume: '売れる数', churn: 'やめる割合', cogs: '仕入れ・材料', fixed: '毎月の固定費', staff: '人件費', startup: '始めるときのお金', cash: '手元のお金' }

export function bizOf(plan: Plan): BizDef {
  return BIZ.find((b) => b.key === plan.bizType) ?? BIZ[BIZ.length - 1]
}

/** その事業で聞く質問（順番どおり） */
export function questions(plan: Plan): QKey[] {
  const sub = plan.revenues.find((r) => r.id === ID.rev)?.kind === 'subscription'
  // 答えやすいもの（いま手元にある・出ていくお金）から聞き、見込みが要る値段と売れる数は最後に聞く
  return sub ? ['cash', 'startup', 'fixed', 'staff', 'price', 'cogs', 'volume', 'churn'] : ['cash', 'startup', 'fixed', 'staff', 'price', 'cogs', 'volume']
}

export function questionText(plan: Plan, key: QKey): QText {
  return bizOf(plan).q[key] ?? COMMON[key]
}

/** 事業の種類を選んだときの、目安の数字が入った計画（全部「仮」） */
export function startPlan(type: BizType, start: string): Plan {
  const b = BIZ.find((x) => x.key === type) ?? BIZ[BIZ.length - 1]
  const d = b.d
  const ed = ENTITY_DEFAULTS[b.entity]
  const plan = blankPlan({
    startMonth: start, businessName: b.key === 'other' ? '新しい事業' : b.title, entity: b.entity, taxRate: ed.taxRate, minTax: ed.minTax,
    initialCash: d.cash, bizType: b.key,
    revenues: [
      b.sub
        ? newRevenue(start, 'subscription', { id: ID.rev, name: b.streamName, price: d.price, customers0: 0, newCustomers: d.volume, churnRate: d.churn, cogsRate: d.cogsRate })
        : newRevenue(start, 'unit', { id: ID.rev, name: b.streamName, price: d.price, quantity: d.volume, rampMonths: d.ramp, cogsRate: d.cogsRate }),
    ],
    costs: [newCost(start, 'fixed', { id: ID.fixed, name: '家賃・光熱費など', amount: d.fixed })],
    staff: d.staffCount > 0 ? [newStaff(start, { id: ID.staff, name: 'スタッフ', count: d.staffCount, monthlySalary: d.staffSalary }, b.entity)] : [],
    investments: d.startup > 0 ? [newInvestment(start, { id: ID.startup, name: '開業にかかるお金', amount: d.startup, usefulLife: 5 })] : [],
  })
  return { ...plan, tentative: questions(plan) }
}

const rev = (p: Plan) => p.revenues.find((r) => r.id === ID.rev)

/** その質問が、いまの計画でも聞けるか（くわしい画面で項目を消したあとなどは聞けない） */
export function canAsk(plan: Plan, key: QKey): boolean {
  if (key === 'fixed' || key === 'staff' || key === 'startup' || key === 'cash') return true
  return !!rev(plan)
}

export function getField(plan: Plan, f: FieldKey): number {
  const r = rev(plan)
  switch (f) {
    case 'price': return r?.price ?? 0
    case 'volume': return !r ? 0 : r.factors?.length ? factorProduct(r.factors) : r.kind === 'subscription' ? r.newCustomers : r.quantity
    case 'churn': return r?.churnRate ?? 0
    case 'cogsYen': return r ? Math.round((r.price * r.cogsRate) / 100) : 0
    case 'fixed': return plan.costs.find((c) => c.id === ID.fixed)?.amount ?? 0
    case 'staffCount': return plan.staff.find((s) => s.id === ID.staff)?.count ?? 0
    case 'staffSalary': return plan.staff.find((s) => s.id === ID.staff)?.monthlySalary ?? bizOf(plan).d.staffSalary
    case 'startup': return plan.investments.find((i) => i.id === ID.startup)?.amount ?? 0
    case 'cash': return plan.initialCash
  }
}

/** 答えを計画に書き込む */
export function setField(plan: Plan, f: FieldKey, v: number): Plan {
  const S = plan.startMonth
  const upRev = (patch: (r: NonNullable<ReturnType<typeof rev>>) => object) => ({ ...plan, revenues: plan.revenues.map((r) => (r.id === ID.rev ? { ...r, ...patch(r) } : r)) })
  switch (f) {
    case 'price':
      // 仕入れに答えたあとは、値段を変えても「1回あたりの仕入れ（円）」は変えない → 原価率を計算し直す。
      // まだ答えていない（目安の）あいだは、割合のほうを保つ。
      // 途中の入力（1500 と打つ途中の 1 や 15）で情報が消えないよう、ここでは 100% で切らない。
      if ((plan.tentative ?? []).includes('cogs')) return upRev(() => ({ price: v }))
      return upRev((r) => ({ price: v, cogsRate: v > 0 ? (r.price * r.cogsRate) / v : r.cogsRate }))
    case 'volume': return upRev((r) => (r.kind === 'subscription' ? { newCustomers: v } : { quantity: v }))
    case 'churn': return upRev(() => ({ churnRate: Math.min(100, v) }))
    case 'cogsYen': return upRev((r) => ({ cogsRate: r.price > 0 ? Math.min(100, (v / r.price) * 100) : 0 }))
    case 'fixed': {
      const has = plan.costs.some((c) => c.id === ID.fixed)
      return { ...plan, costs: has ? plan.costs.map((c) => (c.id === ID.fixed ? { ...c, amount: v } : c)) : [newCost(S, 'fixed', { id: ID.fixed, name: '家賃・光熱費など', amount: v }), ...plan.costs] }
    }
    case 'staffCount':
    case 'staffSalary': {
      const cur = plan.staff.find((s) => s.id === ID.staff)
      const count = f === 'staffCount' ? v : cur?.count ?? 0
      const salary = f === 'staffSalary' ? v : cur?.monthlySalary ?? bizOf(plan).d.staffSalary
      if (cur) return { ...plan, staff: plan.staff.map((s) => (s.id === ID.staff ? { ...s, count, monthlySalary: salary } : s)) }
      return { ...plan, staff: [newStaff(S, { id: ID.staff, name: 'スタッフ', count, monthlySalary: salary }, plan.entity), ...plan.staff] }
    }
    case 'startup': {
      const has = plan.investments.some((i) => i.id === ID.startup)
      return { ...plan, investments: has ? plan.investments.map((i) => (i.id === ID.startup ? { ...i, amount: v } : i)) : [newInvestment(S, { id: ID.startup, name: '開業にかかるお金', amount: v, usefulLife: 5 }), ...plan.investments] }
    }
    case 'cash': return { ...plan, initialCash: v }
  }
}

/** 「細かく考える」: 数量を、その事業に合った掛け算に分ける／やめる */
export function setBreakdown(plan: Plan, on: boolean): Plan {
  const b = bizOf(plan)
  return {
    ...plan,
    revenues: plan.revenues.map((r) => {
      if (r.id !== ID.rev) return r
      if (on) return { ...r, factors: b.factors.map((f) => newFactor(f.name, f.value, f.unit, f.op ? { op: f.op } : {})) }
      const v = r.factors?.length ? Math.round(factorProduct(r.factors) * 10) / 10 : getField(plan, 'volume')
      const { factors: _f, ...rest } = r
      void _f
      return r.kind === 'subscription' ? { ...rest, newCustomers: v } : { ...rest, quantity: v }
    }),
  }
}

export function setFactor(plan: Plan, i: number, value: number): Plan {
  return { ...plan, revenues: plan.revenues.map((r) => (r.id === ID.rev && r.factors ? { ...r, factors: r.factors.map((f, j) => (j === i ? { ...f, value } : f)) } : r)) }
}

export function breakdown(plan: Plan): Factor[] | null {
  const f = rev(plan)?.factors
  return f && f.length ? f : null
}

/** 答えた（仮でなくなった） */
export function confirm(plan: Plan, key: QKey): Plan {
  return { ...plan, tentative: (plan.tentative ?? []).filter((k) => k !== key) }
}

/** 「わからない」: 目安の数字に戻して、仮のままにする */
export function skip(plan: Plan, key: QKey): Plan {
  const d = bizOf(plan).d
  let p = plan
  if (key === 'price') p = setField(p, 'price', d.price)
  if (key === 'volume') p = setField(setBreakdown(p, false), 'volume', d.volume)
  if (key === 'churn') p = setField(p, 'churn', d.churn)
  if (key === 'cogs') p = setField(p, 'cogsYen', Math.round((getField(p, 'price') * d.cogsRate) / 100))
  if (key === 'fixed') p = setField(p, 'fixed', d.fixed)
  if (key === 'staff') p = setField(setField(p, 'staffCount', d.staffCount), 'staffSalary', d.staffSalary)
  if (key === 'startup') p = setField(p, 'startup', d.startup)
  if (key === 'cash') p = setField(p, 'cash', d.cash)
  const t = new Set(p.tentative ?? [])
  t.add(key)
  return { ...p, tentative: questions(p).filter((k) => t.has(k)) }
}

/** まだ仮のままの質問 */
export function pending(plan: Plan): QKey[] {
  const t = new Set(plan.tentative ?? [])
  return questions(plan).filter((k) => t.has(k) && canAsk(plan, k))
}

const n0 = (v: number) => Math.round(v).toLocaleString('ja-JP')
const n1 = (v: number) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString('ja-JP')

export interface Snapshot {
  /** 軌道に乗ったころ（12か月目）の1か月 */
  revenue: number
  profit: number
  /** 毎月かならず出ていくお金（人件費＋固定の経費） */
  fixed: number
  /** 1つ売ったときに手元に残る額（売値 − 仕入れ） */
  unitMargin: number
  /** 赤字にならないために必要な数（unit: 月の数量 / subscription: 契約数）。出せないときは null */
  breakEven: number | null
  volume: number
}

export function snapshot(plan: Plan, res: SimResult): Snapshot {
  const m = res.months[Math.min(11, res.months.length - 1)]
  const r = rev(plan)
  const i = r ? plan.revenues.indexOf(r) : -1
  const fixedCosts = plan.costs.reduce((a, c, ci) => a + (c.kind === 'fixed' ? m.costBy[ci] : 0), 0)
  const fixed = m.staff + fixedCosts
  const ratio = plan.costs.reduce((a, c) => a + (c.kind === 'ratio' ? c.ratio : 0), 0) / 100
  const unitMargin = r ? r.price * (1 - r.cogsRate / 100 - ratio) : 0
  return {
    revenue: m.revenue, profit: m.operatingProfit, fixed, unitMargin,
    breakEven: unitMargin > 0 ? fixed / unitMargin : null,
    volume: i >= 0 ? m.streams[i].quantity : 0,
  }
}

export interface Reaction { text: string; tone: 'good' | 'warn' | 'plain' }

/** 「わからない」を選んだときに使う目安を、言葉で */
export function skipLabel(plan: Plan, key: QKey): string {
  const b = bizOf(plan)
  const d = b.d
  switch (key) {
    case 'price': return yen(d.price)
    case 'volume': return `月${n1(d.volume)}${b.unit}`
    case 'churn': return `${d.churn}%`
    case 'cogs': return yen(Math.round((getField(plan, 'price') * d.cogsRate) / 100))
    case 'fixed': return yen(d.fixed)
    case 'staff': return d.staffCount > 0 ? `${d.staffCount}人・月給${yen(d.staffSalary)}` : '雇わない'
    case 'startup': return yen(d.startup)
    case 'cash': return yen(d.cash)
  }
}

/** 入力欄の例として見せる数字 */
export function exampleOf(plan: Plan, f: FieldKey): number {
  const d = bizOf(plan).d
  switch (f) {
    case 'price': return d.price
    case 'volume': return d.volume
    case 'churn': return d.churn
    case 'cogsYen': return Math.round((getField(plan, 'price') * d.cogsRate) / 100)
    case 'fixed': return d.fixed
    case 'staffCount': return Math.max(1, d.staffCount)
    case 'staffSalary': return d.staffSalary
    case 'startup': return d.startup
    case 'cash': return d.cash
  }
}

/** たとえ話に使う、きりのいい数（1・2・5 × 10^n） */
function niceNear(v: number): number {
  if (v <= 1) return 1
  const pow = 10 ** Math.floor(Math.log10(v))
  const c = [1, 2, 5, 10].map((k) => k * pow)
  return c.reduce((a, x) => (Math.abs(x - v) < Math.abs(a - v) ? x : a))
}

/**
 * 答えに対する、ふだんの言葉での反応。
 * have(k) が false の質問は「まだ聞いていない」ので、その数字は使わない（勝手に試算しない）。
 */
export function reaction(plan: Plan, res: SimResult, key: QKey, have: (k: QKey) => boolean = () => true): Reaction {
  const b = bizOf(plan)
  const u = b.unit
  const r = rev(plan)
  const s = snapshot(plan, res)
  const price = getField(plan, 'price')
  const vol = getField(plan, 'volume')
  const sub = r?.kind === 'subscription'
  const plain = (text: string): Reaction => ({ text, tone: 'plain' })

  const m12 = res.months[Math.min(11, res.months.length - 1)]
  // まだ聞いていない固定費・人件費は、必要な数の計算に入れない
  const knownFixed = Math.max(0, s.fixed - (have('staff') ? 0 : m12.staff) - (have('fixed') ? 0 : getField(plan, 'fixed')))
  const breakEven = s.unitMargin > 0 ? knownFixed / s.unitMargin : null
  const all = (ks: QKey[]) => ks.every((k) => !questions(plan).includes(k) || have(k))
  const word = u === '人' ? '会員' : '契約'
  /** 人を数える商売では「売る」ではなく「来る」 */
  const verb = u === '人' ? '来' : '売'
  /** 毎月の支払いをまかなうのに必要な数。売れる数に答えていれば、それと比べる */
  const breakEvenText = (): Reaction => {
    if (breakEven == null) return { text: '売るたびに手元に残るお金がないので、いくつ売っても赤字です。値段か仕入れを見直しましょう。', tone: 'warn' }
    const be = Math.ceil(breakEven)
    if (be <= 0) return plain('毎月かならず出ていくお金がないので、売れた分がそのまま残ります。')
    if (sub) {
      const head = `${word}が${n0(be)}${u}を超えると、毎月の支払いをまかなえます。`
      if (!have('volume')) return plain(head)
      const hit = res.months.find((m) => m.streams[plan.revenues.indexOf(r!)].customers >= be)
      return hit
        ? { text: `${head}いまのペースなら${hit.i + 1}か月目に届きます。`, tone: 'good' }
        : { text: `${head}いまのペースだと、${plan.years}年たっても届きません。`, tone: 'warn' }
    }
    const perDay = be / 30
    const head = `毎月の支払いをまかなうには、月に${n0(be)}${u}${perDay >= 1 ? `（1日あたり約${n1(perDay)}${u}）` : ''}${verb}る必要があります。`
    if (!have('volume')) return plain(head)
    return vol >= be
      ? { text: `${head}見込みは月${n1(vol)}${u}なので、${n1(vol - be)}${u}ぶんの余裕があります。`, tone: 'good' }
      : { text: `${head}見込みは月${n1(vol)}${u}なので、あと${n1(be - vol)}${u}足りません。`, tone: 'warn' }
  }
  /** 売上がなくても、手元のお金で何か月もつか */
  const runway = (): string => {
    if (!have('cash') || knownFixed <= 0) return ''
    const rest = getField(plan, 'cash') - (have('startup') ? getField(plan, 'startup') : 0)
    if (rest <= 0) return ''
    const n = Math.floor(rest / knownFixed)
    return n >= 1 ? `売上がまったくなくても、手元のお金で約${n0(n)}か月もちます。` : '売上がないと、手元のお金では1か月もちません。'
  }
  const cashText = (): Reaction => {
    const k = res.kpis
    return k.shortMonth != null
      ? { text: `このままだと、${k.shortMonth + 1}か月目にお金が足りなくなります。あと${yen(k.fundingGap)}を用意できれば足ります（借りる・貯める・始めるときのお金を減らす）。`, tone: 'warn' }
      : { text: `お金が足りなくなる月はありません。いちばん減るのは${k.minCashMonth + 1}か月目で、そのときも${yen(k.minCash)}残ります。`, tone: 'good' }
  }
  const ALL: QKey[] = ['cash', 'startup', 'fixed', 'staff', 'price', 'cogs', 'volume', 'churn']

  switch (key) {
    case 'cash': {
      if (all(ALL)) return cashText()
      const c = getField(plan, 'cash')
      return plain(c > 0 ? `元手は${yen(c)}。ここから、始めるときのお金と毎月の支払いを出していきます。` : '元手は0円。始めるときのお金は、借りるなどして用意することになります。')
    }
    case 'startup': {
      const a = getField(plan, 'startup')
      if (all(ALL)) {
        if (a <= 0) return plain('始めるときにまとまったお金はかからない前提です。')
        return s.profit > 0
          ? { text: `始めるのに${yen(a)}。軌道に乗ったあとの月の利益（${yen(s.profit)}）で割ると、約${n0(Math.ceil(a / s.profit))}か月で取り戻せます。`, tone: 'good' }
          : { text: `始めるのに${yen(a)}。いまの見込みでは毎月の利益が出ないので、このままでは取り戻せません。`, tone: 'warn' }
      }
      if (a <= 0) return plain('始めるときにまとまったお金はかからないので、元手はそのまま残ります。')
      if (!have('cash')) return plain(`始めるのに${yen(a)}かかります。`)
      const rest = getField(plan, 'cash') - a
      return rest >= 0
        ? plain(`始めるのに${yen(a)}。元手から引くと、${yen(rest)}残ります。`)
        : { text: `始めるのに${yen(a)}。元手より${yen(-rest)}多いので、その分は借りるなどして用意する必要があります。`, tone: 'warn' }
    }
    case 'fixed':
    case 'staff': {
      const cnt = getField(plan, 'staffCount')
      const head = key === 'staff'
        ? `${cnt > 0 ? `人件費は月${yen(m12.staff)}${plan.entity === 'corp' ? '（社会保険などの会社負担を含む）' : ''}。` : '人を雇わないので、人件費は0円です。'}毎月かならず出ていくお金は、合わせて${yen(knownFixed)}。`
        : `毎月かならず出ていくお金は${have('staff') ? '、人件費と合わせて' : ''}${yen(knownFixed)}。`
      if (have('price')) { const be = breakEvenText(); return { ...be, text: head + be.text } }
      return plain(head + runway())
    }
    case 'price': {
      if (sub) return have('cogs') ? (() => { const be = breakEvenText(); return { ...be, text: `月${yen(price)}。${be.text}` } })()
        : plain(`月${yen(price)}。${knownFixed > 0 ? `${word}が${n0(Math.ceil(knownFixed / Math.max(1, price)))}${u}で、毎月の支払い（${yen(knownFixed)}）と同じ額になります。` : `${word}が10${u}で月${yen(price * 10)}の売上になります。`}`)
      if (have('cogs')) { const be = breakEvenText(); return { ...be, text: `1${u}あたり${yen(price)}。${be.text}` } }
      if (knownFixed > 0 && price > 0) return plain(`1${u}あたり${yen(price)}。月に${n0(Math.ceil(knownFixed / price))}${u}${verb}ると、毎月の支払い（${yen(knownFixed)}）と同じ額になります。`)
      const a = niceNear(b.d.volume / 2)
      return plain(`1${u}あたり${yen(price)}。月に${n0(a)}${u}で${yen(price * a)}、${n0(a * 2)}${u}で${yen(price * a * 2)}の売上になります。`)
    }
    case 'cogs': {
      const cy = getField(plan, 'cogsYen')
      const left = price - cy
      if (left <= 0) return { text: `${yen(price)}で売って、仕入れが${yen(cy)}。売るたびにお金が減ってしまいます。`, tone: 'warn' }
      const be = breakEvenText()
      return { ...be, text: `${yen(price)}のうち${yen(cy)}が仕入れ・材料で、1${u}あたり${yen(left)}が手元に残ります。${be.text}` }
    }
    case 'volume': {
      const be = breakEvenText()
      if (sub) {
        const c = m12.streams[plan.revenues.indexOf(r!)].customers
        return { ...be, text: `毎月${n1(vol)}${u}ずつ増えると、1年後は約${n0(c)}${u}。そのときの月の売上は${yen(m12.revenue)}です。${be.text}` }
      }
      return { ...be, text: `月の売上は ${yen(price)} × ${n1(vol)}${u} = ${yen(price * vol)}。${be.text}` }
    }
    case 'churn': {
      const c = getField(plan, 'churn')
      if (c <= 0) return plain('だれもやめない前提です。実際には少しずつやめる人が出るので、1〜3%は見ておくと安心です。')
      return plain(`毎月${c}%がやめると、増える数とやめる数がつり合って、約${n0(vol / (c / 100))}${u}で頭打ちになります（毎月入る数 ÷ やめる割合）。`)
    }
  }
}
