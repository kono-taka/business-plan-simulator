import { useState } from 'react'
import type { Plan } from '../model/types'
import { buildInterviewPrompt, buildReviewPrompt, parseAiAnswer } from '../model/ai'
import { Card } from './fields'

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

function CopyButton({ text, label, primary }: { text: () => string; label: string; primary?: boolean }) {
  const [state, setState] = useState<'idle' | 'ok' | 'ng'>('idle')
  return (
    <button type="button" className={`gd-btn${primary ? ' gd-btn--primary' : ''}`} onClick={async () => {
      setState((await copy(text())) ? 'ok' : 'ng')
      setTimeout(() => setState('idle'), 2500)
    }}>
      {state === 'ok' ? 'コピーしました' : state === 'ng' ? 'コピーできませんでした' : label}
    </button>
  )
}

export function AiView({ plan, onImport }: { plan: Plan; onImport: (p: Plan, mode: 'new' | 'replace') => void }) {
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [showPrompt, setShowPrompt] = useState(false)

  const load = (mode: 'new' | 'replace') => {
    const { plan: p, error } = parseAiAnswer(text)
    if (!p) { setErr(error ?? ''); return }
    setErr('')
    setText('')
    onImport(p, mode)
  }

  return (
    <div className="gd-stack gd-stack--lg">
      <div className="gd-callout gd-callout--accent">
        <div className="gd-callout__title">ふだん使っているAIと一緒に作れます</div>
        ChatGPT・Claude・Gemini など、お使いのAIにこのツールの「型」を渡すと、AIが質問しながら事業計画の数字を作ってくれます。
        できた数字はこのツールに読み込むので、毎回同じ形で計算・比較でき、あとから自分で数字を動かせます。
        このツールがAIに何かを送ることはありません。
      </div>

      <Card title="1. AIに質問してもらう" desc="下のボタンで指示文をコピーして、AIのチャットに貼り付けて送ります。">
        <div className="gd-row">
          <CopyButton text={() => buildInterviewPrompt(plan.startMonth)} label="指示文をコピー" primary />
          <button type="button" className="gd-btn gd-btn--link" onClick={() => setShowPrompt(!showPrompt)}>{showPrompt ? '指示文を閉じる' : '指示文の中身を見る'}</button>
        </div>
        {showPrompt && <pre className="gd-code" style={{ marginTop: 14, maxHeight: 320, overflow: 'auto' }}>{buildInterviewPrompt(plan.startMonth)}</pre>}
      </Card>

      <Card title="2. AIの答えを貼り付ける" desc="AIが最後に出した答え（JSONを含む文章）を、まるごと貼り付けてください。JSONの部分を自動で取り出します。">
        <textarea className="gd-textarea" style={{ minHeight: 160, fontFamily: 'var(--gd-font-mono)', fontSize: 13 }} value={text} placeholder={'```json\n{ "businessName": "…", "revenues": [ … ] }\n```'} onChange={(e) => setText(e.target.value)} />
        {err && <p className="gd-field__note gd-field__note--warn" style={{ marginTop: 8 }}>{err}</p>}
        <div className="gd-row" style={{ marginTop: 12 }}>
          <button type="button" className="gd-btn gd-btn--primary" disabled={!text.trim()} onClick={() => load('new')}>新しいプランとして読み込む</button>
          <button type="button" className="gd-btn" disabled={!text.trim()} onClick={() => load('replace')}>今のプランを置き換える</button>
        </div>
      </Card>

      <Card title="今のプランをAIに見てもらう" desc="今のプランの数字を添えて、前提の甘いところの指摘と「慎重なシナリオ」を頼む指示文です。答えは上の2で読み込めます。">
        <CopyButton text={() => buildReviewPrompt(plan)} label="見てもらう指示文をコピー" />
      </Card>
    </div>
  )
}
