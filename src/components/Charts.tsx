/**
 * グラフ。色は共通デザインシステムのトークン（var(--gd-c-*)）だけを使う。
 */
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, AreaChart } from 'recharts'
import type { SimResult } from '../model/engine'
import type { SensRow } from '../model/sensitivity'
import { yen, man } from '../model/format'
import { ymLabel } from '../model/month'

export const SERIES = ['var(--gd-c-1)', 'var(--gd-c-2)', 'var(--gd-c-3)', 'var(--gd-c-4)', 'var(--gd-c-5)', 'var(--gd-c-6)', 'var(--gd-c-7)', 'var(--gd-c-8)']

const axis = { stroke: 'var(--gd-line)', tick: { fill: 'var(--gd-ink-muted)', fontSize: 12 }, tickLine: false }
const tickMan = (v: number) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}億` : `${man(v)}万`)

/** 横軸の目盛り: 最初の月から12か月ごと（「2026年12月」の形で表示。狭い画面では重ならないよう間引く） */
const yearTicks = (yms: string[]) => yms.filter((ym, i) => ym && i % 12 === 0)

type TipRow = { name: string; value: number; color: string }
function Tip({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="chart-tip">
      <div className="chart-tip__title">{title}</div>
      {rows.map((r) => (
        <div key={r.name} className="chart-tip__row">
          <i style={{ background: r.color }} />
          <span>{r.name}</span>
          <b>{yen(r.value)}</b>
        </div>
      ))}
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string; line?: boolean }[] }) {
  return (
    <div className="gd-legend">
      {items.map((i) => (
        <span key={i.label} className="gd-legend__item">
          <span className="gd-legend__swatch" style={{ background: i.color, ...(i.line ? { height: 3, borderRadius: 2 } : {}) }} />
          {i.label}
        </span>
      ))}
    </div>
  )
}

/** 年ごとの売上と営業利益 */
export function RevenueProfitChart({ res }: { res: SimResult }) {
  const data = res.years.map((y) => ({ label: y.label, revenue: y.revenue, profit: y.operatingProfit }))
  return (
    <>
      <div className="gd-chart" style={{ height: 260 }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
            <CartesianGrid vertical={false} stroke="var(--gd-grid)" />
            <XAxis dataKey="label" {...axis} />
            <YAxis tickFormatter={tickMan} width={64} {...axis} axisLine={false} />
            <ReferenceLine y={0} stroke="var(--gd-ink-faint)" />
            <Tooltip cursor={{ fill: 'var(--gd-surface-2)' }} content={({ active, payload, label }) =>
              active && payload?.length ? <Tip title={String(label)} rows={[
                { name: '売上', value: Number(payload[0].payload.revenue), color: SERIES[1] },
                { name: '利益', value: Number(payload[0].payload.profit), color: Number(payload[0].payload.profit) < 0 ? 'var(--gd-c-neg)' : 'var(--gd-c-pos)' },
              ]} /> : null} />
            <Bar dataKey="revenue" name="売上" fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={36} />
            <Bar dataKey="profit" name="利益" radius={[4, 4, 0, 0]} maxBarSize={36}>
              {data.map((d) => <Cell key={d.label} fill={d.profit < 0 ? 'var(--gd-c-neg)' : 'var(--gd-c-pos)'} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend items={[{ label: '売上', color: SERIES[1] }, { label: '利益（黒字）', color: 'var(--gd-c-pos)' }, { label: '利益（赤字）', color: 'var(--gd-c-neg)' }]} />
    </>
  )
}

/** 月ごとの資金残高 */
export function CashChart({ res }: { res: SimResult }) {
  const data = res.months.map((m) => ({ ym: m.ym, cash: m.cash }))
  const min = Math.min(0, ...data.map((d) => d.cash))
  const max = Math.max(0, ...data.map((d) => d.cash))
  const zeroAt = max === min ? 0 : max / (max - min)
  return (
    <div className="gd-chart" style={{ height: 240 }}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="cashFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset={0} stopColor="var(--gd-c-1)" stopOpacity={0.22} />
              <stop offset={zeroAt} stopColor="var(--gd-c-1)" stopOpacity={0.06} />
              <stop offset={zeroAt} stopColor="var(--gd-c-neg)" stopOpacity={0.12} />
              <stop offset={1} stopColor="var(--gd-c-neg)" stopOpacity={0.3} />
            </linearGradient>
            <linearGradient id="cashStroke" x1="0" y1="0" x2="0" y2="1">
              <stop offset={zeroAt} stopColor="var(--gd-c-1)" />
              <stop offset={zeroAt} stopColor="var(--gd-c-neg)" />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--gd-grid)" />
          <XAxis dataKey="ym" {...axis} ticks={yearTicks(data.map((d) => d.ym))} interval="preserveStart" minTickGap={12} tickFormatter={ymLabel} />
          <YAxis tickFormatter={tickMan} width={64} {...axis} axisLine={false} />
          <ReferenceLine y={0} stroke="var(--gd-danger)" strokeDasharray="4 4" />
          <Tooltip content={({ active, payload }) => active && payload?.length ? <Tip title={ymLabel(String(payload[0].payload.ym))} rows={[{ name: '資金', value: Number(payload[0].payload.cash), color: Number(payload[0].payload.cash) < 0 ? 'var(--gd-c-neg)' : 'var(--gd-c-1)' }]} /> : null} />
          <Area type="monotone" dataKey="cash" stroke="url(#cashStroke)" strokeWidth={2} fill="url(#cashFill)" dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** 年ごとの費用の内訳（積み上げ） */
export function CostStackChart({ res }: { res: SimResult }) {
  const data = res.years.map((y) => ({ label: y.label, cogs: y.cogs, staff: y.staff, costs: y.costs, dep: y.depreciation + y.oneTimeExpense }))
  const parts = [
    { key: 'cogs', label: '仕入れ・材料', color: SERIES[0] },
    { key: 'staff', label: '人にかかるお金', color: SERIES[1] },
    { key: 'costs', label: '毎月の支払い', color: SERIES[2] },
    { key: 'dep', label: '設備・始めるときのお金', color: SERIES[3] },
  ].filter((p) => data.some((d) => d[p.key as keyof typeof d] as number > 0))
  return (
    <>
      <div className="gd-chart" style={{ height: 240 }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--gd-grid)" />
            <XAxis dataKey="label" {...axis} />
            <YAxis tickFormatter={tickMan} width={64} {...axis} axisLine={false} />
            <Tooltip cursor={{ fill: 'var(--gd-surface-2)' }} content={({ active, payload, label }) =>
              active && payload?.length ? <Tip title={String(label)} rows={[...parts].reverse().map((p) => ({ name: p.label, value: Number(payload[0].payload[p.key]), color: p.color }))} /> : null} />
            {parts.map((p, i) => (
              <Bar key={p.key} dataKey={p.key} stackId="a" fill={p.color} stroke="var(--gd-surface)" strokeWidth={1} maxBarSize={44} radius={i === parts.length - 1 ? [4, 4, 0, 0] : 0} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <Legend items={parts.map((p) => ({ label: p.label, color: p.color }))} />
    </>
  )
}

/** 利益の分解（最終年度）: 売上から何が引かれて利益が残るか */
export function ProfitBridge({ res }: { res: SimResult }) {
  const y = res.years[res.years.length - 1]
  const rows = [
    { label: '売上', value: y.revenue, kind: 'total' },
    { label: '仕入れ・材料', value: -y.cogs },
    { label: '人にかかるお金', value: -y.staff },
    { label: '毎月の支払い', value: -y.costs },
    { label: '設備・始めるときのお金', value: -(y.depreciation + y.oneTimeExpense) },
    { label: '利益', value: y.operatingProfit, kind: 'total' },
  ].filter((r) => r.kind || Math.abs(r.value) > 0)
  const scale = Math.max(1, y.revenue, Math.abs(y.operatingProfit))
  let run = y.revenue
  return (
    <div className="bridge">
      {rows.map((r) => {
        let left: number, width: number
        if (r.kind === 'total') {
          left = r.value >= 0 ? 0 : 0
          width = Math.abs(r.value)
        } else {
          const next = run + r.value
          left = Math.max(0, Math.min(run, next))
          width = Math.abs(r.value)
          run = next
        }
        const color = r.kind === 'total' ? (r.value < 0 ? 'var(--gd-c-neg)' : r.label === '売上' ? SERIES[1] : 'var(--gd-c-pos)') : 'var(--gd-surface-3)'
        return (
          <div key={r.label} className={`bridge__row${r.kind ? ' is-total' : ''}`}>
            <span className="bridge__label">{r.label}</span>
            <span className="bridge__track">
              <span className="bridge__bar" style={{ left: `${(left / scale) * 100}%`, width: `${Math.max(0.5, (width / scale) * 100)}%`, background: color, borderColor: r.kind ? 'transparent' : 'var(--gd-line-strong)' }} />
            </span>
            <span className={`bridge__value${r.value < 0 && r.kind ? ' gd-neg' : ''}`}>{r.kind ? yen(r.value) : `−${yen(-r.value)}`}</span>
            <span className="bridge__pct">{y.revenue > 0 ? `${Math.round((Math.abs(r.value) / y.revenue) * 100)}%` : ''}</span>
          </div>
        )
      })}
    </div>
  )
}

/** 感応度: 各変数を±10%動かしたときの、最終年度の営業利益の変化 */
export function SensitivityBars({ rows, metric }: { rows: SensRow[]; metric: 'profit' | 'cash' }) {
  const max = Math.max(1, ...rows.flatMap((r) => [Math.abs(r.up[metric]), Math.abs(r.down[metric])]))
  return (
    <div className="sens">
      <div className="sens__head"><span /><span>10%下げると</span><span>10%上げると</span></div>
      {rows.map((r) => {
        const cell = (v: number) => (
          <span className="sens__cell">
            <span className="sens__bar" style={{ width: `${(Math.abs(v) / max) * 100}%`, background: v < 0 ? 'var(--gd-c-neg)' : 'var(--gd-c-pos)', [v < 0 ? 'right' : 'left']: '50%' } as React.CSSProperties} />
            <span className={`sens__val ${v < 0 ? 'gd-neg' : v > 0 ? 'gd-pos' : 'gd-muted'}`}>{v === 0 ? '±0' : yen(v, { sign: true })}</span>
          </span>
        )
        return (
          <div key={r.key} className="sens__row">
            <span className="sens__label">{r.label}</span>
            {cell(r.down[metric])}
            {cell(r.up[metric])}
          </div>
        )
      })}
    </div>
  )
}

/** プラン比較: 資金残高の推移 */
export function CompareCashChart({ series }: { series: { name: string; color: string; res: SimResult }[] }) {
  const N = Math.max(...series.map((s) => s.res.months.length))
  const base = series.reduce((a, s) => (s.res.months.length === N ? s : a), series[0])
  const data = Array.from({ length: N }, (_, i) => {
    const row: Record<string, number | string> = { ym: base.res.months[i]?.ym ?? '' }
    series.forEach((s, si) => { if (s.res.months[i]) row[`s${si}`] = s.res.months[i].cash })
    return row
  })
  return (
    <div className="gd-chart" style={{ height: 260 }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--gd-grid)" />
          <XAxis dataKey="ym" {...axis} ticks={yearTicks(data.map((d) => String(d.ym)))} interval="preserveStart" minTickGap={12} tickFormatter={(v: string) => (v ? ymLabel(v) : '')} />
          <YAxis tickFormatter={tickMan} width={64} {...axis} axisLine={false} />
          <ReferenceLine y={0} stroke="var(--gd-danger)" strokeDasharray="4 4" />
          <Tooltip content={({ active, payload }) => active && payload?.length ? <Tip title={ymLabel(String(payload[0].payload.ym))} rows={series.map((s, si) => ({ name: s.name, value: Number(payload[0].payload[`s${si}`]), color: s.color })).filter((r) => Number.isFinite(r.value))} /> : null} />
          {series.map((s, si) => <Line key={si} dataKey={`s${si}`} stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: 'var(--gd-surface)', strokeWidth: 2 }} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}

/** プラン比較: 年ごとの値 */
export function CompareYearChart({ series, pick }: { series: { name: string; color: string; res: SimResult }[]; pick: (y: SimResult['years'][number]) => number }) {
  const N = Math.max(...series.map((s) => s.res.years.length))
  const data = Array.from({ length: N }, (_, i) => {
    const row: Record<string, number | string> = { label: `${i + 1}年目` }
    series.forEach((s, si) => { if (s.res.years[i]) row[`s${si}`] = pick(s.res.years[i]) })
    return row
  })
  return (
    <div className="gd-chart" style={{ height: 240 }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke="var(--gd-grid)" />
          <XAxis dataKey="label" {...axis} />
          <YAxis tickFormatter={tickMan} width={64} {...axis} axisLine={false} />
          <ReferenceLine y={0} stroke="var(--gd-ink-faint)" />
          <Tooltip cursor={{ fill: 'var(--gd-surface-2)' }} content={({ active, payload, label }) => active && payload?.length ? <Tip title={String(label)} rows={series.map((s, si) => ({ name: s.name, value: Number(payload[0].payload[`s${si}`]), color: s.color })).filter((r) => Number.isFinite(r.value))} /> : null} />
          {series.map((s, si) => <Bar key={si} dataKey={`s${si}`} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={28} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
