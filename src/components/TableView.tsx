import { useEffect, useRef, useState } from 'react'
import type { Plan } from '../model/types'
import type { SimResult } from '../model/engine'
import { cfLines, explain, periodValue, plLines, type Line, type LineKey } from '../model/lines'
import { man, yen } from '../model/format'
import { ymShort } from '../model/month'
import { Choice } from './fields'

export function TableView({ plan, res }: { plan: Plan; res: SimResult }) {
  const [mode, setMode] = useState<'year' | 'month'>('year')
  const [year, setYear] = useState(0)
  const [ex, setEx] = useState<{ key: LineKey; year: number } | null>(null)

  const cols = mode === 'year'
    ? res.years.map((y) => ({ label: y.label, value: (k: LineKey) => periodValue(res, k, y.year), year: y.year }))
    : res.months.filter((m) => m.year === year).map((m) => ({ label: ymShort(m.ym), value: (k: LineKey) => periodValue(res, k, null, m.i), year: m.year }))

  const table = (title: string, lines: Line[]) => (
    <section className="gd-card">
      <div className="gd-card__head"><h2 className="gd-card__title">{title}</h2></div>
      <div className="gd-card__body">
        <div className="gd-table-wrap">
          <table className="gd-table">
            <thead>
              <tr><th>万円</th>{cols.map((c) => <th key={c.label}>{c.label}</th>)}</tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.key} className={l.kind === 'sum' || l.kind === 'total' ? 'is-sum' : l.kind === 'sub' ? 'is-sub' : ''}>
                  <td>{l.label}</td>
                  {cols.map((c) => {
                    const v = c.value(l.key)
                    const shown = l.minus && v !== 0 ? -v : v
                    return (
                      <td key={c.label} className={`is-click${shown < 0 ? ' gd-neg' : ''}`} onClick={() => setEx({ key: l.key, year: c.year })} title="クリックで計算の内訳">
                        {man(shown)}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  )

  return (
    <div className="gd-stack gd-stack--lg">
      <div className="gd-row gd-row--between">
        <Choice value={mode} onChange={setMode} options={[{ value: 'year', label: '年ごと' }, { value: 'month', label: '月ごと' }]} />
        {mode === 'month' && (
          <select className="gd-select" style={{ width: 'auto' }} value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {res.years.map((y) => <option key={y.year} value={y.year}>{y.label}</option>)}
          </select>
        )}
      </div>
      <p className="gd-muted gd-small">数字を押すと、その数字がどう計算されたかを月ごとの式まで見られます。費用はマイナスで表示しています。</p>
      {table('損益（もうけ）', plLines(plan))}
      {table('資金繰り（お金の出入り）', cfLines(plan))}
      {ex && <ExplainDialog plan={plan} res={res} k={ex.key} year={ex.year} onClose={() => setEx(null)} />}
    </div>
  )
}

function ExplainDialog({ plan, res, k, year, onClose }: { plan: Plan; res: SimResult; k: LineKey; year: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  const e = explain(plan, res, k, year)
  return (
    <dialog ref={ref} className="gd-dialog" onClose={onClose} onClick={(ev) => { if (ev.target === ref.current) ref.current?.close() }}>
      <div className="gd-dialog__head">
        <div className="gd-dialog__title">{e.title}</div>
        <button type="button" className="gd-btn gd-btn--sm" onClick={() => ref.current?.close()}>閉じる</button>
      </div>
      <div className="gd-dialog__body gd-stack">
        {e.formula && <div className="formula">{e.formula}</div>}
        {e.notes.length > 0 && <ul className="explain-notes">{e.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
        {e.rows.length > 0 && (
          <div className="gd-table-wrap" style={{ maxHeight: '46vh' }}>
            <table className="gd-table">
              <thead><tr>{e.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{e.rows.map((r) => <tr key={r.label}><td>{r.label}</td>{r.cells.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
        {e.total && <div className="gd-readout" style={{ marginTop: 0 }}>{k === 'cash' ? '年度末' : 'この年の合計'} <b>{e.total}</b></div>}
        {k !== 'cash' && !e.total && <div>{yen(periodValue(res, k, year))}</div>}
      </div>
    </dialog>
  )
}
