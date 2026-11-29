import { describe, expect, it } from 'vitest'
import { simulate } from './engine'
import { blankPlan, newCost, newFactor, newInvestment, newLoan, newRevenue, newStaff, newInjection, normalizePlan } from './defaults'
import { BIZ, confirm, getField, pending, questions, reaction, setBreakdown, setFactor, setField, skip, snapshot, startPlan } from './wizard'
import { TEMPLATES } from './templates'
import { applyAdjust, NO_ADJUST } from './adjust'
import { sensitivity } from './sensitivity'
import { encodePlan, decodePlan } from './share'
import { parseAiAnswer, planToJson } from './ai'
import { explain, plLines, cfLines, periodValue } from './lines'
import { yen } from './format'

const S = '2026-01'
const base = () => blankPlan({ startMonth: S, years: 2, revenues: [], costs: [], initialCash: 0, entity: 'sole', taxRate: 0, minTax: 0 })

describe('売上', () => {
  it('単価×数量', () => {
    const p = base()
    p.revenues = [newRevenue(S, 'unit', { price: 1000, quantity: 100, cogsRate: 30 })]
    const r = simulate(p)
    expect(r.months[0].revenue).toBe(100000)
    expect(r.months[0].cogs).toBe(30000)
    expect(r.years[0].revenue).toBe(1200000)
    expect(r.years[0].grossProfit).toBe(840000)
  })
  it('伸び率は1年ごとの階段', () => {
    const p = base()
    p.revenues = [newRevenue(S, 'unit', { price: 1000, quantity: 100, quantityGrowth: 10, cogsRate: 0 })]
    const r = simulate(p)
    expect(r.months[11].revenue).toBe(100000)
    expect(r.months[12].revenue).toBeCloseTo(110000)
  })
  it('立ち上がり期間', () => {
    const p = base()
    p.revenues = [newRevenue(S, 'unit', { price: 1000, quantity: 100, rampMonths: 4, cogsRate: 0 })]
    const r = simulate(p)
    expect(r.months.slice(0, 5).map((m) => m.revenue)).toEqual([25000, 50000, 75000, 100000, 100000])
  })
  it('サブスクの契約数 = 前月 − 解約 + 新規', () => {
    const p = base()
    p.revenues = [newRevenue(S, 'subscription', { price: 1000, customers0: 100, newCustomers: 10, churnRate: 10, cogsRate: 0 })]
    const r = simulate(p)
    expect(r.months[0].streams[0].customers).toBe(110)
    expect(r.months[1].streams[0].customers).toBeCloseTo(110 - 11 + 10)
    expect(r.months[1].revenue).toBeCloseTo(109000)
  })
  it('開始月より前は売上なし', () => {
    const p = base()
    p.revenues = [newRevenue('2026-04', 'fixed', { amount: 50000, cogsRate: 0 })]
    const r = simulate(p)
    expect(r.months[2].revenue).toBe(0)
    expect(r.months[3].revenue).toBe(50000)
  })
  it('季節の波', () => {
    const p = base()
    const season = Array(12).fill(100); season[11] = 200
    p.revenues = [newRevenue(S, 'unit', { price: 100, quantity: 10, cogsRate: 0, seasonality: season })]
    const r = simulate(p)
    expect(r.months[11].revenue).toBe(2000)
    expect(r.months[10].revenue).toBe(1000)
  })
})

describe('費用', () => {
  it('人件費 = 人数×月給×(1+賞与/12)×(1+会社負担)', () => {
    const p = base()
    p.staff = [newStaff(S, { count: 2, monthlySalary: 300000, bonusMonths: 2.4, welfareRate: 15 })]
    const r = simulate(p)
    expect(r.months[0].staff).toBeCloseTo(2 * 300000 * 1.2 * 1.15)
  })
  it('人員の開始・終了', () => {
    const p = base()
    p.staff = [newStaff('2026-03', { count: 1, monthlySalary: 100000, welfareRate: 0, end: '2026-05' })]
    const r = simulate(p)
    expect(r.months.map((m) => m.staff).slice(0, 7)).toEqual([0, 0, 100000, 100000, 100000, 0, 0])
  })
  it('売上連動の経費', () => {
    const p = base()
    p.revenues = [newRevenue(S, 'fixed', { amount: 1000000, cogsRate: 0 })]
    p.costs = [newCost(S, 'ratio', { ratio: 10 }), newCost(S, 'fixed', { amount: 200000 })]
    const r = simulate(p)
    expect(r.months[0].costs).toBe(300000)
    expect(r.months[0].operatingProfit).toBe(700000)
  })
  it('減価償却と投資の資金', () => {
    const p = base()
    p.initialCash = 1200000
    p.investments = [newInvestment(S, { amount: 1200000, usefulLife: 1 })]
    const r = simulate(p)
    expect(r.months[0].depreciation).toBe(100000)
    expect(r.months[0].cash).toBe(0)
    expect(r.years[0].depreciation).toBeCloseTo(1200000)
    expect(r.years[1].depreciation).toBe(0)
  })
  it('耐用年数0は一括で費用', () => {
    const p = base()
    p.investments = [newInvestment(S, { amount: 500000, usefulLife: 0 })]
    const r = simulate(p)
    expect(r.months[0].oneTimeExpense).toBe(500000)
    expect(r.months[0].operatingProfit).toBe(-500000)
  })
})

describe('資金', () => {
  it('借入は元利均等で返し終わる', () => {
    const p = base()
    p.years = 3
    p.loans = [newLoan(S, { amount: 1200000, rate: 0, years: 1, graceMonths: 0 })]
    const r = simulate(p)
    expect(r.months[0].loanIn).toBe(1200000)
    expect(r.months[1].principal).toBeCloseTo(100000)
    expect(r.months[12].loanBalance).toBeCloseTo(0)
    expect(r.months[13].principal).toBe(0)
    expect(r.months[35].cash).toBeCloseTo(0)
  })
  it('据置期間は利息だけ', () => {
    const p = base()
    p.loans = [newLoan(S, { amount: 1200000, rate: 12, years: 1, graceMonths: 3 })]
    const r = simulate(p)
    expect(r.months[1].interest).toBeCloseTo(12000)
    expect(r.months[1].principal).toBe(0)
    expect(r.months[3].principal).toBe(0)
    expect(r.months[4].principal).toBeGreaterThan(0)
    const totalPrincipal = r.months.reduce((a, m) => a + m.principal, 0)
    expect(totalPrincipal).toBeCloseTo(1200000, 0)
  })
  it('売掛金のサイト', () => {
    const p = base()
    p.receivableMonths = 2
    p.revenues = [newRevenue(S, 'fixed', { amount: 100000, cogsRate: 0 })]
    const r = simulate(p)
    expect(r.months[0].collections).toBe(0)
    expect(r.months[1].collections).toBe(0)
    expect(r.months[2].collections).toBe(100000)
  })
  it('出資は利益にならず、補助金は利益になる', () => {
    const p = base()
    p.injections = [newInjection(S, { kind: 'equity', amount: 1000000 }), newInjection(S, { kind: 'subsidy', amount: 300000 })]
    const r = simulate(p)
    expect(r.months[0].ordinaryProfit).toBe(300000)
    expect(r.months[0].cash).toBe(1300000)
  })
})

describe('税金', () => {
  it('繰越欠損を差し引いて年度末に計上、2か月後に払う', () => {
    const p = base()
    p.years = 3
    p.entity = 'corp'; p.taxRate = 30; p.minTax = 70000
    p.revenues = [newRevenue(S, 'fixed', { amount: 100000, cogsRate: 0 })]
    p.investments = [newInvestment(S, { amount: 1500000, usefulLife: 0 })]
    const r = simulate(p)
    // 1年目: 1,200,000 − 1,500,000 = −300,000 → 均等割だけ
    expect(r.months[11].tax).toBe(70000)
    // 2年目: 1,200,000 − 繰越 300,000 = 900,000 × 30% + 70,000
    expect(r.months[23].tax).toBeCloseTo(900000 * 0.3 + 70000)
    expect(r.months[13].taxPaid).toBe(70000)
  })
})

describe('KPI', () => {
  it('黒字化と資金ショート', () => {
    const p = base()
    p.initialCash = 100000
    p.revenues = [newRevenue(S, 'unit', { price: 1000, quantity: 100, quantityGrowth: 0, rampMonths: 10, cogsRate: 0 })]
    p.costs = [newCost(S, 'fixed', { amount: 60000 })]
    const r = simulate(p)
    expect(r.kpis.profitMonth).toBe(6) // 7か月目に70,000 > 60,000
    expect(r.kpis.shortMonth).not.toBeNull()
    expect(r.kpis.breakEvenRevenue).toBeCloseTo(720000)
    expect(r.kpis.fundingGap).toBeGreaterThanOrEqual(-r.kpis.minCash)
    expect(r.kpis.fundingGap % 100000).toBe(0)
  })

  it('足りない額を最初の資金に足すと、マイナスにならない', () => {
    const p = base()
    p.initialCash = 100000
    p.revenues = [newRevenue(S, 'unit', { price: 1000, quantity: 100, quantityGrowth: 0, rampMonths: 10, cogsRate: 0 })]
    p.costs = [newCost(S, 'fixed', { amount: 60000 })]
    const gap = simulate(p).kpis.fundingGap
    expect(gap).toBeGreaterThan(0)
    p.initialCash += gap
    const r = simulate(p)
    expect(r.kpis.shortMonth).toBeNull()
    expect(r.kpis.fundingGap).toBe(0)
  })
})

describe('ひな形・調整・感応度', () => {
  it('どのひな形も計算できて、数字が有限', () => {
    for (const t of TEMPLATES) {
      const r = simulate(t.build(S))
      for (const m of r.months) expect(Number.isFinite(m.cash)).toBe(true)
      expect(r.years.length).toBe(5)
    }
  })
  it('単価+10%で売上が1.1倍', () => {
    const p = TEMPLATES[0].build(S)
    const a = simulate(p).kpis.totalRevenue
    const b = simulate(applyAdjust(p, { ...NO_ADJUST, price: 10 })).kpis.totalRevenue
    expect(b / a).toBeCloseTo(1.1)
  })
  it('感応度は大きい順', () => {
    const rows = sensitivity(TEMPLATES[1].build(S))
    expect(rows.length).toBeGreaterThan(3)
    const mag = rows.map((r) => Math.max(Math.abs(r.up.profit), Math.abs(r.down.profit)))
    expect([...mag].sort((a, b) => b - a)).toEqual(mag)
  })
})

describe('保存・共有・AI', () => {
  it('共有リンクで元に戻る', () => {
    const p = TEMPLATES[3].build(S)
    const q = decodePlan(encodePlan(p))!
    expect(simulate(q).kpis.totalRevenue).toBeCloseTo(simulate(p).kpis.totalRevenue)
    expect(q.revenues[0].seasonality).toEqual(p.revenues[0].seasonality)
  })
  it('AIの答え（文章まじり・コメント・末尾カンマ）からJSONを取り出す', () => {
    const json = planToJson(TEMPLATES[0].build(S))
    const text = `はい、こちらです。\n\`\`\`json\n${json.replace('"years": 5,', '"years": 5, // 5年分').replace(/\n\}$/, ',\n}')}\n\`\`\`\n確かめるべき点は…`
    const { plan } = parseAiAnswer(text)
    expect(plan).not.toBeNull()
    expect(plan!.revenues.length).toBe(2)
    expect(plan!.years).toBe(5)
  })
  it('変なJSONでも壊れない', () => {
    const p = normalizePlan({ years: 99, revenues: [{ kind: 'xxx', price: '3,000円' }, 'bad'], staff: null, startMonth: '2027/4' })
    expect(p.years).toBe(10)
    expect(p.revenues[0].kind).toBe('unit')
    expect(p.revenues[0].price).toBe(3000)
    expect(p.startMonth).toBe('2027-04')
    expect(() => simulate(p)).not.toThrow()
  })
})

describe('内訳', () => {
  it('どの行の内訳も作れて、年の合計が一致', () => {
    const p = TEMPLATES[0].build(S)
    const r = simulate(p)
    for (const l of [...plLines(p), ...cfLines(p)]) {
      const e = explain(p, r, l.key, 1)
      expect(e.title).toBeTruthy()
      if (l.key !== 'cash') expect(e.total).toBe(yen(periodValue(r, l.key, 1)))
    }
  })
})

describe('表示', () => {
  it('億・万', () => {
    expect(yen(130000000)).toBe('1億3,000万円')
    expect(yen(12340000)).toBe('1,234万円')
    expect(yen(-56000)).toBe('−5.6万円')
    expect(yen(3500)).toBe('3,500円')
  })
})

describe('構造（数量の分解・1つあたりの経費・上限）', () => {
  it('数量 = 席数 × 回転数 × 営業日数', () => {
    const p = base()
    p.revenues = [newRevenue(S, 'unit', { price: 1000, quantity: 1, cogsRate: 0, factors: [newFactor('席数', 20, '席'), newFactor('回転数', 2.5, '回'), newFactor('営業日数', 26, '日')] })]
    const r = simulate(p)
    expect(r.months[0].streams[0].quantity).toBeCloseTo(1300)
    expect(r.months[0].revenue).toBeCloseTo(1300000)
  })

  it('% は100で割り、÷ は割る。数字ごとに伸び率を持つ', () => {
    const p = base()
    p.revenues = [newRevenue(S, 'unit', { price: 100, cogsRate: 0, factors: [newFactor('働ける日数', 20, '日', { growth: 10 }), newFactor('埋まる割合', 70, '%'), newFactor('1件の日数', 7, '日', { op: 'div' })] })]
    const r = simulate(p)
    expect(r.months[0].streams[0].quantity).toBeCloseTo(2)
    expect(r.months[12].streams[0].quantity).toBeCloseTo(2.2)
  })

  it('月額の事業は、新規を分解できる', () => {
    const p = base()
    p.revenues = [newRevenue(S, 'subscription', { price: 1000, customers0: 0, churnRate: 0, cogsRate: 0, factors: [newFactor('体験', 10, '人'), newFactor('入会率', 50, '%')] })]
    const r = simulate(p)
    expect(r.months[0].streams[0].newCustomers).toBeCloseTo(5)
    expect(r.months[2].streams[0].customers).toBeCloseTo(15)
  })

  it('上限を超える分は売上にならない', () => {
    const p = base()
    p.revenues = [
      newRevenue(S, 'unit', { price: 1000, quantity: 100, quantityGrowth: 50, cogsRate: 0, capacity: 120 }),
      newRevenue(S, 'subscription', { price: 1000, customers0: 0, newCustomers: 10, churnRate: 0, cogsRate: 0, capacity: 25 }),
    ]
    const r = simulate(p)
    expect(r.months[0].streams[0].quantity).toBe(100)
    expect(r.months[12].streams[0].quantity).toBe(120)
    expect(r.months[5].streams[1].customers).toBe(25)
    expect(r.kpis.cappedMonth).toBe(2) // 契約数が3か月目に25で止まる
  })

  it('1つあたりの経費（売れた数・契約数・新規・人数に比例）', () => {
    const p = base()
    p.revenues = [
      newRevenue(S, 'unit', { price: 1000, quantity: 100, cogsRate: 0 }),
      newRevenue(S, 'subscription', { price: 1000, customers0: 10, newCustomers: 5, churnRate: 0, cogsRate: 0 }),
    ]
    p.staff = [newStaff(S, { count: 3, monthlySalary: 100000, welfareRate: 0 })]
    p.costs = [
      newCost(S, 'per', { amount: 600, basis: 'quantity' }),
      newCost(S, 'per', { amount: 200, basis: 'customers' }),
      newCost(S, 'per', { amount: 8000, basis: 'newCustomers' }),
      newCost(S, 'per', { amount: 5000, basis: 'headcount' }),
    ]
    const m = simulate(p).months[0]
    expect(m.costBy).toEqual([60000, 3000, 40000, 15000])
  })

  it('古い形のJSON（分解なし）もそのまま読める。分解つきは往復しても変わらない', () => {
    const old = normalizePlan({ revenues: [{ kind: 'unit', price: 100, quantity: 5 }], costs: [{ kind: 'fixed', amount: 10 }] })
    expect(old.revenues[0].factors).toBeUndefined()
    const p = base()
    p.revenues = [newRevenue(S, 'unit', { capacity: 50, factors: [newFactor('a', 2, '個'), newFactor('b', 3, '日', { op: 'div' })] })]
    p.costs = [newCost(S, 'per', { basis: 'newCustomers' })]
    const back = normalizePlan(JSON.parse(JSON.stringify(p)))
    expect(back.revenues[0].factors).toEqual(p.revenues[0].factors)
    expect(back.revenues[0].capacity).toBe(50)
    expect(back.costs[0].basis).toBe('newCustomers')
    expect(decodePlan(encodePlan(p))?.revenues[0].factors?.length).toBe(2)
  })
})

describe('質問で作る', () => {
  it('どの種類も、選んだ時点で計算できて、全部が仮', () => {
    for (const b of BIZ) {
      const p = startPlan(b.key, S)
      const r = simulate(p)
      expect(Number.isFinite(r.kpis.minCash)).toBe(true)
      expect(pending(p)).toEqual(questions(p))
      expect(questions(p).includes('churn')).toBe(b.sub)
      for (const k of questions(p)) expect(reaction(p, r, k).text.length).toBeGreaterThan(10)
    }
  })

  it('答えると仮でなくなり、わからないは目安に戻して仮のまま', () => {
    let p = startPlan('restaurant', S)
    p = confirm(setField(p, 'price', 1500), 'price')
    expect(getField(p, 'price')).toBe(1500)
    expect(pending(p).includes('price')).toBe(false)
    p = skip(p, 'price')
    expect(getField(p, 'price')).toBe(1200)
    expect(pending(p)[0]).toBe('cash') // 答えやすい「手元のお金」から聞く
  })

  it('値段を変えても、1回あたりの仕入れ（円）は変わらない', () => {
    let p = startPlan('restaurant', S)
    p = confirm(setField(p, 'cogsYen', 400), 'cogs')
    for (const v of [2, 20, 200, 2000]) p = setField(p, 'price', v) // 1文字ずつ打つ途中も通る
    expect(getField(p, 'cogsYen')).toBe(400)
    expect(p.revenues[0].cogsRate).toBeCloseTo(20)
  })

  it('まだ聞いていない数字は、反応に使わない', () => {
    let p = startPlan('freelance', S)
    p = setField(p, 'price', 400000)
    const asked = (ks: string[]) => (k: string) => ks.includes(k)
    // 値段だけ答えた段階: 目安の「月2件」で売上を言い切らない
    const t = reaction(p, simulate(p), 'price', asked(['price'])).text
    expect(t).not.toContain('なので')
    expect(t).toContain('1件で40万円')
    // 固定費の段階: まだ聞いていない人件費を足さない
    let q = startPlan('restaurant', S)
    q = setField(setField(setField(q, 'price', 1000), 'cogsYen', 400), 'fixed', 120000)
    const f = reaction(q, simulate(q), 'fixed', asked(['price', 'volume', 'cogs', 'fixed'])).text
    expect(f).toContain('12万円')
    expect(f).not.toContain('人件費')
    expect(f).toContain('月に200人')
    expect(f).toContain('来る必要')
    // 支払いを先に答えていれば、値段の時点で「何件で支払いと同じか」を返す
    p = setField(p, 'fixed', 80000)
    expect(reaction(p, simulate(p), 'price', asked(['cash', 'startup', 'fixed', 'staff', 'price'])).text).toContain('月に1件売ると、毎月の支払い（8万円）と同じ額')
  })

  it('仕入れにまだ答えていないあいだは、値段を変えると割合のほうを保つ', () => {
    let p = startPlan('restaurant', S)
    for (const v of [1, 15, 150, 1500]) p = setField(p, 'price', v)
    expect(p.revenues[0].cogsRate).toBeCloseTo(32)
    expect(getField(p, 'cogsYen')).toBe(480)
  })

  it('細かく考える: 分けた数字の掛け算が数量になり、やめると1つの数字に戻る', () => {
    let p = setBreakdown(startPlan('restaurant', S), true)
    expect(getField(p, 'volume')).toBeCloseTo(1300)
    p = setFactor(p, 0, 30)
    expect(getField(p, 'volume')).toBeCloseTo(1950)
    p = setBreakdown(p, false)
    expect(p.revenues[0].factors).toBeUndefined()
    expect(p.revenues[0].quantity).toBeCloseTo(1950)
  })

  it('赤字にならない数 = 毎月の固定費 ÷ 1つあたりの残り', () => {
    let p = startPlan('other', S)
    p = setField(setField(setField(p, 'price', 1000), 'cogsYen', 400), 'fixed', 120000)
    p = setField(p, 'staffCount', 0)
    const s = snapshot(p, simulate(p))
    expect(s.unitMargin).toBeCloseTo(600)
    expect(s.breakEven).toBeCloseTo(200)
    expect(reaction(p, simulate(p), 'fixed').text).toContain('月に200個')
  })

  it('人を雇わない → 雇う、始めるお金 0 → あり、を行き来できる', () => {
    let p = startPlan('freelance', S)
    expect(p.staff.length).toBe(0)
    p = setField(setField(p, 'staffCount', 1), 'staffSalary', 300000)
    expect(simulate(p).months[0].staff).toBe(300000)
    p = setField(p, 'startup', 0)
    expect(simulate(p).months[0].capex).toBe(0)
  })
})
