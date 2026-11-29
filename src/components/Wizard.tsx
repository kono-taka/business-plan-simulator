/**
 * 「質問で作る」。1画面に1つの質問。答えるたびに、言葉と数字で反応を返す。
 * わからないときは目安のまま先へ進める。いつやめても、そこまでの計画で結果が出る。
 */
import { useState } from 'react'
import type { Plan } from '../model/types'
import type { SimResult } from '../model/engine'
import { yen } from '../model/format'
import {
  bizOf, breakdown, canAsk, confirm, getField, pending, questions, questionText, reaction, setBreakdown, setFactor, setField, skip, snapshot,
  type FieldKey, type QKey,
} from '../model/wizard'
import { NumField } from './fields'
import { CashChart } from './Charts'
import { verdict } from './Summary'

type SetPlan = (f: (p: Plan) => Plan) => void

export function Wizard({ plan, res, set, onDone }: { plan: Plan; res: SimResult; set: SetPlan; onDone: () => void }) {
  const qs = questions(plan).filter((k) => canAsk(plan, k))
  // 続きから: まだ仮のままの最初の質問
  const [step, setStep] = useState(() => {
    const first = pending(plan)[0]
    return first ? Math.max(0, qs.indexOf(first)) : 0
  })
  const key = qs[Math.min(step, qs.length - 1)]
  const q = questionText(plan, key)
  const b = bizOf(plan)
  const r = reaction(plan, res, key)
  const s = snapshot(plan, res)
  const v = verdict(plan, res)
  const left = pending(plan).filter((k) => k !== key).length
  const last = step >= qs.length - 1

  const go = (p: (x: Plan) => Plan) => {
    set(p)
    if (last) onDone()
    else { setStep(step + 1); window.scrollTo({ top: 0 }) }
  }
  const field = (f: FieldKey, label: string, unit: string, decimals = 0) => (
    <NumField label={label} unit={unit} decimals={decimals} value={getField(plan, f)} onChange={(x) => set((p) => setField(p, f, x))} />
  )

  return (
    <div className="gd-reading wizard">
      <div className="wizard__top">
        <span className="gd-small gd-muted">質問 {step + 1} / {qs.length}</span>
        <button type="button" className="gd-btn gd-btn--sm" onClick={onDone}>ここまでで計画を見る</button>
      </div>
      <div className="gd-bar" role="progressbar" aria-valuemin={0} aria-valuemax={qs.length} aria-valuenow={step + 1}>
        <div className="gd-bar__fill" style={{ width: `${((step + 1) / qs.length) * 100}%` }} />
      </div>

      <div key={key} className="gd-enter wizard__q">
        <h2 className="wizard__title">{q.title}</h2>
        <p className="gd-muted wizard__hint">{q.hint}</p>

        <div className="wizard__fields">
          {key === 'price' && field('price', '金額', '円')}
          {key === 'volume' && <Volume plan={plan} set={set} unit={b.unit} />}
          {key === 'churn' && field('churn', 'やめる割合', '%/月', 1)}
          {key === 'cogs' && field('cogsYen', '金額', '円')}
          {key === 'fixed' && field('fixed', '毎月の金額', '円')}
          {key === 'staff' && (
            <div className="gd-grid">
              {field('staffCount', '雇う人数', '人', 1)}
              {getField(plan, 'staffCount') > 0 && field('staffSalary', '1人あたりの月給', '円')}
            </div>
          )}
          {key === 'startup' && field('startup', '金額', '円')}
          {key === 'cash' && field('cash', '金額', '円')}
          {(plan.tentative ?? []).includes(key) && <p className="gd-small gd-muted">目安の数字を入れてあります。自分の数字に書き換えてください。</p>}
        </div>

        <div className={`gd-callout${r.tone === 'good' ? ' gd-callout--good' : r.tone === 'warn' ? ' gd-callout--warn' : ' gd-callout--accent'} wizard__react`} aria-live="polite">
          <span data-gd-live>{r.text}</span>
        </div>

        <div className="wizard__nav">
          <button type="button" className="gd-btn gd-btn--primary" onClick={() => go((p) => confirm(p, key))}>{last ? 'できあがり。計画を見る' : '次へ'}</button>
          <button type="button" className="gd-btn" onClick={() => go((p) => skip(p, key))}>わからない（目安のまま進む）</button>
          {step > 0 && <button type="button" className="gd-btn gd-btn--link" onClick={() => { setStep(step - 1); window.scrollTo({ top: 0 }) }}>前の質問に戻る</button>}
        </div>
      </div>

      <section className="gd-card wizard__now">
        <div className="gd-card__head">
          <div>
            <h2 className="gd-card__title">いまの見通し</h2>
            <p className="gd-card__desc">答えるたびに変わります。{left > 0 ? `まだ答えていない${left}問は、目安の数字で計算しています。` : 'すべて自分の数字で計算しています。'}</p>
          </div>
        </div>
        <div className="gd-card__body">
          <div className="gd-stats">
            <div className="gd-stat"><span className="gd-stat__label">月の売上（1年後）</span><span className="gd-stat__value" data-gd-live>{yen(s.revenue)}</span></div>
            <div className={`gd-stat${s.profit < 0 ? ' gd-stat--danger' : ' gd-stat--good'}`}><span className="gd-stat__label">月の利益（1年後）</span><span className="gd-stat__value" data-gd-live>{yen(s.profit)}</span><span className="gd-stat__sub">売上から、仕入れ・人件費・経費を引いた残り</span></div>
            <div className={`gd-stat${res.kpis.minCash < 0 ? ' gd-stat--danger' : ''}`}><span className="gd-stat__label">いちばん少ないお金</span><span className="gd-stat__value" data-gd-live>{yen(res.kpis.minCash)}</span><span className="gd-stat__sub">{res.kpis.minCashMonth + 1}か月目</span></div>
          </div>
          <p className="wizard__verdict" data-gd-live>{v.title}</p>
          <CashChart res={res} />
        </div>
      </section>
    </div>
  )
}

/** 売れる数。わからないときは、その事業に合った掛け算に分けて聞く */
function Volume({ plan, set, unit }: { plan: Plan; set: SetPlan; unit: string }) {
  const fs = breakdown(plan)
  const vol = getField(plan, 'volume')
  if (!fs) {
    return (
      <>
        <NumField label="1か月の数" unit={`${unit}/月`} decimals={1} value={vol} onChange={(x) => set((p) => setField(p, 'volume', x))} />
        <button type="button" className="gd-btn gd-btn--sm wizard__split" onClick={() => set((p) => setBreakdown(p, true))}>見当がつかないので、細かく分けて考える</button>
      </>
    )
  }
  return (
    <>
      <div className="gd-grid">
        {fs.map((f, i) => (
          <NumField key={f.id} label={`${i > 0 ? (f.op === 'div' ? '÷ ' : '× ') : ''}${f.name}`} unit={f.unit} decimals={1} value={f.value} onChange={(x) => set((p) => setFactor(p, i, x))} />
        ))}
      </div>
      <p className="wizard__eq">＝ 1か月に <b data-gd-live>{(vol < 10 ? Math.round(vol * 10) / 10 : Math.round(vol)).toLocaleString('ja-JP')}{unit}</b></p>
      <button type="button" className="gd-btn gd-btn--sm wizard__split" onClick={() => set((p) => setBreakdown(p, false))}>1つの数字で入れる</button>
    </>
  )
}

export type { QKey }
