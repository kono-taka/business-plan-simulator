import { useMemo, useState, type ReactNode } from 'react'
import type { Plan } from '../model/types'
import { simulate, type SimResult } from '../model/engine'
import { ADJUST_LABELS, applyAdjust, isAdjusted, NO_ADJUST, type Adjust } from '../model/adjust'
import { sensitivity } from '../model/sensitivity'
import { yen, pct } from '../model/format'
import { Card, Choice, Collapse, Help } from './fields'
import { Verdict } from './Summary'
import { CashChart, CostStackChart, ProfitBridge, RevenueProfitChart, SensitivityBars } from './Charts'

/** 「計画」の画面。上から 結論 → 数字を直す（children）→ もしも → 推移 → 内訳 の順に、1カラムで並べる */
export function ResultView({ plan, res, onApply, onSaveAs, children }: { plan: Plan; res: SimResult; onApply: (p: Plan) => void; onSaveAs: (p: Plan, name: string) => void; children?: ReactNode }) {
  const [adj, setAdj] = useState<Adjust>(NO_ADJUST)
  const adjusted = isAdjusted(adj)
  const shownPlan = useMemo(() => applyAdjust(plan, adj), [plan, adj])
  const shown = useMemo(() => (adjusted ? simulate(shownPlan) : res), [adjusted, shownPlan, res])
  const sens = useMemo(() => sensitivity(shownPlan), [shownPlan])
  const [metric, setMetric] = useState<'profit' | 'cash'>('profit')
  const k = shown.kpis
  const Y = plan.years
  const last = shown.years[shown.years.length - 1]
  // 効く数字: 利益が増える向きに1割動かしたときの、月あたりの増え方
  const levers = sens
    .map((r) => (r.up.profit >= r.down.profit ? { label: r.label, dir: '上げる', gain: r.up.profit / 12 } : { label: r.label, dir: '下げる', gain: r.down.profit / 12 }))
    .filter((l) => l.gain >= 1000)
    .slice(0, 3)

  return (
    <div className="gd-stack gd-stack--lg">
      <Verdict plan={shownPlan} res={shown} />

      {children}

      {levers.length > 0 && (
        <Card title="結果を大きく動かす数字" desc={`それぞれを1割だけ動かしたとき、${Y}年目の月の利益がどれだけ増えるか。`}>
          <dl className="gd-kv">
            {levers.map((l) => (
              <div key={l.label}><dt>{l.label}を1割{l.dir}</dt><dd className="gd-pos">{yen(l.gain, { sign: true })}</dd></div>
            ))}
          </dl>
          <Collapse title="すべての数字を見る">
            <div style={{ marginBottom: 14 }}>
              <Choice value={metric} onChange={setMetric} options={[{ value: 'profit', label: `${Y}年目の利益（年）` }, { value: 'cash', label: 'いちばん少ないお金' }]} />
            </div>
            <SensitivityBars rows={sens} metric={metric} />
          </Collapse>
        </Card>
      )}

      <Card title="もしも" desc="まとめて動かして試せます。入力した数字は変わりません。">
        <div className="whatif">
          {ADJUST_LABELS.filter((a) => (a.key !== 'churn' || plan.revenues.some((r) => r.kind === 'subscription')) && (a.key !== 'invest' || plan.investments.length)).map((a) => (
            <label key={a.key} className="whatif__row">
              <span className="whatif__label">{a.label}<Help>{a.help}</Help></span>
              <input type="range" className="gd-range" min={a.min} max={a.max} step={a.step} value={adj[a.key]} onChange={(e) => setAdj({ ...adj, [a.key]: Number(e.target.value) })} />
              <span className={`whatif__val${adj[a.key] ? ' is-on' : ''}`}>{adj[a.key] > 0 && a.unit === '%' ? '+' : ''}{adj[a.key]}{a.unit}</span>
            </label>
          ))}
        </div>
        {adjusted && (
          <div className="gd-callout gd-callout--accent" style={{ marginTop: 14 }}>
            <div className="gd-row gd-row--between">
              <span>
                {Y}年目の月の利益 <b>{yen(res.kpis.lastOperatingProfit / 12)} → {yen(k.lastOperatingProfit / 12)}</b>、いちばん少ないお金 <b>{yen(res.kpis.minCash)} → {yen(k.minCash)}</b>
              </span>
              <span className="gd-row">
                <button type="button" className="gd-btn gd-btn--sm" onClick={() => setAdj(NO_ADJUST)}>元に戻す</button>
                <button type="button" className="gd-btn gd-btn--sm" onClick={() => { onSaveAs(shownPlan, adjName(adj)); setAdj(NO_ADJUST) }}>別のプランとして保存</button>
                <button type="button" className="gd-btn gd-btn--sm gd-btn--primary" onClick={() => { onApply(shownPlan); setAdj(NO_ADJUST) }}>このプランに反映</button>
              </span>
            </div>
          </div>
        )}
      </Card>

      <Card title="手元のお金" desc="月末に残るお金。0を下回る月は、支払いができません。">
        <CashChart res={shown} />
      </Card>

      <Card title="売上と利益" desc="年ごと。">
        <RevenueProfitChart res={shown} />
      </Card>

      <Collapse title="くわしく見る">
        <div className="gd-stack gd-stack--lg">
          <Card title={`${Y}年目の利益の中身`} desc="売上から何がどれだけ引かれて、利益が残るか。右の%は売上に対する割合。">
            <ProfitBridge res={shown} />
          </Card>

          <Card title={<>赤字にならない売上<Help>損益分岐点。利益がちょうど0になる売上のこと。</Help></>} desc={`${Y}年目のお金のかかり方から計算。`}>
            <div className="gd-stats">
              <div className="gd-stat gd-stat--accent"><span className="gd-stat__label">赤字にならない売上（月）</span><span className="gd-stat__value">{k.breakEvenRevenue == null ? '—' : yen(k.breakEvenRevenue / 12)}</span><span className="gd-stat__sub">年 {k.breakEvenRevenue == null ? '—' : yen(k.breakEvenRevenue)}</span></div>
              <div className="gd-stat"><span className="gd-stat__label">{Y}年目の売上（月）</span><span className="gd-stat__value">{yen(last.revenue / 12)}</span><span className="gd-stat__sub">{beNote(last.revenue, k.breakEvenRevenue)}</span></div>
              <div className="gd-stat"><span className="gd-stat__label">売れた分だけかかる割合</span><span className="gd-stat__value">{pct(k.variableRatio, 0)}</span><span className="gd-stat__sub">仕入れ＋売上に比例する支払い</span></div>
              <div className="gd-stat"><span className="gd-stat__label">売れなくてもかかるお金（月）</span><span className="gd-stat__value">{yen(last.fixedCosts / 12)}</span><span className="gd-stat__sub">人＋毎月の支払い＋設備の月割り</span></div>
            </div>
            <p className="gd-muted gd-small" style={{ marginTop: 12 }}>
              売上が100円増えると、{Math.round((1 - k.variableRatio) * 100)}円が手元に残ります。{yen(last.fixedCosts / 12)} ÷ {pct(1 - k.variableRatio, 0)} で、赤字にならない売上が出ます。
            </p>
          </Card>

          <Card title="かかるお金の内訳" desc="年ごと。">
            <CostStackChart res={shown} />
          </Card>
        </div>
      </Collapse>
    </div>
  )
}

function adjName(a: Adjust): string {
  const parts = ADJUST_LABELS.filter((l) => a[l.key]).map((l) => `${l.label}${a[l.key] > 0 && l.unit === '%' ? '+' : ''}${a[l.key]}${l.unit}`)
  return parts.slice(0, 2).join('・') + (parts.length > 2 ? 'ほか' : '')
}

/** 売上と損益分岐点の関係をことばで（例「分岐点の約2倍」「あと300万円」） */
function beNote(revenue: number, be: number | null): string {
  if (!be) return ''
  if (revenue < be) return `あと${yen(be - revenue)}`
  const x = revenue / be
  if (x < 1.05) return 'ほぼちょうど'
  return `その約${x.toLocaleString('ja-JP', { maximumFractionDigits: 1 })}倍`
}
