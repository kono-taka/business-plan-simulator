import type { Plan } from '../model/types'
import type { SimResult } from '../model/engine'
import { yen } from '../model/format'
import { ymLabel } from '../model/month'

export function monthName(res: SimResult, i: number | null, short = false): string {
  if (i == null) return '—'
  const m = res.months[i]
  return short ? `${i + 1}か月目` : `${i + 1}か月目（${ymLabel(m.ym)}）`
}

export function verdict(plan: Plan, res: SimResult): { tone: 'good' | 'warn' | 'danger'; title: string; desc: string } {
  const k = res.kpis
  const Y = plan.years
  const lastMonthly = k.lastOperatingProfit / 12
  if (k.shortMonth != null) {
    return {
      tone: 'danger',
      title: `${k.shortMonth + 1}か月目にお金が足りなくなります`,
      desc: `いちばん足りないときで${yen(-k.minCash)}の不足です。始める前にあと${yen(k.fundingGap)}を用意するか、支払いを減らす・売上を早く立てることで埋められます。`,
    }
  }
  if (k.profitMonth == null) {
    return {
      tone: 'warn',
      title: `${Y}年のうちに黒字になりません`,
      desc: `${Y}年目は月あたり${yen(-lastMonthly)}の赤字です。${k.breakEvenRevenue != null ? `月の売上が${yen(k.breakEvenRevenue / 12)}あれば、赤字がなくなります。` : '売れるほど赤字が増える形になっています。値段か仕入れを見直してください。'}`,
    }
  }
  return {
    tone: 'good',
    title: k.profitMonth === 0 ? '最初の月から黒字です' : `${k.profitMonth + 1}か月目から黒字です`,
    desc: `お金がいちばん減るのは${monthName(res, k.minCashMonth)}で、そのとき${yen(k.minCash)}残ります。${Y}年目は月あたり${yen(lastMonthly)}の利益です。`,
  }
}

export function Verdict({ plan, res, compact }: { plan: Plan; res: SimResult; compact?: boolean }) {
  const v = verdict(plan, res)
  const k = res.kpis
  const Y = plan.years
  return (
    <div className={`gd-verdict gd-verdict--${v.tone}`}>
      <div className="gd-verdict__title" style={compact ? { fontSize: 20 } : undefined}>{v.title}</div>
      {!compact && <p className="gd-verdict__desc">{v.desc}</p>}
      <div className="gd-stats">
        <Stat label="黒字になる月" value={k.profitMonth == null ? `${Y}年以内はなし` : monthName(res, k.profitMonth, true)} sub={k.profitMonth != null ? ymLabel(res.months[k.profitMonth].ym) : undefined} tone={k.profitMonth == null ? 'danger' : undefined} small />
        <Stat label="いちばん少ないお金" value={yen(k.minCash)} tone={k.minCash < 0 ? 'danger' : undefined} sub={k.fundingGap > 0 ? `あと${yen(k.fundingGap)}必要` : ymLabel(res.months[k.minCashMonth].ym)} />
        <Stat label={`${Y}年目の月の利益`} value={yen(k.lastOperatingProfit / 12)} tone={k.lastOperatingProfit < 0 ? 'danger' : 'good'} sub={`月の売上 ${yen(k.lastRevenue / 12)}`} />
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
