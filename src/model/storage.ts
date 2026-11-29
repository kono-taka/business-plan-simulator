/** この端末のブラウザだけに保存する（localStorage）。外には送らない */
import type { Plan } from './types'
import { normalizePlan } from './defaults'

const KEY = 'bps:v1'

export interface Saved {
  plans: Plan[]
  activeId: string
}

export function load(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const o = JSON.parse(raw)
    const plans = Array.isArray(o.plans) ? o.plans.map(normalizePlan) : []
    if (!plans.length) return null
    const activeId = plans.some((p: Plan) => p.id === o.activeId) ? o.activeId : plans[0].id
    return { plans, activeId }
  } catch {
    return null
  }
}

export function save(s: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* 容量オーバーやプライベートモードでは保存しない */
  }
}

export function clearAll(): void {
  try { localStorage.removeItem(KEY) } catch { /* noop */ }
}
