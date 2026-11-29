/**
 * 「質問で作る」。1画面に1つの質問。答えるたびに、言葉と数字で反応を返す。
 * わからないときは目安のまま先へ進める。いつやめても、そこまでの計画で結果が出る。
 */
import { useState } from 'react'
import type { Plan } from '../model/types'
import type { SimResult } from '../model/engine'
import { yen } from '../model/format'
import {
  bizOf, breakdown, canAsk, confirm, exampleOf, getField, pending, questions, questionText, reaction, setBreakdown, setFactor, setField, skip, skipLabel, snapshot,
  type FieldKey, type QKey,
} from '../model/wizard'
import { NumField } from './fields'

type SetPlan = (f: (p: Plan) => Plan) => void

/** その質問に答えるのに、埋まっている必要がある欄 */
function needs(plan: Plan, key: QKey): string[] {
  if (key === 'volume') { const fs = breakdown(plan); return fs ? fs.map((_, i) => `f${i}`) : ['volume'] }
  if (key === 'staff') return getField(plan, 'staffCount') > 0 ? ['staffCount', 'staffSalary'] : ['staffCount']
  if (key === 'cogs') return ['cogsYen']
  return [key]
}

export function Wizard({ plan, res, set, onDone }: { plan: Plan; res: SimResult; set: SetPlan; onDone: () => void }) {
  const qs = questions(plan).filter((k) => canAsk(plan, k))
  // 続きから: まだ仮のままの最初の質問
  const [step, setStep] = useState(() => {
    const first = pending(plan)[0]
    return first ? Math.max(0, qs.indexOf(first)) : 0
  })
  /** この質問で、自分で数字を入れた欄 */
  const [touched, setTouched] = useState<Record<string, true>>({})
  const key = qs[Math.min(step, qs.length - 1)]
  const q = questionText(plan, key)
  const b = bizOf(plan)
  const tent = new Set(plan.tentative ?? [])
  const answered = !tent.has(key)
  /** いまの質問に、自分の数字が入ったか */
  const ready = answered || needs(plan, key).every((f) => touched[f])
  /** その質問の数字を使ってよいか（答えた・「わからない」で目安を選んだ・いま入れた） */
  const have = (k: QKey) => (k === key ? ready : !tent.has(k) || qs.indexOf(k) < step)
  const haveAll = (ks: QKey[]) => ks.every((k) => !qs.includes(k) || have(k))
  const r = ready ? reaction(plan, res, key, have) : null
  const s = snapshot(plan, res)
  const last = step >= qs.length - 1
  const blank = (f: string) => !answered && !touched[f]
  const touch = (f: string) => setTouched((t) => (t[f] ? t : { ...t, [f]: true }))

  const move = (to: number) => { setStep(to); setTouched({}); window.scrollTo({ top: 0 }) }
  const go = (p: (x: Plan) => Plan) => {
    set(p)
    if (last) onDone()
    else move(step + 1)
  }
  const field = (f: FieldKey, label: string, unit: string, decimals = 0) => (
    <NumField label={label} unit={unit} decimals={decimals} value={getField(plan, f)} blank={blank(f)}
      placeholder={`例: ${exampleOf(plan, f).toLocaleString('ja-JP')}`}
      onChange={(x) => { touch(f); set((p) => setField(p, f, x)) }} />
  )

  const REV: QKey[] = ['price', 'volume', 'churn']
  const PROFIT: QKey[] = [...REV, 'cogs', 'fixed', 'staff']
  const CASH: QKey[] = [...PROFIT, 'startup', 'cash']
  /** ここまでの答えでわかったこと（答えた分だけ増える） */
  const known = [
    haveAll(['fixed', 'staff']) && { label: '毎月出ていくお金', value: yen(s.fixed) },
    haveAll(REV) && { label: '1年後の月の売上', value: yen(s.revenue) },
    haveAll(PROFIT) && { label: '月の利益', value: yen(s.profit) },
    haveAll(CASH) && { label: 'いちばん少ないお金', value: yen(res.kpis.minCash) },
  ].filter((x): x is { label: string; value: string } => !!x)

  return (
    <div className="gd-reading wizard">
      <div className="wizard__top">
        <span className="gd-small gd-muted">質問 {step + 1} / {qs.length}</span>
        <button type="button" className="gd-btn gd-btn--sm" onClick={onDone}>ここまでで計画を見る</button>
      </div>
      <div className="gd-bar" role="progressbar" aria-valuemin={0} aria-valuemax={qs.length} aria-valuenow={step + 1}>
        <div className="gd-bar__fill" style={{ width: `${((step + 1) / qs.length) * 100}%` }} />
      </div>

      {known.length > 0 && (
        <p className="wizard__known gd-small" aria-live="polite">
          {known.map((k) => <span key={k.label}>{k.label} <b data-gd-live>{k.value}</b></span>)}
        </p>
      )}

      <div key={key} className="gd-enter wizard__q">
        <h2 className="wizard__title">{q.title}</h2>
        <p className="gd-muted wizard__hint">{q.hint}</p>

        <div className="wizard__fields">
          {key === 'price' && field('price', '金額', '円')}
          {key === 'volume' && <Volume plan={plan} set={set} unit={b.unit} blank={blank} touch={touch} ready={ready} reset={() => setTouched({})} />}
          {key === 'churn' && field('churn', 'やめる割合', '%/月', 1)}
          {key === 'cogs' && field('cogsYen', '金額', '円')}
          {key === 'fixed' && field('fixed', '毎月の金額', '円')}
          {key === 'staff' && (
            <div className="gd-grid">
              {field('staffCount', '雇う人数（雇わないなら0）', '人', 1)}
              {!blank('staffCount') && getField(plan, 'staffCount') > 0 && field('staffSalary', '1人あたりの月給', '円')}
            </div>
          )}
          {key === 'startup' && field('startup', '金額', '円')}
          {key === 'cash' && field('cash', '金額', '円')}
        </div>

        {r && (
          <div className={`gd-callout${r.tone === 'good' ? ' gd-callout--good' : r.tone === 'warn' ? ' gd-callout--warn' : ' gd-callout--accent'} wizard__react`} aria-live="polite">
            <span data-gd-live>{r.text}</span>
          </div>
        )}

        <div className="wizard__nav">
          <button type="button" className="gd-btn gd-btn--primary" disabled={!ready} onClick={() => go((p) => confirm(p, key))}>{last ? 'できあがり。計画を見る' : '次へ'}</button>
          <button type="button" className="gd-btn" onClick={() => go((p) => skip(p, key))}>わからない（目安の{skipLabel(plan, key)}で進む）</button>
          {step > 0 && <button type="button" className="gd-btn gd-btn--link" onClick={() => { if (ready) set((p) => confirm(p, key)); move(step - 1) }}>前の質問に戻る</button>}
        </div>
      </div>

    </div>
  )
}

/** 売れる数。わからないときは、その事業に合った掛け算に分けて聞く */
function Volume({ plan, set, unit, blank, touch, ready, reset }: { plan: Plan; set: SetPlan; unit: string; blank: (f: string) => boolean; touch: (f: string) => void; ready: boolean; reset: () => void }) {
  const fs = breakdown(plan)
  const vol = getField(plan, 'volume')
  if (!fs) {
    return (
      <>
        <NumField label="1か月の数" unit={`${unit}/月`} decimals={1} value={vol} blank={blank('volume')} placeholder={`例: ${exampleOf(plan, 'volume').toLocaleString('ja-JP')}`}
          onChange={(x) => { touch('volume'); set((p) => setField(p, 'volume', x)) }} />
        <button type="button" className="gd-btn gd-btn--sm wizard__split" onClick={() => { reset(); set((p) => setBreakdown(p, true)) }}>見当がつかないので、細かく分けて考える</button>
      </>
    )
  }
  return (
    <>
      <div className="gd-grid">
        {fs.map((f, i) => (
          <NumField key={f.id} label={`${i > 0 ? (f.op === 'div' ? '÷ ' : '× ') : ''}${f.name}`} unit={f.unit} decimals={1} value={f.value} blank={blank(`f${i}`)} placeholder={`例: ${f.value.toLocaleString('ja-JP')}`}
            onChange={(x) => { touch(`f${i}`); set((p) => setFactor(p, i, x)) }} />
        ))}
      </div>
      {ready && <p className="wizard__eq">＝ 1か月に <b data-gd-live>{(vol < 10 ? Math.round(vol * 10) / 10 : Math.round(vol)).toLocaleString('ja-JP')}{unit}</b></p>}
      <button type="button" className="gd-btn gd-btn--sm wizard__split" onClick={() => { reset(); set((p) => setBreakdown(p, false)) }}>1つの数字で入れる</button>
    </>
  )
}

export type { QKey }
