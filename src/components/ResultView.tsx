import { useMemo, useState, type ReactNode } from 'react'
import type { Plan } from '../model/types'
import { simulate, type SimResult } from '../model/engine'
import { ADJUST_LABELS, applyAdjust, isAdjusted, NO_ADJUST, type Adjust } from '../model/adjust'
import { sensitivity } from '../model/sensitivity'
import { yen, pct } from '../model/format'
import { Card, Choice, Help } from './fields'
import { Verdict, monthName } from './Summary'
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
  const last = shown.years[shown.years.length - 1]
  const top = sens[0]

  return (
    <div className="gd-stack gd-stack--lg">
      <nav className="gd-toc" data-gd-toc aria-label="このページの中">
        <div className="gd-toc__list">
          <a className="gd-toc__link" href="#sec-top">結論</a>
          <a className="gd-toc__link" href="#sec-edit">数字を直す</a>
          <a className="gd-toc__link" href="#sec-whatif">もしも</a>
          <a className="gd-toc__link" href="#sec-trend">推移</a>
          <a className="gd-toc__link" href="#sec-sens">効く数字</a>
          <a className="gd-toc__link" href="#sec-detail">内訳</a>
        </div>
        <div className="gd-toc__progress"></div>
      </nav>
      <div id="sec-top" className="sec-anchor"><Verdict plan={shownPlan} res={shown} /></div>

      {children}

      <Card id="sec-whatif" title="もしも" desc="前提をまとめて動かして、結果がどう変わるかを試せます。入力した数字はそのままです。">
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
                {plan.years}年目の営業利益 <b>{yen(res.kpis.lastOperatingProfit)} → {yen(k.lastOperatingProfit)}</b>、いちばん少ない資金 <b>{yen(res.kpis.minCash)} → {yen(k.minCash)}</b>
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

      <Card id="sec-trend" title="売上と利益の推移" desc="年ごとの売上と営業利益。">
        <RevenueProfitChart res={shown} />
      </Card>

      <Card title="資金の推移" desc={`月末の手元資金。0を下回る月があると、そのままでは支払いができません。${k.minCash >= 0 ? `いちばん少ないのは${monthName(shown, k.minCashMonth)}の${yen(k.minCash)}です。` : ''}`}>
        <CashChart res={shown} />
      </Card>

      <Card id="sec-sens" title="どの数字が効くか" desc="それぞれの前提だけを10%動かしたときの変化。上にあるほど、結果を大きく左右します。">
        <div style={{ marginBottom: 14 }}>
          <Choice value={metric} onChange={setMetric} options={[{ value: 'profit', label: `${plan.years}年目の営業利益` }, { value: 'cash', label: 'いちばん少ない資金' }]} />
        </div>
        <SensitivityBars rows={sens} metric={metric} />
        {top && (
          <p className="gd-muted gd-small" style={{ marginTop: 12 }}>
            いちばん効くのは「{top.label}」。ここの見込みが外れると、結果が大きく変わります。根拠をいちばん丁寧に確かめたい数字です。
          </p>
        )}
      </Card>

      <Card id="sec-detail" title={`${plan.years}年目の利益の分解`} desc="売上から、何がどれだけ引かれて利益が残るか。右の%は売上に対する割合。">
        <ProfitBridge res={shown} />
      </Card>

      <Card title="損益分岐点" desc={`${plan.years}年目の費用の構造から計算した、利益がちょうど0になる売上。`}>
        <div className="gd-stats">
          <div className="gd-stat gd-stat--accent"><span className="gd-stat__label">損益分岐点の売上（年）</span><span className="gd-stat__value">{k.breakEvenRevenue == null ? '—' : yen(k.breakEvenRevenue)}</span><span className="gd-stat__sub">月あたり {k.breakEvenRevenue == null ? '—' : yen(k.breakEvenRevenue / 12)}</span></div>
          <div className="gd-stat"><span className="gd-stat__label">{plan.years}年目の売上</span><span className="gd-stat__value">{yen(last.revenue)}</span><span className="gd-stat__sub">{beNote(last.revenue, k.breakEvenRevenue)}</span></div>
          <div className="gd-stat"><span className="gd-stat__label">変動費率</span><span className="gd-stat__value">{pct(k.variableRatio, 0)}</span><span className="gd-stat__sub">原価＋売上に比例する経費</span></div>
          <div className="gd-stat"><span className="gd-stat__label">固定費（年）</span><span className="gd-stat__value">{yen(last.fixedCosts)}</span><span className="gd-stat__sub">人件費＋固定の経費＋償却</span></div>
        </div>
        <p className="gd-muted gd-small" style={{ marginTop: 12 }}>
          損益分岐点 = 固定費 ÷ (1 − 変動費率) = {yen(last.fixedCosts)} ÷ {pct(1 - k.variableRatio, 0)}。売上が1円増えると、{pct(1 - k.variableRatio, 0)}が利益に残ります。
        </p>
      </Card>

      <Card title="費用の内訳" desc="年ごとの費用の積み上げ。">
        <CostStackChart res={shown} />
      </Card>
    </div>
  )
}

function adjName(a: Adjust): string {
  const parts = ADJUST_LABELS.filter((l) => a[l.key]).map((l) => `${l.label}${a[l.key] > 0 && l.unit === '%' ? '+' : ''}${a[l.key]}${l.unit}`)
  return parts.slice(0, 2).join('・') + (parts.length > 2 ? 'ほか' : '')
}

/** 売上と損益分岐点の関係をことばで（例「分岐点の約2倍」「分岐点まであと300万円」） */
function beNote(revenue: number, be: number | null): string {
  if (!be) return ''
  if (revenue < be) return `分岐点まであと${yen(be - revenue)}`
  const x = revenue / be
  if (x < 1.05) return 'ほぼ分岐点ちょうど'
  return `分岐点の約${x.toLocaleString('ja-JP', { maximumFractionDigits: 1 })}倍`
}
