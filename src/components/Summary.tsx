import type { Plan } from '../model/types'
import type { SimResult } from '../model/engine'
import { yen, pct } from '../model/format'
import { ymLabel } from '../model/month'

export function monthName(res: SimResult, i: number | null, short = false): string {
  if (i == null) return '—'
  const m = res.months[i]
  return short ? `${i + 1}か月目` : `${i + 1}か月目（${ymLabel(m.ym)}）`
}

export function verdict(plan: Plan, res: SimResult): { tone: 'good' | 'warn' | 'danger'; title: string; desc: string } {
  const k = res.kpis
  const Y = plan.years
  if (k.shortMonth != null) {
    const short = res.months[k.shortMonth]
    return {
      tone: 'danger',
      title: `${k.shortMonth + 1}か月目に資金が足りなくなりそうです`,
      desc: `${ymLabel(short.ym)}に資金がマイナスになり、いちばん少ないときで${yen(k.minCash)}。最初にあと${yen(k.fundingGap)}を出資や借入で用意すれば、マイナスにならずに済む計算です（借入なら返済と利息の分も上乗せが必要）。費用や売上の前提を見直す手もあります。`,
    }
  }
  if (k.profitMonth == null) {
    return {
      tone: 'warn',
      title: `${Y}年のうちに黒字になりません`,
      desc: `${Y}年目の営業利益は${yen(k.lastOperatingProfit)}。売上を${k.breakEvenRevenue != null ? `年${yen(k.breakEvenRevenue)}` : 'もっと'}まで伸ばすと、トントンになります。`,
    }
  }
  return {
    tone: 'good',
    title: k.profitMonth === 0 ? '最初の月から黒字の見込みです' : `${k.profitMonth + 1}か月目に黒字になりそうです`,
    desc: `資金がいちばん減るのは${monthName(res, k.minCashMonth)}で、残り${yen(k.minCash)}。${Y}年目の営業利益は${yen(k.lastOperatingProfit)}（利益率${pct(k.lastMargin, 0)}）です。`,
  }
}

export function Verdict({ plan, res, compact }: { plan: Plan; res: SimResult; compact?: boolean }) {
  const v = verdict(plan, res)
  const k = res.kpis
  const Y = plan.years
  return (
    <div className={`gd-verdict gd-verdict--${v.tone}`}>
      <div className="gd-verdict__eyebrow">ひとことで言うと</div>
      <div className="gd-verdict__title" style={compact ? { fontSize: 20 } : undefined}>{v.title}</div>
      {!compact && <p className="gd-verdict__desc">{v.desc}</p>}
      <div className="gd-stats">
        <Stat label="黒字になる月" value={k.profitMonth == null ? `${Y}年以内はなし` : monthName(res, k.profitMonth, true)} sub={k.profitMonth != null ? ymLabel(res.months[k.profitMonth].ym) : undefined} tone={k.profitMonth == null ? 'danger' : undefined} small />
        <Stat label="いちばん少ない資金" value={yen(k.minCash)} tone={k.minCash < 0 ? 'danger' : undefined} sub={k.fundingGap > 0 ? `あと${yen(k.fundingGap)}必要` : compact ? ymLabel(res.months[k.minCashMonth].ym) : monthName(res, k.minCashMonth)} />
        <Stat label={`${Y}年目の営業利益`} value={yen(k.lastOperatingProfit)} tone={k.lastOperatingProfit < 0 ? 'danger' : 'good'} sub={`売上 ${yen(k.lastRevenue)}`} />
        {!compact && <Stat label="累積の赤字が消える月" value={k.cumBreakevenMonth == null ? `${Y}年以内はなし` : k.cumBreakevenMonth === 0 ? '赤字なし' : monthName(res, k.cumBreakevenMonth, true)} small sub={[k.cumBreakevenMonth ? ymLabel(res.months[k.cumBreakevenMonth].ym) : '', k.maxCumLoss < 0 ? `赤字の底 ${yen(k.maxCumLoss)}` : ''].filter(Boolean).join('・') || undefined} />}
      </div>
    </div>
  )
}

export function Stat({ label, value, sub, tone, small }: { label: string; value: string; sub?: string; tone?: 'good' | 'danger' | 'accent'; small?: boolean }) {
  return (
    <div className={`gd-stat${tone ? ` gd-stat--${tone}` : ''}`}>
      <span className="gd-stat__label">{label}</span>
      <span className="gd-stat__value" style={small ? { fontSize: 18 } : undefined}>{value}</span>
      {sub && <span className="gd-stat__sub">{sub}</span>}
    </div>
  )
}
