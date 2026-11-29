/**
 * 「数字を直す」。事業の構造（売上 = 値段 × 数、費用 = 人件費 + 経費 …）をそのまま並べ、
 * 式の中の数字をその場で直せるようにする。細かい設定は「くわしく」を押したときだけ開く。
 */
import { useState, type ReactNode } from 'react'
import type { CostItem, Factor, Injection, Investment, Loan, Plan, RevenueStream, StaffRole } from '../model/types'
import { factorProduct, type SimResult } from '../model/engine'
import { ENTITY_DEFAULTS, newCost, newFactor, newInjection, newInvestment, newLoan, newRevenue, newStaff, shiftPlanStart } from '../model/defaults'
import { BASIS_LABEL } from '../model/lines'
import { ID, type QKey } from '../model/wizard'
import { yen } from '../model/format'
import { Choice, Collapse, Help, InlineNum, MonthField, NumField, SelectField, TextField } from './fields'

type SetPlan = (f: (p: Plan) => Plan) => void
type MF = { planStart: string; years: number }

function patchList<K extends 'revenues' | 'staff' | 'costs' | 'investments' | 'loans' | 'injections'>(set: SetPlan, key: K) {
  type T = Plan[K][number]
  return {
    update: (id: string, patch: Partial<T>) => set((p) => ({ ...p, [key]: (p[key] as T[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
    remove: (id: string) => set((p) => ({ ...p, [key]: (p[key] as T[]).filter((x) => x.id !== id) })),
    add: (item: T) => set((p) => ({ ...p, [key]: [...(p[key] as T[]), item] })),
  }
}

const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']
const n1 = (v: number) => (v < 10 ? Math.round(v * 100) / 100 : v < 100 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString('ja-JP')

/** 1行: 名前 ＋ 式（その場で直せる数字）＋ 1年目の金額 ＋「くわしく」 */
function Row({ name, tentative, amount, minus, children, detail, onRemove }: { name: string; tentative?: boolean; amount?: number; minus?: boolean; children: ReactNode; detail?: ReactNode; onRemove?: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="st-row">
      <div className="st-row__line">
        <span className="st-row__name">{name || '（名前なし）'}{tentative && <span className="gd-badge gd-badge--warn st-row__badge">目安</span>}</span>
        <span className="st-row__expr">{children}</span>
        {amount != null && <span className="st-row__amount" data-gd-live>{minus && amount > 0 ? '−' : ''}{yen(amount)}</span>}
        {detail && <button type="button" className="gd-btn gd-btn--sm st-row__more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '閉じる' : 'くわしく'}</button>}
      </div>
      {open && detail && (
        <div className="gd-item gd-enter st-row__detail">
          {detail}
          {onRemove && <div className="gd-row gd-row--end" style={{ marginTop: 14 }}><button type="button" className="gd-btn gd-btn--sm gd-btn--danger" onClick={onRemove}>この行を削除</button></div>}
        </div>
      )}
    </div>
  )
}

function Sec({ title, help, total, minus, children }: { title: string; help?: ReactNode; total?: number; minus?: boolean; children: ReactNode }) {
  return (
    <div className="st-sec">
      <div className="st-sec__head">
        <h3 className="st-sec__title">{title}{help && <Help>{help}</Help>}</h3>
        {total != null && <span className="st-sec__total"><span className="gd-small gd-muted">1年目 </span><b data-gd-live>{minus && total > 0 ? '−' : ''}{yen(total)}</b></span>}
      </div>
      {children}
    </div>
  )
}

export function StructureView({ plan, res, set }: { plan: Plan; res: SimResult; set: SetPlan }) {
  const S = plan.startMonth
  const Y = plan.years
  const y1 = res.years[0]
  const mf = { planStart: S, years: Y }
  const tent = new Set(plan.tentative ?? [])
  /** 自分で直した数字は、目安（仮）ではなくなる */
  const done = (...keys: QKey[]) => set((p) => (p.tentative?.some((k) => keys.includes(k as QKey)) ? { ...p, tentative: p.tentative.filter((k) => !keys.includes(k as QKey)) } : p))

  const rv = patchList(set, 'revenues')
  const st = patchList(set, 'staff')
  const co = patchList(set, 'costs')
  const iv = patchList(set, 'investments')
  const lo = patchList(set, 'loans')
  const ij = patchList(set, 'injections')

  return (
    <div className="st">
      <Sec title="売上" help="売上 = 値段 × 売れる数。売るものが何種類かあるときは、行を足します。" total={y1.revenue}>
        {plan.revenues.map((r, i) => {
          const wz = r.id === ID.rev
          const up = (x: Partial<RevenueStream>, ...k: QKey[]) => { rv.update(r.id, x); if (wz && k.length) done(...k) }
          return (
            <Row key={r.id} name={r.name} amount={y1.streamRevenue[i]} tentative={wz && (tent.has('price') || tent.has('volume') || tent.has('cogs') || tent.has('churn'))}
              onRemove={() => rv.remove(r.id)} detail={<RevenueFields r={r} res={res} idx={i} mf={mf} onChange={(x) => rv.update(r.id, x)} />}>
              {r.kind === 'unit' && (
                <>
                  <InlineNum label="値段" unit="円" decimals={0} value={r.price} onChange={(v) => up({ price: v }, 'price')} />
                  <span className="st-op">×</span>
                  {r.factors?.length
                    ? <span className="st-calc">月 <b data-gd-live>{n1(factorProduct(r.factors))}</b></span>
                    : <InlineNum label="1か月に売れる数" unit="/月" value={r.quantity} onChange={(v) => up({ quantity: v }, 'volume')} />}
                </>
              )}
              {r.kind === 'subscription' && (
                <>
                  <span className="st-word">月額</span><InlineNum label="月額" unit="円" decimals={0} value={r.price} onChange={(v) => up({ price: v }, 'price')} />
                  <span className="st-word">毎月の新規</span>
                  {r.factors?.length
                    ? <span className="st-calc"><b data-gd-live>{n1(factorProduct(r.factors))}</b></span>
                    : <InlineNum label="毎月の新規" unit="/月" value={r.newCustomers} onChange={(v) => up({ newCustomers: v }, 'volume')} />}
                  <span className="st-word">やめる割合</span><InlineNum label="やめる割合" unit="%/月" max={100} value={r.churnRate} onChange={(v) => up({ churnRate: v }, 'churn')} />
                </>
              )}
              {r.kind === 'fixed' && <><span className="st-word">毎月</span><InlineNum label="毎月の金額" unit="円" decimals={0} value={r.amount} onChange={(v) => up({ amount: v })} /></>}
              <span className="st-word st-word--sub">仕入れ・材料<Help>売れた分だけかかるお金が、売値の何%か（原価率）。飲食は30%前後、物販は40〜60%、サービスは0〜20%が多い。</Help></span>
              <InlineNum label="原価率" unit="%" max={100} value={Math.round(r.cogsRate * 10) / 10} onChange={(v) => up({ cogsRate: v }, 'cogs')} />
              {!!r.factors?.length && r.kind !== 'fixed' && (
                <span className="st-factors">
                  <span className="st-word">{r.kind === 'unit' ? '売れる数' : '新規'} ＝</span>
                  {r.factors.map((f, fi) => (
                    <span key={f.id} className="st-factor">
                      {fi > 0 && <span className="st-op">{f.op === 'div' ? '÷' : '×'}</span>}
                      <span className="st-word">{f.name}</span>
                      <InlineNum label={f.name} unit={f.unit} value={f.value} onChange={(v) => up({ factors: r.factors!.map((x) => (x.id === f.id ? { ...x, value: v } : x)) }, 'volume')} />
                    </span>
                  ))}
                </span>
              )}
            </Row>
          )
        })}
        <div className="gd-add-row">
          <button type="button" className="gd-add" onClick={() => rv.add(newRevenue(S, 'unit'))}>＋ 売上を足す（値段×数）</button>
          <button type="button" className="gd-add" onClick={() => rv.add(newRevenue(S, 'subscription'))}>＋ 月額でもらう売上</button>
          <button type="button" className="gd-add" onClick={() => rv.add(newRevenue(S, 'fixed'))}>＋ 毎月決まった売上</button>
        </div>
      </Sec>

      <Sec title="人件費" help="給与を払う人を、役割ごとに入れます。個人事業の本人の取り分は入れません。" total={y1.staff} minus>
        {plan.staff.map((s, i) => (
          <Row key={s.id} name={s.name} amount={y1.staffBy[i]} minus tentative={s.id === ID.staff && tent.has('staff')} onRemove={() => st.remove(s.id)}
            detail={<StaffFields s={s} mf={mf} onChange={(x) => st.update(s.id, x)} />}>
            <InlineNum label="人数" unit="人" value={s.count} onChange={(v) => { st.update(s.id, { count: v }); if (s.id === ID.staff) done('staff') }} />
            <span className="st-op">×</span>
            <span className="st-word">月給</span><InlineNum label="月給" unit="円" decimals={0} value={s.monthlySalary} onChange={(v) => { st.update(s.id, { monthlySalary: v }); if (s.id === ID.staff) done('staff') }} />
          </Row>
        ))}
        <div className="gd-add-row"><button type="button" className="gd-add" onClick={() => st.add(newStaff(S, {}, plan.entity))}>＋ 雇う人を足す</button></div>
      </Sec>

      <Sec title="経費" help="家賃・広告費など、人件費と仕入れのほかにかかるお金。" total={y1.costs} minus>
        {plan.costs.map((c, i) => (
          <Row key={c.id} name={c.name} amount={y1.costBy[i]} minus tentative={c.id === ID.fixed && tent.has('fixed')} onRemove={() => co.remove(c.id)}
            detail={<CostFields c={c} mf={mf} onChange={(x) => co.update(c.id, x)} />}>
            {c.kind === 'fixed' && <><span className="st-word">毎月</span><InlineNum label="毎月の金額" unit="円" decimals={0} value={c.amount} onChange={(v) => { co.update(c.id, { amount: v }); if (c.id === ID.fixed) done('fixed') }} /></>}
            {c.kind === 'ratio' && <><span className="st-word">売上の</span><InlineNum label="売上に対する割合" unit="%" max={100} value={c.ratio} onChange={(v) => co.update(c.id, { ratio: v })} /></>}
            {c.kind === 'per' && <><span className="st-word">{BASIS_LABEL[c.basis ?? 'quantity']}1つあたり</span><InlineNum label="1つあたりの金額" unit="円" decimals={0} value={c.amount} onChange={(v) => co.update(c.id, { amount: v })} /></>}
          </Row>
        ))}
        <div className="gd-add-row">
          <button type="button" className="gd-add" onClick={() => co.add(newCost(S, 'fixed', { name: '経費' }))}>＋ 毎月の固定費</button>
          <button type="button" className="gd-add" onClick={() => co.add(newCost(S, 'ratio', { name: '売上に比例する経費' }))}>＋ 売上に比例する経費</button>
          <button type="button" className="gd-add" onClick={() => co.add(newCost(S, 'per', { name: '1つあたりの経費' }))}>＋ 1つあたりの経費</button>
        </div>
      </Sec>

      <Sec title="始めるときのお金・設備" help="内装・機器・パソコン・開業準備など、まとまって出ていくお金。">
        {plan.investments.map((v) => (
          <Row key={v.id} name={v.name} tentative={v.id === ID.startup && tent.has('startup')} onRemove={() => iv.remove(v.id)} detail={<InvestmentFields v={v} mf={mf} onChange={(x) => iv.update(v.id, x)} />}>
            <InlineNum label="金額" unit="円" decimals={0} value={v.amount} onChange={(x) => { iv.update(v.id, { amount: x }); if (v.id === ID.startup) done('startup') }} />
          </Row>
        ))}
        <div className="gd-add-row"><button type="button" className="gd-add" onClick={() => iv.add(newInvestment(S))}>＋ 設備・開業の費用を足す</button></div>
      </Sec>

      <Sec title="お金の用意" help="手元のお金と、借入・出資・補助金。">
        <Row name="手元のお金" tentative={tent.has('cash')}>
          <InlineNum label="最初の資金" unit="円" decimals={0} value={plan.initialCash} onChange={(v) => { set((p) => ({ ...p, initialCash: v })); done('cash') }} />
        </Row>
        {plan.loans.map((l) => (
          <Row key={l.id} name={l.name} onRemove={() => lo.remove(l.id)} detail={<LoanFields l={l} mf={mf} onChange={(x) => lo.update(l.id, x)} />}>
            <span className="st-word">借りる</span><InlineNum label="借りる額" unit="円" decimals={0} value={l.amount} onChange={(x) => lo.update(l.id, { amount: x })} />
            <span className="st-word">年利</span><InlineNum label="年利" unit="%" max={30} value={l.rate} onChange={(x) => lo.update(l.id, { rate: x })} />
          </Row>
        ))}
        {plan.injections.map((j) => (
          <Row key={j.id} name={j.name} onRemove={() => ij.remove(j.id)} detail={<InjectionFields j={j} mf={mf} onChange={(x) => ij.update(j.id, x)} />}>
            <InlineNum label="金額" unit="円" decimals={0} value={j.amount} onChange={(x) => ij.update(j.id, { amount: x })} />
          </Row>
        ))}
        <div className="gd-add-row">
          <button type="button" className="gd-add" onClick={() => lo.add(newLoan(S))}>＋ 借入</button>
          <button type="button" className="gd-add" onClick={() => ij.add(newInjection(S, { name: '出資', kind: 'equity' }))}>＋ 出資・自己資金の追加</button>
          <button type="button" className="gd-add" onClick={() => ij.add(newInjection(S, { name: '補助金', kind: 'subsidy', amount: 500000 }))}>＋ 補助金・助成金</button>
        </div>
      </Sec>

      <Collapse title="事業の基本（名前・始める月・計画の長さ・税金・メモ）">
        <div className="gd-grid gd-grid--wide">
          <TextField label="事業の名前" value={plan.businessName} onChange={(v) => set((p) => ({ ...p, businessName: v }))} />
        </div>
        <div className="gd-field" style={{ marginTop: 14 }}>
          <span className="gd-field__label">ひとこと説明</span>
          <textarea className="gd-textarea" style={{ minHeight: 64 }} value={plan.description} placeholder="誰に・何を・どう売るか" onChange={(e) => set((p) => ({ ...p, description: e.target.value }))} />
        </div>
        <div className="gd-sublabel" style={{ marginTop: 18 }}>形態</div>
        <Choice
          value={plan.entity}
          options={[{ value: 'corp', label: '法人' }, { value: 'sole', label: '個人事業' }]}
          onChange={(v) => set((p) => ({ ...p, entity: v, taxRate: ENTITY_DEFAULTS[v].taxRate, minTax: ENTITY_DEFAULTS[v].minTax }))}
        />
        <div className="gd-grid" style={{ marginTop: 16 }}>
          <MonthField label="始める月" value={S} onChange={(v) => v && set((p) => shiftPlanStart(p, v))} planStart={S} years={Y} help="計画の1か月目。変えると、売上・人員などの月も同じだけずれます。" />
          <SelectField label="計画の長さ" value={Y} options={Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: `${i + 1}年` }))} onChange={(v) => set((p) => ({ ...p, years: v }))} />
          <NumField label="税率" unit="%" value={plan.taxRate} max={70} onChange={(v) => set((p) => ({ ...p, taxRate: v }))} help="利益にかかる税金のざっくりした割合。法人は30%前後、個人事業は所得によって10〜40%程度。" />
          {plan.entity === 'corp' && <NumField label="均等割" unit="円/年" value={plan.minTax} onChange={(v) => set((p) => ({ ...p, minTax: v }))} help="赤字でもかかる税金（法人住民税の均等割）。小さな会社は年7万円程度。" />}
          <NumField label="入金の遅れ" unit="か月" decimals={0} max={6} value={plan.receivableMonths} onChange={(v) => set((p) => ({ ...p, receivableMonths: v }))} help="売上が立ってから、お金が入るまでの月数。月末締め翌月末払いなら1。現金商売なら0。" />
          <NumField label="支払いの遅れ" unit="か月" decimals={0} max={6} value={plan.payableMonths} onChange={(v) => set((p) => ({ ...p, payableMonths: v }))} help="仕入れ（原価）を買ってから、支払うまでの月数。" />
        </div>
        <div className="gd-field" style={{ marginTop: 14 }}>
          <span className="gd-field__label">前提・メモ</span>
          <textarea className="gd-textarea" value={plan.notes} placeholder="例: 客数は近隣の同業店の観察から。家賃は不動産屋の提示額。" onChange={(e) => set((p) => ({ ...p, notes: e.target.value }))} />
        </div>
      </Collapse>
    </div>
  )
}

/** 売上の「くわしく」: 名前・始まる月・形・伸び方・数の分け方・上限 */
function RevenueFields({ r, res, idx, mf, onChange }: { r: RevenueStream; res: SimResult; idx: number; mf: MF; onChange: (x: Partial<RevenueStream>) => void }) {
  const fs = r.factors ?? []
  const setF = (id: string, x: Partial<Factor>) => onChange({ factors: fs.map((f) => (f.id === id ? { ...f, ...x } : f)) })
  const cappedAt = res.months.find((m) => m.streams[idx]?.capped)
  return (
    <>
      <div className="gd-grid">
        <TextField label="名前" value={r.name} onChange={(v) => onChange({ name: v })} />
        <MonthField label="売上が立つ月" value={r.start} onChange={(v) => v && onChange({ start: v })} {...mf} />
      </div>
      <div className="gd-sublabel" style={{ marginTop: 14 }}>売上の形</div>
      <Choice
        value={r.kind}
        onChange={(v) => onChange({ kind: v })}
        options={[
          { value: 'unit', label: '値段×数' },
          { value: 'subscription', label: '月額×契約数' },
          { value: 'fixed', label: '毎月決まった額' },
        ]}
      />
      {r.kind === 'subscription' && (
        <div className="gd-grid" style={{ marginTop: 14 }}>
          <NumField label="最初の契約数" unit="件" value={r.customers0} onChange={(v) => onChange({ customers0: v })} help="始める時点ですでにある契約の数。" />
        </div>
      )}

      {r.kind !== 'fixed' && (
        <>
          <div className="gd-sublabel" style={{ marginTop: 18 }}>
            {r.kind === 'unit' ? '売れる数' : '毎月の新規'}を、細かく分けて考える
            <Help>「席数 × 1日の回転数 × 営業日数」のように、数を掛け算に分けられます。分けると、どの数字を動かせば売上が変わるかが見えます。単位を「%」にすると割合として掛けます（60% → ×0.6）。</Help>
          </div>
          {fs.length === 0 ? (
            <button type="button" className="gd-btn gd-btn--sm" onClick={() => onChange({ factors: [newFactor('数', r.kind === 'unit' ? r.quantity : r.newCustomers, '')] })}>掛け算に分ける</button>
          ) : (
            <>
              {fs.map((f, fi) => (
                <div key={f.id} className="factor-row">
                  {fi > 0
                    ? <SelectField label="計算" value={f.op ?? 'mul'} options={[{ value: 'mul', label: '× 掛ける' }, { value: 'div', label: '÷ 割る' }]} onChange={(v) => setF(f.id, { op: v })} />
                    : <span />}
                  <TextField label="名前" value={f.name} onChange={(v) => setF(f.id, { name: v })} />
                  <NumField label="数字" value={f.value} onChange={(v) => setF(f.id, { value: v })} />
                  <TextField label="単位" value={f.unit} placeholder="席・回・日・%" onChange={(v) => setF(f.id, { unit: v })} />
                  <NumField label="伸び" unit="%/年" min={-100} value={f.growth} onChange={(v) => setF(f.id, { growth: v })} />
                  <button type="button" className="gd-btn gd-btn--sm gd-btn--danger factor-row__del" onClick={() => {
                    const rest = fs.filter((x) => x.id !== f.id)
                    if (rest.length) onChange({ factors: rest.map((x, j) => (j === 0 ? { ...x, op: undefined } : x)) })
                    else onChange(r.kind === 'unit' ? { factors: undefined, quantity: factorProduct(fs) } : { factors: undefined, newCustomers: factorProduct(fs) })
                  }}>削除</button>
                </div>
              ))}
              <div className="gd-row" style={{ marginTop: 10 }}>
                <button type="button" className="gd-btn gd-btn--sm" onClick={() => onChange({ factors: [...fs, newFactor('数', 1, '')] })}>＋ 掛ける数字を足す</button>
                <span className="gd-readout" style={{ margin: 0 }}>＝ 月 <b>{n1(factorProduct(fs))}</b></span>
              </div>
            </>
          )}
        </>
      )}

      <Collapse title="伸び方・季節の波・上限">
        <div className="gd-grid">
          <NumField label={r.kind === 'fixed' ? '金額の伸び' : '値段の伸び'} unit="%/年" min={-100} value={r.kind === 'fixed' ? r.amountGrowth : r.priceGrowth} onChange={(v) => onChange(r.kind === 'fixed' ? { amountGrowth: v } : { priceGrowth: v })} help="1年ごとに、この割合で増やします（値上げなど）。マイナスも入れられます。" />
          {r.kind === 'unit' && !fs.length && <NumField label="数の伸び" unit="%/年" min={-100} value={r.quantityGrowth} onChange={(v) => onChange({ quantityGrowth: v })} help="1年ごとに、売れる数をこの割合で増やします。" />}
          {r.kind === 'subscription' && !fs.length && <NumField label="新規の伸び" unit="%/年" min={-100} value={r.newCustomersGrowth} onChange={(v) => onChange({ newCustomersGrowth: v })} help="1年ごとに、月の新規契約数をこの割合で増やします。" />}
          {r.kind !== 'subscription' && <NumField label="立ち上がり" unit="か月" decimals={0} max={60} value={r.rampMonths} onChange={(v) => onChange({ rampMonths: v })} help="お店の認知が広がるまでなど、売上が100%になるまでの月数。この間は0から直線的に増えます。" />}
          {r.kind !== 'fixed' && (
            <NumField label={r.kind === 'unit' ? '1か月の上限' : '契約数の上限'} unit={r.kind === 'unit' ? '/月' : '件'} value={r.capacity ?? 0} onChange={(v) => onChange({ capacity: v > 0 ? v : undefined })}
              help="席数・人手・設備の都合で、これ以上は受けられないという数。0 なら上限なし。超える分は売上に入れません。"
              note={cappedAt ? `${cappedAt.i + 1}か月目に上限に達します` : undefined} />
          )}
        </div>
        {r.kind !== 'subscription' && (
          <>
            <div className="gd-sublabel" style={{ marginTop: 16 }}>
              季節の波
              <Help>月ごとの売れ方の倍率。100 = ふつう、120 = 2割多い。12か月の平均が100になるようにすると、年間の合計は変わりません。</Help>
            </div>
            {r.seasonality ? (
              <>
                <div className="gd-grid gd-grid--3 season-grid">
                  {MONTHS.map((m, i) => (
                    <NumField key={m} label={m} unit="%" decimals={0} max={1000} value={r.seasonality![i]} onChange={(v) => onChange({ seasonality: r.seasonality!.map((x, j) => (j === i ? v : x)) })} />
                  ))}
                </div>
                <button type="button" className="gd-btn gd-btn--sm" style={{ marginTop: 10 }} onClick={() => onChange({ seasonality: undefined })}>季節の波をなくす</button>
              </>
            ) : (
              <button type="button" className="gd-btn gd-btn--sm" onClick={() => onChange({ seasonality: Array(12).fill(100) })}>季節の波を入れる</button>
            )}
          </>
        )}
      </Collapse>
      {r.kind === 'subscription' && <div className="gd-readout">1年目の終わりの契約数 <b>{Math.round(res.years[0].endCustomers[idx]).toLocaleString('ja-JP')}件</b></div>}
    </>
  )
}

function StaffFields({ s, mf, onChange }: { s: StaffRole; mf: MF; onChange: (x: Partial<StaffRole>) => void }) {
  return (
    <>
      <div className="gd-grid">
        <TextField label="役割" value={s.name} onChange={(v) => onChange({ name: v })} />
        <NumField label="人数" unit="人" value={s.count} onChange={(v) => onChange({ count: v })} help="パートなら、フルタイム換算の人数（0.5人など）でも構いません。" />
        <NumField label="月給" unit="円" value={s.monthlySalary} onChange={(v) => onChange({ monthlySalary: v })} help="1人あたりの額面の月給。" />
        <MonthField label="いつから" value={s.start} onChange={(v) => v && onChange({ start: v })} {...mf} />
      </div>
      <Collapse>
        <div className="gd-grid">
          <MonthField label="いつまで" value={s.end} emptyLabel="ずっと" onChange={(v) => onChange({ end: v })} {...mf} />
          <NumField label="昇給" unit="%/年" min={-50} value={s.raise} onChange={(v) => onChange({ raise: v })} />
          <NumField label="賞与" unit="か月/年" value={s.bonusMonths} onChange={(v) => onChange({ bonusMonths: v })} help="年に月給何か月分の賞与を払うか。毎月に均して計算します。" />
          <NumField label="会社負担" unit="%" value={s.welfareRate} onChange={(v) => onChange({ welfareRate: v })} help="社会保険料など、給与とは別に会社が払う分。正社員は15%前後、社会保険に入らないアルバイトは0〜5%。" />
        </div>
      </Collapse>
    </>
  )
}

function CostFields({ c, mf, onChange }: { c: CostItem; mf: MF; onChange: (x: Partial<CostItem>) => void }) {
  return (
    <>
      <div style={{ marginBottom: 12 }}>
        <Choice value={c.kind} onChange={(v) => onChange(v === 'per' ? { kind: v, basis: c.basis ?? 'quantity', amount: c.kind === 'per' ? c.amount : 500 } : { kind: v })} options={[
          { value: 'fixed', label: '毎月の固定費' },
          { value: 'ratio', label: '売上に比例' },
          { value: 'per', label: '1つあたり' },
        ]} />
      </div>
      <div className="gd-grid">
        <TextField label="名前" value={c.name} onChange={(v) => onChange({ name: v })} />
        {c.kind === 'fixed' && <NumField label="毎月の金額" unit="円" value={c.amount} onChange={(v) => onChange({ amount: v })} />}
        {c.kind === 'ratio' && <NumField label="売上の" unit="%" value={c.ratio} max={100} onChange={(v) => onChange({ ratio: v })} help="売上に対して何%かかるか。広告費・決済手数料・ロイヤリティなど。" />}
        {c.kind === 'per' && (
          <>
            <SelectField label="何の数に比例するか" value={c.basis ?? 'quantity'} onChange={(v) => onChange({ basis: v })} options={[
              { value: 'quantity', label: '売れた数' },
              { value: 'customers', label: '契約数（月額の売上）' },
              { value: 'newCustomers', label: '新規の契約数' },
              { value: 'headcount', label: '雇っている人数' },
            ]} help="送料・梱包なら「売れた数」、お客さんを1人集める広告費なら「新規の契約数」、1人ごとの備品や交通費なら「雇っている人数」。" />
            <NumField label="1つあたりの金額" unit="円" value={c.amount} onChange={(v) => onChange({ amount: v })} />
          </>
        )}
        <MonthField label="いつから" value={c.start} onChange={(v) => v && onChange({ start: v })} {...mf} />
      </div>
      <Collapse>
        <div className="gd-grid">
          <MonthField label="いつまで" value={c.end} emptyLabel="ずっと" onChange={(v) => onChange({ end: v })} {...mf} />
          {c.kind !== 'ratio' && <NumField label="伸び" unit="%/年" min={-100} value={c.growth} onChange={(v) => onChange({ growth: v })} help="1年ごとに、この割合で増やします。" />}
        </div>
      </Collapse>
    </>
  )
}

function InvestmentFields({ v, mf, onChange }: { v: Investment; mf: MF; onChange: (x: Partial<Investment>) => void }) {
  return (
    <div className="gd-grid">
      <TextField label="名前" value={v.name} onChange={(x) => onChange({ name: x })} />
      <NumField label="金額" unit="円" value={v.amount} onChange={(x) => onChange({ amount: x })} />
      <MonthField label="払う月" value={v.month} onChange={(x) => x && onChange({ month: x })} {...mf} help="開始前の月を選ぶと、1か月目に払う計算になります。" />
      <NumField label="耐用年数" unit="年" value={v.usefulLife} max={50} onChange={(x) => onChange({ usefulLife: x })}
        help="何年使うものか。利益の計算では、金額をこの年数に分けて少しずつ費用にします（減価償却）。0にすると払った月に全額を費用にします。目安: 内装10〜15年、厨房機器・車5〜6年、パソコン4年。"
        note={v.usefulLife > 0 ? `月${yen(v.amount / v.usefulLife / 12)}ずつ費用に` : 'その月に全額を費用に'} />
    </div>
  )
}

function LoanFields({ l, mf, onChange }: { l: Loan; mf: MF; onChange: (x: Partial<Loan>) => void }) {
  const r = l.rate / 100 / 12
  const n = Math.max(1, Math.round(l.years * 12))
  const pay = r > 0 ? (l.amount * r) / (1 - Math.pow(1 + r, -n)) : l.amount / n
  return (
    <>
      <div className="gd-grid">
        <TextField label="名前" value={l.name} onChange={(x) => onChange({ name: x })} />
        <NumField label="借りる額" unit="円" value={l.amount} onChange={(x) => onChange({ amount: x })} />
        <MonthField label="借りる月" value={l.month} onChange={(x) => x && onChange({ month: x })} {...mf} />
        <NumField label="年利" unit="%" value={l.rate} max={30} onChange={(x) => onChange({ rate: x })} />
        <NumField label="返済期間" unit="年" value={l.years} max={40} onChange={(x) => onChange({ years: Math.max(0.5, x) })} />
        <NumField label="据置" unit="か月" decimals={0} max={60} value={l.graceMonths} onChange={(x) => onChange({ graceMonths: x })} help="借りてから返済が始まるまでの月数。この間は利息だけ払います。" />
      </div>
      <div className="gd-readout">毎月の返済 <b>{yen(pay)}</b>（元利均等）</div>
    </>
  )
}

function InjectionFields({ j, mf, onChange }: { j: Injection; mf: MF; onChange: (x: Partial<Injection>) => void }) {
  return (
    <>
      <div className="gd-grid">
        <TextField label="名前" value={j.name} onChange={(x) => onChange({ name: x })} />
        <NumField label="金額" unit="円" value={j.amount} onChange={(x) => onChange({ amount: x })} />
        <MonthField label="入る月" value={j.month} onChange={(x) => x && onChange({ month: x })} {...mf} />
      </div>
      <div style={{ marginTop: 12 }}>
        <Choice value={j.kind} onChange={(v) => onChange({ kind: v })} options={[
          { value: 'equity', label: '出資・自己資金', desc: '利益にはならない' },
          { value: 'subsidy', label: '補助金・助成金', desc: '利益になる（返さない）' },
        ]} />
      </div>
    </>
  )
}
