import { useEffect, useMemo, useRef, useState } from 'react'
import type { Plan } from './model/types'
import { simulate } from './model/engine'
import { blankPlan, clonePlan, normalizePlan } from './model/defaults'
import { TEMPLATES } from './model/templates'
import { nextMonth } from './model/month'
import { load, save } from './model/storage'
import { readHashPlan, shareUrl } from './model/share'
import { toCsv, download } from './model/csv'
import { planToJson } from './model/ai'
import { yen } from './model/format'
import { goal } from './model/goal'
import { InputView } from './components/InputView'
import { ResultView } from './components/ResultView'
import { TableView } from './components/TableView'
import { CompareView, planColor } from './components/CompareView'
import { AiView } from './components/AiView'

type View = 'edit' | 'result'
type ResultTab = 'summary' | 'table' | 'compare' | 'ai'
const RESULT_TABS: { key: ResultTab; label: string }[] = [
  { key: 'summary', label: 'まとめ' },
  { key: 'table', label: '表' },
  { key: 'compare', label: 'くらべる' },
  { key: 'ai', label: 'AIに相談' },
]

interface State { plans: Plan[]; activeId: string }

/** 何も入っていない計画。最初はここから、わかるところだけ足していく */
function emptyPlan(): Plan {
  return blankPlan({ businessName: '', entity: 'sole', taxRate: 20, minTax: 0, initialCash: 0, revenues: [], costs: [] })
}

function initial(): { state: State; shared: boolean } {
  const saved = load()
  const fromHash = readHashPlan()
  if (fromHash) {
    history.replaceState(null, '', location.pathname + location.search)
    const p = { ...fromHash, name: `${fromHash.name}（共有）` }
    const plans = [...(saved?.plans ?? []), p]
    return { state: { plans, activeId: p.id }, shared: true }
  }
  if (saved && saved.plans.length) return { state: saved, shared: false }
  const p = emptyPlan()
  return { state: { plans: [p], activeId: p.id }, shared: false }
}

/** まだ金額が何も入っていないか */
function isEmpty(plan: Plan): boolean {
  return plan.initialCash === 0
    && plan.revenues.every((r) => (r.kind === 'fixed' ? r.amount === 0 : r.price === 0))
    && plan.staff.every((s) => s.monthlySalary === 0)
    && plan.costs.every((c) => (c.kind === 'ratio' ? true : c.amount === 0))
    && plan.investments.every((v) => v.amount === 0)
    && plan.loans.every((l) => l.amount === 0)
    && plan.injections.every((j) => j.amount === 0)
}

export default function App() {
  const init = useMemo(initial, [])
  const [state, setState] = useState<State>(init.state)
  const [shared, setShared] = useState(init.shared)
  const [view, setView] = useState<View>(init.shared ? 'result' : 'edit')
  const [rtab, setRtab] = useState<ResultTab>('summary')
  /** 消す前の状態（「元に戻す」用） */
  const [undo, setUndo] = useState<Plan | null>(null)
  const [examples, setExamples] = useState(false)

  useEffect(() => { save(state) }, [state])

  const top = () => window.scrollTo({ top: 0 })
  const plan = state.plans.find((p) => p.id === state.activeId) ?? state.plans[0]
  const res = useMemo(() => simulate(plan), [plan])
  const empty = isEmpty(plan)
  const setPlan = (f: (p: Plan) => Plan) =>
    setState((s) => ({ ...s, plans: s.plans.map((p) => (p.id === plan.id ? { ...f(p), updatedAt: Date.now() } : p)) }))
  const addPlan = (p: Plan) => setState((s) => ({ plans: [...s.plans, p], activeId: p.id }))
  const go = (v: View, t?: ResultTab) => { setView(v); if (t) setRtab(t); top() }
  const m12 = res.months[Math.min(11, res.months.length - 1)]
  const g = goal(plan, res)

  return (
    <Shell actions={<ShareMenu plan={plan} onImport={(p) => { addPlan(p); go('result', 'summary') }} />}>
      {shared && (
        <div className="gd-callout gd-callout--accent" style={{ marginBottom: 16 }}>
          <div className="gd-row gd-row--between">
            <span>共有されたプラン「{plan.name}」を開きました。この端末に保存されています。</span>
            <button type="button" className="gd-btn gd-btn--sm" onClick={() => setShared(false)}>閉じる</button>
          </div>
        </div>
      )}
      {state.plans.length > 1 && (
        <PlanBar plans={state.plans} active={plan} onSelect={(id) => setState({ ...state, activeId: id })}
          onRename={(name) => setPlan((p) => ({ ...p, name }))}
          onDelete={() => {
            const plans = state.plans.filter((p) => p.id !== plan.id)
            setState({ plans, activeId: plans[0].id })
          }} />
      )}
      <nav className="gd-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={view === 'edit'} className={`gd-tab${view === 'edit' ? ' is-on' : ''}`} onClick={() => go('edit')}>入力</button>
        <button type="button" role="tab" aria-selected={view === 'result'} className={`gd-tab${view === 'result' ? ' is-on' : ''}`} onClick={() => go('result')}>結果</button>
      </nav>

      {view === 'edit' ? (
        <div className="gd-reading">
          <div className="in-tools">
            <button type="button" className="gd-btn gd-btn--sm" aria-expanded={examples} onClick={() => setExamples(!examples)}>例を入れてみる</button>
            <button type="button" className="gd-btn gd-btn--sm" onClick={() => go('result', 'ai')}>AIと作る</button>
            {undo
              ? <span className="gd-row"><span className="gd-small gd-muted">クリアしました</span><button type="button" className="gd-btn gd-btn--sm" onClick={() => { const u = undo; setPlan(() => u); setUndo(null) }}>元に戻す</button></span>
              : !empty && <button type="button" className="gd-btn gd-btn--sm" onClick={() => { setUndo(plan); setPlan((p) => ({ ...emptyPlan(), id: p.id, name: p.name })) }}>入力をすべてクリア</button>}
          </div>
          {examples && (
            <div className="gd-item gd-enter" style={{ marginBottom: 24 }}>
              <p className="gd-small gd-muted" style={{ marginBottom: 12 }}>できあがった例を入れて、数字を書き換えられます。{!empty && 'いまの入力は例に置き換わります。'}</p>
              <div className="gd-pick">
                {TEMPLATES.map((t) => (
                  <button key={t.key} type="button" className="gd-pick__opt" onClick={() => { setUndo(null); setPlan((p) => ({ ...t.build(nextMonth()), id: p.id, name: p.name })); setExamples(false) }}>
                    <span className="gd-pick__title">{t.title}</span>
                    <span className="gd-pick__desc">{t.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <InputView plan={plan} res={res} set={(f) => { setUndo(null); setPlan(f) }} />
          <div className="in-foot">
            <p>入力はここまで。</p>
            <button type="button" className="gd-btn gd-btn--primary" onClick={() => go('result', 'summary')}>結果を見る</button>
          </div>
          {!empty && (
            <>
              <div className="gd-dock-space" />
              <div className="gd-dock" role="status">
                <div className="gd-dock__inner">
                  {g
                    ? <div className="gd-dock__stat"><span>目標まで</span><b className={g.gap > 0 ? 'gd-neg' : 'gd-pos'} data-gd-live>{g.gap > 0 ? `あと${yen(g.gap)}` : '達成'}</b></div>
                    : <div className="gd-dock__stat"><span>月の利益</span><b className={m12.operatingProfit < 0 ? 'gd-neg' : 'gd-pos'} data-gd-live>{yen(m12.operatingProfit)}</b></div>}
                  <div className="gd-dock__stat"><span>いちばん少ないお金</span><b className={res.kpis.minCash < 0 ? 'gd-neg' : undefined} data-gd-live>{yen(res.kpis.minCash)}</b></div>
                  <button type="button" className="gd-btn gd-btn--primary" onClick={() => go('result', 'summary')}>結果を見る</button>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="gd-seg gd-seg--block res-seg" role="tablist" aria-label="結果の見方">
            {RESULT_TABS.map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={rtab === t.key} className={`gd-seg__opt${rtab === t.key ? ' is-on' : ''}`} onClick={() => { setRtab(t.key); top() }}>{t.label}</button>
            ))}
          </div>
          {empty && rtab !== 'ai' ? (
            <div className="gd-empty">
              <p className="gd-empty__title">まだ金額が入っていません</p>
              <p>売上や毎月の支払いを入れると、ここに見通しが出ます。</p>
              <button type="button" className="gd-btn" onClick={() => go('edit')}>入力へ</button>
            </div>
          ) : rtab === 'summary' ? (
            <ResultView plan={plan} res={res} onApply={(p) => setPlan(() => p)} onSaveAs={(p, name) => addPlan(clonePlan(p, name))}>
              {g && (
                <div className={`gd-callout ${g.gap > 0 ? 'gd-callout--warn' : 'gd-callout--good'}`}>
                  目標は「毎月{yen(g.target)}を残す」。{g.month + 1}か月目の月の利益は{yen(g.profit)}で、{g.gap > 0 ? `あと${yen(g.gap)}足りません。` : '届いています。'}
                  {g.gap > 0 && g.needRevenue != null && `月の売上が${yen(g.needRevenue)}あれば届きます（いまの見込みは${yen(m12.revenue)}）。`}
                </div>
              )}
              {res.kpis.cappedMonth != null && (
                <div className="gd-callout gd-callout--warn">{res.kpis.cappedMonth + 1}か月目に、こなせる数の上限に達して売上が頭打ちになります。人や設備を増やすか、値段を見直すと、その先も伸ばせます。</div>
              )}
            </ResultView>
          ) : rtab === 'table' ? (
            <TableView plan={plan} res={res} />
          ) : rtab === 'compare' ? (
            <CompareView plans={state.plans} onDuplicate={() => addPlan(clonePlan(plan, nextName(state.plans, plan.name)))} />
          ) : (
            <AiView plan={plan} onImport={(p, mode) => { if (mode === 'new') addPlan(p); else setPlan(() => ({ ...p, id: plan.id, name: plan.name })); go('result', 'summary') }} />
          )}
          <button type="button" className="gd-btn gd-float" onClick={() => go('edit')}>入力に戻る</button>
        </>
      )}
    </Shell>
  )
}

function nextName(plans: Plan[], base: string): string {
  const root = base.replace(/（\d+）$/, '')
  for (let i = 2; ; i++) {
    const n = `${root}（${i}）`
    if (!plans.some((p) => p.name === n)) return n
  }
}

function Shell({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="gd-app">
      <header className="gd-topbar">
        <div className="gd-brand">
          <div className="gd-brand__mark" aria-hidden>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 18 L9 12 L13 15 L21 6" /></svg>
          </div>
          <div>
            <h1 className="gd-brand__name">事業計画シミュレーター</h1>
            <p className="gd-brand__sub">無料・登録不要。入力はこの端末の外に送られません。</p>
          </div>
        </div>
        {actions && <div className="gd-actions">{actions}</div>}
      </header>
      {children}
      <footer className="gd-footer">
        <p>シミュレーションは将来の予測ではなく、前提を置いたときの試算です。数字を動かして、判断の材料にしてください。</p>
        <p style={{ marginTop: 6 }}>税金は目安の税率で計算しています。実際の申告・融資の申請は、税理士・金融機関にご確認ください。</p>
      </footer>
    </div>
  )
}

function PlanBar({ plans, active, onSelect, onRename, onDelete }: {
  plans: Plan[]; active: Plan; onSelect: (id: string) => void; onRename: (n: string) => void; onDelete: () => void
}) {
  const [confirmDel, setConfirmDel] = useState(false)
  return (
    <div className="planbar">
      <div className="planbar__plans" role="radiogroup" aria-label="プラン">
        {plans.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={p.id === active.id} className={`gd-choice__opt${p.id === active.id ? ' is-on' : ''}`} onClick={() => onSelect(p.id)}>
            <span className="gd-legend__swatch" style={{ background: planColor(plans, p.id) }} />
            {p.name}
          </button>
        ))}
      </div>
      <div className="planbar__tools">
        <label className="planbar__name">
          <span className="gd-visually-hidden">プランの名前</span>
          <input className="gd-input gd-input--on-page" value={active.name} onChange={(e) => onRename(e.target.value)} aria-label="プランの名前" />
        </label>
        {plans.length > 1 && (confirmDel
          ? <span className="gd-row"><span className="gd-small">「{active.name}」を削除しますか</span><button type="button" className="gd-btn gd-btn--sm gd-btn--danger" onClick={() => { onDelete(); setConfirmDel(false) }}>削除する</button><button type="button" className="gd-btn gd-btn--sm" onClick={() => setConfirmDel(false)}>やめる</button></span>
          : <button type="button" className="gd-btn gd-btn--sm gd-btn--danger" onClick={() => setConfirmDel(true)}>このプランを削除</button>)}
      </div>
    </div>
  )
}

function ShareMenu({ plan, onImport }: { plan: Plan; onImport: (p: Plan) => void }) {
  const [open, setOpen] = useState(false)
  const [msg, setMsg] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('click', h)
    return () => document.removeEventListener('click', h)
  }, [open])
  const done = (m: string) => { setMsg(m); setOpen(false); setTimeout(() => setMsg(''), 2500) }
  const fname = (ext: string) => `${plan.businessName}_${plan.name}.${ext}`.replace(/[\\/:*?"<>|]/g, '_')
  return (
    <div className="gd-menu-wrap" ref={ref}>
      <button type="button" className="gd-btn gd-btn--primary" onClick={() => setOpen(!open)} aria-expanded={open}>{msg || '保存・共有'}</button>
      {open && (
        <div className="gd-menu">
          <button type="button" className="gd-menu__item" onClick={async () => {
            try { await navigator.clipboard.writeText(shareUrl(plan)); done('リンクをコピーしました') } catch { done('コピーできませんでした') }
          }}>
            <b>リンクをコピー</b><span>このプランを開けるURL。入力はURLの中だけに入り、サーバーには送られません。</span>
          </button>
          <button type="button" className="gd-menu__item" onClick={() => { download(fname('csv'), toCsv(plan, simulate(plan))); done('書き出しました') }}>
            <b>表を書き出す（年ごと・CSV）</b><span>Excel・スプレッドシートで開けます。</span>
          </button>
          <button type="button" className="gd-menu__item" onClick={() => { download(fname('csv'), toCsv(plan, simulate(plan), true)); done('書き出しました') }}>
            <b>表を書き出す（月ごと・CSV）</b><span>月次の損益と資金繰り。</span>
          </button>
          <button type="button" className="gd-menu__item" onClick={() => { download(fname('json'), planToJson(plan), 'application/json'); done('書き出しました') }}>
            <b>プランを書き出す（JSON）</b><span>バックアップや、AIに渡すときに。</span>
          </button>
          <button type="button" className="gd-menu__item" onClick={() => file.current?.click()}>
            <b>プランを読み込む（JSON）</b><span>書き出したファイルやAIが作ったファイルを、新しいプランとして開きます。</span>
          </button>
        </div>
      )}
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        try { onImport(normalizePlan(JSON.parse(await f.text()))); done('読み込みました') } catch { done('読み込めませんでした') }
      }} />
    </div>
  )
}
