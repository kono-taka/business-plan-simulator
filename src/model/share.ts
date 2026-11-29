/** 共有リンク: プランを圧縮して URL の # の後ろに入れる（サーバーには送られない） */
import { deflateSync, inflateSync, strToU8, strFromU8 } from 'fflate'
import type { Plan } from './types'
import { normalizePlan } from './defaults'

function toB64url(u8: Uint8Array): string {
  let s = ''
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i])
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  const u8 = new Uint8Array(b.length)
  for (let i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i)
  return u8
}

/** id は共有に要らないので落として短くする */
export function encodePlan(plan: Plan): string {
  const strip = (o: unknown): unknown => {
    if (Array.isArray(o)) return o.map(strip)
    if (o && typeof o === 'object') {
      const r: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(o)) if (k !== 'id' && k !== 'updatedAt' && v !== undefined) r[k] = strip(v)
      return r
    }
    return o
  }
  return toB64url(deflateSync(strToU8(JSON.stringify(strip(plan))), { level: 9 }))
}

export function decodePlan(code: string): Plan | null {
  try {
    return normalizePlan(JSON.parse(strFromU8(inflateSync(fromB64url(code)))))
  } catch {
    return null
  }
}

export function shareUrl(plan: Plan): string {
  const u = new URL(location.href)
  u.hash = `p=${encodePlan(plan)}`
  return u.toString()
}

export function readHashPlan(): Plan | null {
  const m = /[#&]p=([A-Za-z0-9_-]+)/.exec(location.hash)
  return m ? decodePlan(m[1]) : null
}
