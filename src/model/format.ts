/** 金額を「1億2,345万円」「3,500円」のように見せる */
export function yen(v: number, opts: { sign?: boolean } = {}): string {
  if (!Number.isFinite(v)) return '—'
  const neg = v < 0
  const a = Math.abs(v)
  let s: string
  if (a >= 1e8) {
    const oku = Math.floor(a / 1e8)
    const man = Math.round((a - oku * 1e8) / 1e4)
    s = man >= 10000 ? `${(oku + 1).toLocaleString('ja-JP')}億` : man > 0 ? `${oku.toLocaleString('ja-JP')}億${man.toLocaleString('ja-JP')}万` : `${oku.toLocaleString('ja-JP')}億`
  } else if (a >= 1e4) {
    const man = a >= 1e6 ? Math.round(a / 1e4) : Math.round(a / 1e3) / 10
    s = `${man.toLocaleString('ja-JP', { maximumFractionDigits: 1 })}万`
  } else {
    s = Math.round(a).toLocaleString('ja-JP')
  }
  return `${neg ? '−' : opts.sign && v > 0 ? '+' : ''}${s}円`
}

/** 表用: 万円単位の数字だけ（例 1,234 / −56） */
export function man(v: number): string {
  if (!Number.isFinite(v)) return '—'
  const n = Math.round(v / 1e4)
  if (n === 0) return '0'
  return (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('ja-JP')
}

/** 円の数字（例 3,500） */
export function num(v: number, digits = 0): string {
  if (!Number.isFinite(v)) return '—'
  return (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('ja-JP', { maximumFractionDigits: digits })
}

export function pct(v: number, digits = 1): string {
  if (!Number.isFinite(v)) return '—'
  return `${(v * 100).toLocaleString('ja-JP', { maximumFractionDigits: digits })}%`
}
