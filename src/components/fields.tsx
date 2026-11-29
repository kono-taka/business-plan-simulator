/**
 * 入力の部品。見た目はすべて共通デザインシステム（gd-*）のクラスで作る。
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { indexToYm, ymToIndex } from '../model/month'

export function Help({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('click', h)
    return () => document.removeEventListener('click', h)
  }, [open])
  return (
    <span ref={ref} className={`gd-help${open ? ' is-open' : ''}`}>
      <button type="button" className="gd-help__btn" aria-label="説明" aria-expanded={open} onClick={(e) => { e.preventDefault(); setOpen(!open) }}>?</button>
      <span className="gd-help__bubble" role="tooltip">{children}</span>
    </span>
  )
}

function Label({ label, help }: { label: string; help?: ReactNode }) {
  return (
    <span className="gd-field__label">
      {label}
      {help && <Help>{help}</Help>}
    </span>
  )
}

const fmt = (v: number, decimals: number) =>
  Number.isFinite(v) ? v.toLocaleString('ja-JP', { maximumFractionDigits: decimals }) : ''

export function NumField(props: {
  label: string
  value: number
  onChange: (v: number) => void
  unit?: string
  help?: ReactNode
  note?: ReactNode
  decimals?: number
  min?: number
  max?: number
  /** まだ答えていない欄。数字を入れず、空で見せる */
  blank?: boolean
  placeholder?: string
}) {
  const { label, value, onChange, unit, help, note, decimals = 1, min = 0, max, blank = false, placeholder } = props
  const [text, setText] = useState<string | null>(null)
  const id = useId()
  const commit = (s: string) => {
    const n = Number(s.replace(/[,，\s円%％]/g, '').replace(/[０-９．－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)))
    if (s.trim() === '') onChange(0)
    else if (Number.isFinite(n)) onChange(Math.min(max ?? Infinity, Math.max(min, n)))
  }
  return (
    <div className="gd-field">
      <label htmlFor={id}><Label label={label} help={help} /></label>
      <span className="gd-input-wrap">
        <input
          id={id}
          className="gd-input gd-input--num"
          inputMode="decimal"
          value={text ?? (blank ? '' : fmt(value, decimals))}
          placeholder={placeholder}
          onFocus={(e) => { setText(blank ? '' : Number.isFinite(value) ? String(Math.round(value * 10 ** decimals) / 10 ** decimals) : ''); if (!blank) requestAnimationFrame(() => e.target.select()) }}
          onChange={(e) => { setText(e.target.value); if (!blank || e.target.value.trim() !== '') commit(e.target.value) }}
          onBlur={() => setText(null)}
          style={unit ? { paddingRight: `${Math.max(36, unit.length * 14 + 22)}px` } : undefined}
        />
        {unit && <span className="gd-input-wrap__unit">{unit}</span>}
      </span>
      <span className="gd-field__note">{note}</span>
    </div>
  )
}

const parseNum = (s: string) => Number(s.replace(/[,，\s円%％]/g, '').replace(/[０-９．－]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)))

/** 文の中に置く、小さな数字の入力欄（「1,200 円 × 1,300 人」のように式の中で使う） */
export function InlineNum({ value, onChange, unit, label, decimals = 1, min = 0, max }: { value: number; onChange: (v: number) => void; unit?: string; label: string; decimals?: number; min?: number; max?: number }) {
  const [text, setText] = useState<string | null>(null)
  const shown = text ?? fmt(value, decimals)
  return (
    <span className="inl">
      <input
        className="gd-input gd-input--num inl__input"
        inputMode="decimal"
        aria-label={label}
        value={shown}
        style={{ width: `calc(${Math.max(3, shown.length)}ch + 30px)` }}
        onFocus={(e) => { setText(Number.isFinite(value) ? String(Math.round(value * 10 ** decimals) / 10 ** decimals) : ''); requestAnimationFrame(() => e.target.select()) }}
        onChange={(e) => {
          setText(e.target.value)
          const n = parseNum(e.target.value)
          if (e.target.value.trim() === '') onChange(0)
          else if (Number.isFinite(n)) onChange(Math.min(max ?? Infinity, Math.max(min, n)))
        }}
        onBlur={() => setText(null)}
      />
      {unit && <span className="inl__unit">{unit}</span>}
    </span>
  )
}

export function TextField({ label, value, onChange, help, note, placeholder }: { label: string; value: string; onChange: (v: string) => void; help?: ReactNode; note?: ReactNode; placeholder?: string }) {
  const id = useId()
  return (
    <div className="gd-field">
      <label htmlFor={id}><Label label={label} help={help} /></label>
      <input id={id} className="gd-input" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      <span className="gd-field__note">{note}</span>
    </div>
  )
}

export function SelectField<T extends string | number>({ label, value, options, onChange, help, note }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; help?: ReactNode; note?: ReactNode }) {
  const id = useId()
  return (
    <div className="gd-field">
      <label htmlFor={id}><Label label={label} help={help} /></label>
      <select id={id} className="gd-select" value={String(value)} onChange={(e) => {
        const o = options.find((x) => String(x.value) === e.target.value)
        if (o) onChange(o.value)
      }}>
        {options.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
      </select>
      <span className="gd-field__note">{note}</span>
    </div>
  )
}

/** 月を選ぶ。年・月の2つのプルダウン（gd-ym）。年は計画の1年前から終わりまで */
export function MonthField({ label, value, onChange, planStart, years, emptyLabel, help, note }: {
  label: string; value: string | undefined; onChange: (v: string | undefined) => void; planStart: string; years: number; emptyLabel?: string; help?: ReactNode; note?: ReactNode
}) {
  const id = useId()
  const s = ymToIndex(planStart)
  const v = value ?? ''
  const vi = v ? ymToIndex(v) : NaN
  const first = Math.floor((s - 12) / 12)
  const last = Math.floor((s + years * 12 - 1) / 12)
  const ys: number[] = []
  for (let y = Math.min(first, Number.isNaN(vi) ? first : Math.floor(vi / 12)); y <= Math.max(last, Number.isNaN(vi) ? last : Math.floor(vi / 12)); y++) ys.push(y)
  const y = Number.isNaN(vi) ? '' : String(Math.floor(vi / 12))
  const m = Number.isNaN(vi) ? '' : String((vi % 12) + 1)
  const pick = (yy: string, mm: string) => {
    if (!yy) return onChange(undefined)
    onChange(indexToYm(Number(yy) * 12 + Number(mm || ((s % 12) + 1)) - 1))
  }
  const before = !Number.isNaN(vi) && vi < s
  return (
    <div className="gd-field gd-field--wide">
      <label htmlFor={id}><Label label={label} help={help} /></label>
      <div className="gd-ym">
        <select id={id} className="gd-select" aria-label={`${label}（年）`} value={y} onChange={(e) => pick(e.target.value, m)}>
          {emptyLabel && <option value="">{emptyLabel}</option>}
          {ys.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <span className="gd-ym__unit">年</span>
        <select className="gd-select" aria-label={`${label}（月）`} value={m} disabled={!y} onChange={(e) => pick(y, e.target.value)}>
          {!y && <option value="">—</option>}
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select>
        <span className="gd-ym__unit">月</span>
      </div>
      <span className="gd-field__note">{before ? '計画の開始前' : note}</span>
    </div>
  )
}

export function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; desc?: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="gd-choice" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className={`gd-choice__opt${o.value === value ? ' is-on' : ''}`} onClick={() => onChange(o.value)}>
          <span>
            {o.label}
            {o.desc && <span className="gd-choice__desc">{o.desc}</span>}
          </span>
        </button>
      ))}
    </div>
  )
}

export function Collapse({ title = '詳しく設定', children, defaultOpen }: { title?: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="gd-collapse" open={defaultOpen}>
      <summary>{title}</summary>
      <div className="gd-collapse__body">{children}</div>
    </details>
  )
}

export function Card({ title, desc, children, action, id }: { title: ReactNode; desc?: ReactNode; children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <section className="gd-card" id={id}>
      <div className="gd-card__head">
        <div>
          <h2 className="gd-card__title">{title}</h2>
          {desc && <p className="gd-card__desc">{desc}</p>}
        </div>
        {action}
      </div>
      <div className="gd-card__body">{children}</div>
    </section>
  )
}

export function Item({ title, onRemove, children }: { title: string; onRemove?: () => void; children: ReactNode }) {
  return (
    <div className="gd-item">
      <div className="gd-item__head">
        <div className="gd-item__title">{title || '（名前なし）'}</div>
        {onRemove && <button type="button" className="gd-btn gd-btn--sm gd-btn--danger" onClick={onRemove}>削除</button>}
      </div>
      {children}
    </div>
  )
}
