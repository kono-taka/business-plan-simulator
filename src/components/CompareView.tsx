import { useMemo, useState } from 'react'
import type { Plan } from '../model/types'
import { simulate } from '../model/engine'
import { yen } from '../model/format'
import { Card } from './fields'
import { CompareCashChart, CompareYearChart, Legend, SERIES } from './Charts'
import { monthName } from './Summary'

/** 色はプランの並び順で固定（選び方で色が変わらないように） */
export const planColor = (plans: Plan[], id: string) => SERIES[plans.findIndex((p) => p.id === id) % SERIES.length]

export function CompareView({ plans, onDuplicate }: { plans: Plan[]; onDuplicate: () => void }) {
  const [off, setOff] = useState<Set<string>>(new Set())
  const series = useMemo(
    () => plans.filter((p) => !off.has(p.id)).slice(0, 6).map((p) => ({ name: p.name, color: planColor(plans, p.id), res: simulate(p), plan: p })),
    [plans, off],
  )

  if (plans.length < 2) {
    return (
      <Card title="プランをくらべる">
        <p>くらべるには、プランが2つ以上必要です。今のプランを複製して、価格や人数などを変えたシナリオを作りましょう。</p>
        <button type="button" className="gd-btn gd-btn--primary" style={{ marginTop: 14 }} onClick={onDuplicate}>今のプランを複製する</button>
        <p className="gd-muted gd-small" style={{ marginTop: 12 }}>「結果」の「もしも」で前提を動かして、「別のプランとして保存」しても作れます。</p>
      </Card>
    )
  }

  const rows: [string, (s: (typeof series)[number]) => string][] = [
    ['黒字になる月', (s) => (s.res.kpis.profitMonth == null ? 'なし' : monthName(s.res, s.res.kpis.profitMonth))],
    ['いちばん少ない資金', (s) => yen(s.res.kpis.minCash)],
    ['資金が足りなくなる月', (s) => (s.res.kpis.shortMonth == null ? 'なし' : monthName(s.res, s.res.kpis.shortMonth))],
    ['最終年度の売上', (s) => yen(s.res.kpis.lastRevenue)],
    ['最終年度の営業利益', (s) => yen(s.res.kpis.lastOperatingProfit)],
    ['期間の当期利益の合計', (s) => yen(s.res.kpis.totalNetProfit)],
    ['最後の資金', (s) => yen(s.res.kpis.endCash)],
  ]

  return (
    <div className="gd-stack gd-stack--lg">
      <Card title="くらべるプラン" desc="6つまで重ねられます。">
        <div className="gd-row">
          {plans.map((p) => (
            <label key={p.id} className="gd-toggle compare-pick">
              <input type="checkbox" checked={!off.has(p.id)} onChange={() => { const n = new Set(off); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); setOff(n) }} />
              <span className="gd-legend__swatch" style={{ background: planColor(plans, p.id) }} />
              {p.name}
            </label>
          ))}
        </div>
      </Card>
      {series.length > 0 && (
        <>
          <Card title="結果の比較">
            <div className="gd-table-wrap">
              <table className="gd-table">
                <thead><tr><th></th>{series.map((s) => <th key={s.plan.id}><span className="th-plan"><span className="gd-legend__swatch" style={{ background: s.color }} />{s.name}</span></th>)}</tr></thead>
                <tbody>{rows.map(([l, f]) => <tr key={l}><td>{l}</td>{series.map((s) => <td key={s.plan.id}>{f(s)}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </Card>
          <Card title="資金の推移">
            <CompareCashChart series={series} />
            <Legend items={series.map((s) => ({ label: s.name, color: s.color, line: true }))} />
          </Card>
          <Card title="売上">
            <CompareYearChart series={series} pick={(y) => y.revenue} />
            <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />
          </Card>
          <Card title="営業利益">
            <CompareYearChart series={series} pick={(y) => y.operatingProfit} />
            <Legend items={series.map((s) => ({ label: s.name, color: s.color }))} />
          </Card>
        </>
      )}
    </div>
  )
}
