import { useEffect, useMemo, useRef, useState } from 'react'
import type { Plan } from './model/types'
import { simulate } from './model/engine'
import { clonePlan, normalizePlan } from './model/defaults'
import { TEMPLATES } from './model/templates'
import { nextMonth } from './model/month'
import { load, save } from './model/storage'
import { readHashPlan, shareUrl } from './model/share'
import { toCsv, download } from './model/csv'
import { planToJson } from './model/ai'
import { yen } from './model/format'
import { StructureView } from './components/StructureView'
import { Wizard } from './components/Wizard'
import { Card } from './components/fields'
import { BIZ, Q_LABEL, pending, startPlan, type BizType } from './model/wizard'
import { ResultView } from './components/ResultView'
import { TableView } from './components/TableView'
import { CompareView, planColor } from './components/CompareView'
import { AiView } from './components/AiView'
import { verdict } from './components/Summary'

type Tab = 'plan' | 'table' | 'compare' | 'ai'
const TABS: { key: Tab; label: string }[] = [
  { key: 'plan', label: '計画' },
  { key: 'table', label: '表' },
  { key: 'compare', label: 'くらべる' },
  { key: 'ai', label: 'AIに相談' },
]

interface State { plans: Plan[]; activeId: string }

function initial(): { state: State | null; shared: boolean } {
  const saved = load()
  const fromHash = readHashPlan()
  if (fromHash) {
    history.replaceState(null, '', location.pathname + location.search)
    const p = { ...fromHash, name: `${fromHash.name}（共有）` }
    const plans = [...(saved?.plans ?? []), p]
    return { state: { plans, activeId: p.id }, shared: true }
  }
  return { state: saved, shared: false }
}

const GUIDE_KEY = 'bps.guideOff'

export default function App() {
  const init = useMemo(initial, [])
  const [state, setState] = useState<State | null>(init.state)
  const [shared, setShared] = useState(init.shared)
  const [tab, setTab] = useState<Tab>('plan')
  /** 「質問で作る」の途中か */
  const [asking, setAsking] = useState(false)
  /** 新しい計画の作り方を選んでいるところか */
  const [choosing, setChoosing] = useState(false)
  /** 質問で作っていない計画（以前のデータ・例・共有）を開いた人への案内を閉じたか */
  const [guideOff, setGuideOff] = useState(() => { try { return localStorage.getItem(GUIDE_KEY) === '1' } catch { return false } })

  useEffect(() => { if (state) save(state) }, [state])

  const top = () => window.scrollTo({ top: 0 })
  const begin = (p: Plan, ask: boolean, to: Tab = 'plan') => {
    setState((s) => (s ? { plans: [...s.plans, p], activeId: p.id } : { plans: [p], activeId: p.id }))
    setAsking(ask); setChoosing(false); setTab(to); top()
  }
  if (!state || choosing) {
    return (
      <Shell>
        <Welcome
          onBiz={(t) => begin(startPlan(t, nextMonth()), true)}
          onStart={(p) => { setGuideOff(true); begin(p, false) }}
          onAi={() => { setGuideOff(true); begin(TEMPLATES[TEMPLATES.length - 1].build(nextMonth()), false, 'ai') }}
          onCancel={state ? () => setChoosing(false) : undefined}
        />
      </Shell>
    )
  }

  const plan = state.plans.find((p) => p.id === state.activeId) ?? state.plans[0]
  const setPlan = (f: (p: Plan) => Plan) =>
    setState((s) => s && { ...s, plans: s.plans.map((p) => (p.id === plan.id ? { ...f(p), updatedAt: Date.now() } : p)) })
  const addPlan = (p: Plan) => setState((s) => s && { plans: [...s.plans, p], activeId: p.id })

  if (asking) {
    return (
      <Shell>
        <WizardHost plan={plan} setPlan={setPlan} onDone={() => { setAsking(false); setTab('plan'); top() }} />
      </Shell>
    )
  }

  return (
    <Shell actions={<ShareMenu plan={plan} onImport={(p) => { addPlan(p); setTab('plan') }} />}>
      {shared && (
        <div className="gd-callout gd-callout--accent" style={{ marginBottom: 16 }}>
          <div className="gd-row gd-row--between">
            <span>共有されたプラン「{plan.name}」を開きました。この端末に保存されています。</span>
            <button type="button" className="gd-btn gd-btn--sm" onClick={() => setShared(false)}>閉じる</button>
          </div>
        </div>
      )}
      <PlanBar plans={state.plans} active={plan} onSelect={(id) => setState({ ...state, activeId: id })}
        onRename={(name) => setPlan((p) => ({ ...p, name }))}
        onDuplicate={() => addPlan(clonePlan(plan, nextName(state.plans, plan.name)))}
        onNew={() => { setChoosing(true); top() }}
        onDelete={() => {
          if (state.plans.length <= 1) return
          const plans = state.plans.filter((p) => p.id !== plan.id)
          setState({ plans, activeId: plans[0].id })
        }} />
      {tab === 'plan' && !plan.bizType && !guideOff && (
        <div className="gd-callout" style={{ marginBottom: 16 }}>
          <p><strong>はじめての方へ</strong>　いくつかの質問に答えるだけで、自分の事業の計画を作れます（3分ほど。AIは使いません）。いま開いている計画は、下の「数字を直す」でそのまま書き換えられます。</p>
          <div className="gd-row" style={{ marginTop: 12 }}>
            <button type="button" className="gd-btn gd-btn--primary gd-btn--sm" onClick={() => { setChoosing(true); top() }}>質問に答えて新しく作る</button>
            <button type="button" className="gd-btn gd-btn--sm" onClick={() => { setGuideOff(true); try { localStorage.setItem(GUIDE_KEY, '1') } catch { /* 保存できなくても閉じる */ } }}>この計画を使う</button>
          </div>
        </div>
      )}
      <nav className="gd-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={`gd-tab${tab === t.key ? ' is-on' : ''}`} onClick={() => { setTab(t.key); top() }}>{t.label}</button>
        ))}
      </nav>
      <Body tab={tab} setTab={setTab} plan={plan} plans={state.plans} setPlan={setPlan} addPlan={addPlan} onAsk={() => { setAsking(true); top() }}
        replacePlan={(p) => setPlan(() => ({ ...p, id: plan.id, name: plan.name }))} />
    </Shell>
  )
}

function WizardHost({ plan, setPlan, onDone }: { plan: Plan; setPlan: (f: (p: Plan) => Plan) => void; onDone: () => void }) {
  const res = useMemo(() => simulate(plan), [plan])
  return <Wizard plan={plan} res={res} set={setPlan} onDone={onDone} />
}

function Body({ tab, setTab, plan, plans, setPlan, addPlan, replacePlan, onAsk }: {
  tab: Tab; setTab: (t: Tab) => void; plan: Plan; plans: Plan[]; setPlan: (f: (p: Plan) => Plan) => void; addPlan: (p: Plan) => void; replacePlan: (p: Plan) => void; onAsk: () => void
}) {
  const res = useMemo(() => simulate(plan), [plan])
  switch (tab) {
    case 'plan': {
      const left = pending(plan)
      return (
        <>
          <ResultView plan={plan} res={res} onApply={(p) => setPlan(() => p)} onSaveAs={(p, name) => addPlan(clonePlan(p, name))}>
            {left.length > 0 && (
              <div className="gd-callout gd-callout--warn">
                <div className="gd-row gd-row--between">
                  <span>まだ目安のままの数字が{left.length}つあります（{left.map((k) => Q_LABEL[k]).join('・')}）。自分の数字に直すと、見通しが確かになります。</span>
                  <button type="button" className="gd-btn gd-btn--sm gd-btn--primary" onClick={onAsk}>質問の続きに答える</button>
                </div>
              </div>
            )}
            {res.kpis.cappedMonth != null && (
              <div className="gd-callout gd-callout--warn">{res.kpis.cappedMonth + 1}か月目に、こなせる数の上限に達して売上が頭打ちになります。人や設備を増やすか、値段を見直すと、その先も伸ばせます。</div>
            )}
            <Card id="sec-edit" title="数字を直す" desc="事業のしくみを、式のまま並べています。数字を書き換えると、上の結論と下のグラフがすぐ変わります。">
              <StructureView plan={plan} res={res} set={setPlan} />
            </Card>
          </ResultView>
          <FloatSummary plan={plan} res={res} />
        </>
      )
    }
    case 'table':
      return <TableView plan={plan} res={res} />
    case 'compare':
      return <CompareView plans={plans} onDuplicate={() => addPlan(clonePlan(plan, nextName(plans, plan.name)))} />
    case 'ai':
      return <AiView plan={plan} onImport={(p, mode) => { if (mode === 'new') addPlan(p); else replacePlan(p); setTab('plan'); window.scrollTo({ top: 0 }) }} />
  }
}

/** 数字を直している間も、結論を画面の下に出しておく（上の結論が見えているときは出さない。押すと結論へ戻る） */
function FloatSummary({ plan, res }: { plan: Plan; res: ReturnType<typeof simulate> }) {
  const v = verdict(plan, res)
  const [show, setShow] = useState(false)
  useEffect(() => {
    const el = document.getElementById('sec-top')
    if (!el || !('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting))
    io.observe(el)
    return () => io.disconnect()
  }, [])
  if (!show) return null
  return (
    <button type="button" className={`float-sum float-sum--${v.tone} gd-enter`} onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
      <span className="float-sum__title" data-gd-live>{v.title}</span>
      <span className="float-sum__sub" data-gd-live>いちばん少ない資金 {yen(res.kpis.minCash)}・{plan.years}年目の営業利益 {yen(res.kpis.lastOperatingProfit)}</span>
    </button>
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

function Welcome({ onBiz, onStart, onAi, onCancel }: { onBiz: (t: BizType) => void; onStart: (p: Plan) => void; onAi: () => void; onCancel?: () => void }) {
  return (
    <div className="gd-reading gd-stack gd-stack--lg welcome">
      <div className="welcome__lead">
        <h2>質問に答えるだけで、事業の見通しがわかる</h2>
        <p>値段・売れる数・毎月の支払いを1つずつ答えると、いつ黒字になるか、お金が足りるかが出ます。3分ほどで、わからない所は飛ばして大丈夫です。</p>
        {onCancel && <button type="button" className="gd-btn gd-btn--sm" style={{ marginTop: 12 }} onClick={onCancel}>やめて、今の計画に戻る</button>}
      </div>
      <section className="gd-card">
        <div className="gd-card__head"><h2 className="gd-card__title">どんな事業ですか</h2></div>
        <div className="gd-card__body">
          <p className="gd-muted gd-small" style={{ marginBottom: 14 }}>いちばん近いものを選んでください。質問の言葉づかいが、その事業に合わせて変わります。</p>
          <div className="gd-pick">
            {BIZ.map((b) => (
              <button key={b.key} type="button" className="gd-pick__opt" onClick={() => onBiz(b.key)}>
                <span className="gd-pick__title">{b.title}</span>
                <span className="gd-pick__desc">{b.desc}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="gd-card">
        <div className="gd-card__head"><h2 className="gd-card__title">ほかの始め方</h2></div>
        <div className="gd-card__body">
          <details className="gd-collapse">
            <summary>できあがった例から始める（慣れている人向け）</summary>
            <div className="gd-collapse__body">
              <p className="gd-muted gd-small" style={{ marginBottom: 14 }}>人件費・借入・設備まで入った例を開いて、数字を書き換えます。数字は例です。</p>
              <div className="gd-pick">
                {TEMPLATES.map((t) => (
                  <button key={t.key} type="button" className="gd-pick__opt" onClick={() => onStart(t.build(nextMonth()))}>
                    <span className="gd-pick__title">{t.title}</span>
                    <span className="gd-pick__desc">{t.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          </details>
          <details className="gd-collapse">
            <summary>AIと一緒に作る</summary>
            <div className="gd-collapse__body">
              <p>ふだん使っているAI（ChatGPT・Claude など）に質問してもらいながら、数字を作れます。</p>
              <button type="button" className="gd-btn" style={{ marginTop: 14 }} onClick={onAi}>AIと作る</button>
            </div>
          </details>
        </div>
      </section>
    </div>
  )
}

function PlanBar({ plans, active, onSelect, onRename, onDuplicate, onNew, onDelete }: {
  plans: Plan[]; active: Plan; onSelect: (id: string) => void; onRename: (n: string) => void; onDuplicate: () => void; onNew: () => void; onDelete: () => void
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
        <button type="button" className="gd-btn gd-btn--sm" onClick={onDuplicate}>複製してシナリオを作る</button>
        <button type="button" className="gd-btn gd-btn--sm" onClick={onNew}>質問で新しく作る</button>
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
