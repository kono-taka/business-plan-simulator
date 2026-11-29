/**
 * 入力。1枚をスクロールしながら、わかるところだけ足していく。
 * 最初は空。「＋ 家賃」のように身近な名前を押すと、その行が増える。
 * 細かい設定は、それぞれの「くわしく」を開いたときだけ出る。
 */
import { useState, type ReactNode } from 'react'
import type { CostItem, Factor, Injection, Investment, Loan, Plan, RevenueStream, StaffRole } from '../model/types'
import { factorProduct, type SimResult } from '../model/engine'
import { ENTITY_DEFAULTS, newCost, newFactor, newInjection, newInvestment, newLoan, newRevenue, newStaff, shiftPlanStart } from '../model/defaults'
import { addMonths } from '../model/month'
import { yen } from '../model/format'
import { goal } from '../model/goal'
import { Choice, Collapse, Help, Item, MonthField, NumField, SelectField, TextField } from './fields'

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

/** 金額を「万円」で入れる欄（中では円で持つ） */
export function ManField({ label, value, onChange, help, note, unit = '万円' }: { label: string; value: number; onChange: (yen: number) => void; help?: ReactNode; note?: ReactNode; unit?: string }) {
  return <NumField label={label} unit={unit} decimals={1} value={value / 10000} onChange={(v) => onChange(Math.round(v * 10000))} help={help} note={note} />
}

/** まとまりの見出し（売上・かかるお金…） */
function Group({ id, title, sub, children }: { id: string; title: string; sub: string; children: ReactNode }) {
  return (
    <div className="in-group" id={id}>
      <h2 className="gd-group"><span className="gd-group__title">{title}</span><span className="gd-group__sub">{sub}</span></h2>
      {children}
    </div>
  )
}

function Section({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <section className="gd-card">
      <div className="gd-card__head"><div><h3 className="gd-card__title">{title}</h3>{desc && <p className="gd-card__desc">{desc}</p>}</div></div>
      <div className="gd-card__body gd-stack">{children}</div>
    </section>
  )
}

function Chips({ items }: { items: { label: string; onClick: () => void }[] }) {
  return (
    <div className="gd-add-row">
      {items.map((it) => <button key={it.label} type="button" className="gd-add" onClick={it.onClick}>＋ {it.label}</button>)}
    </div>
  )
}

/** 名前と金額だけの行（毎月の支払い・始めるときのお金） */
function Entry({ name, amount, unit, scale, onName, onAmount, onRemove }: { name: string; amount: number; unit: string; scale: number; onName: (v: string) => void; onAmount: (v: number) => void; onRemove: () => void }) {
  const [text, setText] = useState<string | null>(null)
  const shown = text ?? (amount ? String(Math.round((amount / scale) * 10) / 10) : '')
  return (
    <div className="gd-entry">
      <label className="gd-field"><span className="gd-input-wrap"><input className="gd-input" value={name} aria-label="項目" onChange={(e) => onName(e.target.value)} /></span></label>
      <label className="gd-field">
        <span className="gd-input-wrap">
          <input className="gd-input gd-input--num" inputMode="decimal" value={shown} aria-label={`${name}の金額`}
            onFocus={(e) => { setText(shown); const t = e.target; requestAnimationFrame(() => t.select()) }}
            onChange={(e) => { setText(e.target.value); const n = Number(e.target.value.replace(/[,，\s]/g, '').replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))); if (Number.isFinite(n)) onAmount(Math.max(0, n) * scale) }}
            onBlur={() => setText(null)} />
          <span className="gd-input-wrap__unit">{unit}</span>
        </span>
      </label>
      <button type="button" className="gd-btn gd-btn--sm gd-btn--danger" onClick={onRemove}>削除</button>
    </div>
  )
}

const FIXED_PRESETS = ['家賃', '水道・光熱費', '通信費', '広告・宣伝', 'リース料', '保険', '外注費', '消耗品', '交通費', '税理士など']
const START_PRESETS: { label: string; life: number }[] = [
  { label: '内装工事', life: 10 }, { label: '機械・設備', life: 5 }, { label: 'パソコン', life: 4 }, { label: '車', life: 6 },
  { label: '保証金・敷金', life: 0 }, { label: 'ホームページ', life: 0 }, { label: '開業の手続き', life: 0 }, { label: '最初の仕入れ', life: 0 },
]

export function InputView({ plan, res, set }: { plan: Plan; res: SimResult; set: SetPlan }) {
  const S = plan.startMonth
  const Y = plan.years
  const mf = { planStart: S, years: Y }
  const m12 = res.months[Math.min(11, res.months.length - 1)]
  const rv = patchList(set, 'revenues')
  const st = patchList(set, 'staff')
  const co = patchList(set, 'costs')
  const iv = patchList(set, 'investments')
  const lo = patchList(set, 'loans')
  const ij = patchList(set, 'injections')

  const fixed = plan.costs.filter((c) => c.kind === 'fixed')
  const other = plan.costs.filter((c) => c.kind !== 'fixed')
  const monthlyOut = m12.staff + plan.costs.reduce((a, c, i) => a + (c.kind === 'fixed' ? m12.costBy[i] : 0), 0)
  const startTotal = plan.investments.reduce((a, v) => a + v.amount, 0)
  const raised = plan.loans.reduce((a, l) => a + l.amount, 0) + plan.injections.reduce((a, j) => a + j.amount, 0)
  const before = addMonths(S, -1)
  const g = goal(plan, res)
  const cnt = (v: number) => (v < 10 ? Math.ceil(v * 10) / 10 : Math.ceil(v)).toLocaleString('ja-JP')

  return (
    <div className="in">
      <p className="in-intro"><b>わかる</b>ところだけ、<br /><b>わかる</b>程度に入れてください。</p>

      <Group id="in-goal" title="目標" sub="毎月いくら残したいか">
        <Section title="残したいお金" desc="先に決めておくと、いくつ売ればいいかが下に出ます">
          <div className="gd-grid">
            <ManField label="毎月、手元に残したい金額" unit="万円/月" value={plan.targetProfit ?? 0} onChange={(v) => set((p) => ({ ...p, targetProfit: v > 0 ? v : undefined }))}
              help="個人事業なら、自分の生活費に、税金と貯金の分を足した額が目安です。自分の給料を下の「人」に入れる場合は、それとは別に事業に残したい額を入れます。" />
          </div>
          {g && g.fixed > 0 && (
            <div className="gd-readout">
              残したい <b data-gd-live>{yen(g.target)}</b> ＋ 毎月かならず出ていくお金 <b data-gd-live>{yen(g.fixed)}</b> ＝ 月 <b data-gd-live>{yen(g.target + g.fixed)}</b> を、売上から仕入れを引いた残りでまかなう必要があります。
              {m12.depreciation > 0 && <span className="gd-small gd-muted">（出ていくお金には、始めるときのお金を使う年数で割った月{yen(m12.depreciation)}を含みます）</span>}
            </div>
          )}
        </Section>
      </Group>

      <Group id="in-sales" title="売上" sub="何を・いくらで・どれくらい売るか">
        <Section title="売るもの">
          {plan.revenues.map((r, i) => (
            <Item key={r.id} title={r.name} onRemove={() => rv.remove(r.id)}>
              <RevenueBasics r={r} onChange={(x) => rv.update(r.id, x)} />
              {m12.streams[i]?.revenue > 0 && <div className="gd-readout">軌道に乗ると 月 <b data-gd-live>{yen(m12.streams[i].revenue)}</b> の売上</div>}
              {(() => {
                const gs = g?.streams.find((x) => x.id === r.id)
                if (!g || !gs) return null
                const what = gs.unit === 'quantity' ? '月に' : '契約が'
                if (gs.need == null) return <div className="gd-callout gd-callout--warn">売るたびに手元に残るお金がないので、いくつ売っても目標に届きません。値段か仕入れを見直しましょう。</div>
                const short = gs.need - gs.now
                return (
                  <div className={`gd-callout ${short > 0.05 ? 'gd-callout--warn' : 'gd-callout--good'}`} aria-live="polite">
                    目標の月{yen(g.target)}を残すには、{what} <b data-gd-live>{cnt(gs.need)}</b> 必要です{gs.unit === 'quantity' && gs.need >= 30 ? `（1日あたり約${cnt(gs.need / 30)}）` : ''}。
                    {gs.now > 0 && (short > 0.05 ? <>いまの見込みは {cnt(gs.now)} なので、あと <b data-gd-live>{cnt(short)}</b> 足りません。</> : <>いまの見込みの {cnt(gs.now)} で届いています。</>)}
                  </div>
                )
              })()}
              <Collapse title="くわしく（始まる月・伸び・季節の波・上限・数を分けて考える）">
                <RevenueFields r={r} res={res} idx={i} mf={mf} onChange={(x) => rv.update(r.id, x)} />
              </Collapse>
            </Item>
          ))}
          <Chips items={[
            { label: '商品・サービスを売る', onClick: () => rv.add(newRevenue(S, 'unit', { name: '商品・サービス', price: 0, quantity: 0, cogsRate: 0, rampMonths: 0 })) },
            { label: '月額でもらう（会費・サブスク）', onClick: () => rv.add(newRevenue(S, 'subscription', { name: '月額の会費', price: 0, newCustomers: 0, churnRate: 0, cogsRate: 0 })) },
            { label: '毎月決まった額をもらう', onClick: () => rv.add(newRevenue(S, 'fixed', { name: '毎月の売上', amount: 0, cogsRate: 0 })) },
          ]} />
        </Section>
      </Group>

      <Group id="in-costs" title="かかるお金" sub="毎月の支払い・人・始めるときのお金">
        <Section title="毎月の支払い" desc="売れても売れなくても、毎月出ていくお金">
          {fixed.length > 0 && (
            <div className="gd-entries">
              <div className="gd-entries__head" aria-hidden="true"><span>項目</span><span>月額</span><span /></div>
              {fixed.map((c) => (
                <Entry key={c.id} name={c.name} amount={c.amount} unit="万円" scale={10000}
                  onName={(v) => co.update(c.id, { name: v })} onAmount={(v) => co.update(c.id, { amount: v })} onRemove={() => co.remove(c.id)} />
              ))}
            </div>
          )}
          <Chips items={[
            ...FIXED_PRESETS.filter((n) => !fixed.some((c) => c.name === n)).map((n) => ({ label: n, onClick: () => co.add(newCost(S, 'fixed', { name: n, amount: 0 })) })),
            { label: 'その他', onClick: () => co.add(newCost(S, 'fixed', { name: '', amount: 0 })) },
          ]} />
          {other.map((c) => (
            <Item key={c.id} title={c.name} onRemove={() => co.remove(c.id)}>
              <CostFields c={c} mf={mf} onChange={(x) => co.update(c.id, x)} />
            </Item>
          ))}
          <Collapse title="売れた分だけかかるお金を足す（手数料・送料など）">
            <Chips items={[
              { label: '売上の何%かかるもの（決済手数料など）', onClick: () => co.add(newCost(S, 'ratio', { name: '決済手数料', ratio: 3 })) },
              { label: '1つ売るごとにかかるもの（送料など）', onClick: () => co.add(newCost(S, 'per', { name: '送料', amount: 0, basis: 'quantity' })) },
            ]} />
          </Collapse>
          {fixed.length > 0 && (
            <Collapse title="いつから・いつまで・値上がりを設定">
              <div className="gd-stack">
                {fixed.map((c) => <Item key={c.id} title={c.name}><CostFields c={c} mf={mf} onChange={(x) => co.update(c.id, x)} /></Item>)}
              </div>
            </Collapse>
          )}
        </Section>

        <Section title="人" desc="自分ひとりなら、何も足さなくて大丈夫です">
          {plan.staff.map((s) => (
            <Item key={s.id} title={s.name} onRemove={() => st.remove(s.id)}>
              <StaffFields s={s} mf={mf} onChange={(x) => st.update(s.id, x)} />
            </Item>
          ))}
          <Chips items={[
            { label: '社員を雇う', onClick: () => st.add(newStaff(S, { name: '社員', count: 1, monthlySalary: 0 }, plan.entity)) },
            { label: 'アルバイト・パートを雇う', onClick: () => st.add(newStaff(S, { name: 'アルバイト', count: 1, monthlySalary: 0, welfareRate: 0 }, plan.entity)) },
            { label: '自分の給料（役員報酬）', onClick: () => st.add(newStaff(S, { name: '自分', count: 1, monthlySalary: 0 }, plan.entity)) },
          ]} />
          {monthlyOut > 0 && <div className="gd-readout">毎月かならず出ていくお金は、合わせて 月 <b data-gd-live>{yen(monthlyOut)}</b></div>}
        </Section>

        <Section title="始めるときのお金" desc="最初に1回だけ、まとめてかかるお金">
          {plan.investments.length > 0 && (
            <div className="gd-entries">
              <div className="gd-entries__head" aria-hidden="true"><span>項目</span><span>金額</span><span /></div>
              {plan.investments.map((v) => (
                <Entry key={v.id} name={v.name} amount={v.amount} unit="万円" scale={10000}
                  onName={(x) => iv.update(v.id, { name: x })} onAmount={(x) => iv.update(v.id, { amount: x })} onRemove={() => iv.remove(v.id)} />
              ))}
            </div>
          )}
          <Chips items={[
            ...START_PRESETS.filter((p) => !plan.investments.some((v) => v.name === p.label)).map((p) => ({ label: p.label, onClick: () => iv.add(newInvestment(before, { name: p.label, amount: 0, usefulLife: p.life })) })),
            { label: 'その他', onClick: () => iv.add(newInvestment(before, { name: '', amount: 0, usefulLife: 0 })) },
          ]} />
          {startTotal > 0 && <div className="gd-readout">始めるときのお金は、合わせて <b data-gd-live>{yen(startTotal)}</b></div>}
          {plan.investments.length > 0 && (
            <Collapse title="払う月・何年使うものかを設定">
              <div className="gd-stack">
                {plan.investments.map((v) => <Item key={v.id} title={v.name}><InvestmentFields v={v} mf={mf} onChange={(x) => iv.update(v.id, x)} /></Item>)}
              </div>
            </Collapse>
          )}
        </Section>
      </Group>

      <Group id="in-money" title="お金の用意" sub="手元のお金・借りる・出してもらう">
        <Section title="手元のお金">
          <div className="gd-grid">
            <ManField label="いま、事業に使えるお金" value={plan.initialCash} onChange={(v) => set((p) => ({ ...p, initialCash: v }))} />
          </div>
        </Section>
        <Section title="借りる・出してもらう" desc="足りない分をどう用意するか">
          {plan.loans.map((l) => (
            <Item key={l.id} title={l.name} onRemove={() => lo.remove(l.id)}><LoanFields l={l} mf={mf} onChange={(x) => lo.update(l.id, x)} /></Item>
          ))}
          {plan.injections.map((j) => (
            <Item key={j.id} title={j.name} onRemove={() => ij.remove(j.id)}><InjectionFields j={j} mf={mf} onChange={(x) => ij.update(j.id, x)} /></Item>
          ))}
          <Chips items={[
            { label: '銀行などから借りる', onClick: () => lo.add(newLoan(before, { name: '借入', amount: 0 })) },
            { label: '出資・自己資金を足す', onClick: () => ij.add(newInjection(S, { name: '出資', kind: 'equity', amount: 0 })) },
            { label: '補助金・助成金', onClick: () => ij.add(newInjection(S, { name: '補助金', kind: 'subsidy', amount: 0 })) },
          ]} />
          {(plan.initialCash > 0 || raised > 0 || startTotal > 0) && (
            <div className="gd-readout">
              用意できるお金 <b data-gd-live>{yen(plan.initialCash + raised)}</b> − 始めるときのお金 <b data-gd-live>{yen(startTotal)}</b> ＝ <b className={plan.initialCash + raised - startTotal < 0 ? 'gd-neg' : undefined} data-gd-live>{yen(plan.initialCash + raised - startTotal)}</b>
            </div>
          )}
        </Section>
      </Group>

      <Group id="in-base" title="前提" sub="ふだんは初期値のままでOK">
        <Section title="事業の基本">
          <div className="gd-grid gd-grid--wide">
            <TextField label="事業の名前" value={plan.businessName} onChange={(v) => set((p) => ({ ...p, businessName: v }))} />
          </div>
          <div>
            <div className="gd-sublabel">形態</div>
            <Choice
              value={plan.entity}
              options={[{ value: 'sole', label: '個人事業' }, { value: 'corp', label: '法人' }]}
              onChange={(v) => set((p) => ({ ...p, entity: v, taxRate: ENTITY_DEFAULTS[v].taxRate, minTax: ENTITY_DEFAULTS[v].minTax }))}
            />
          </div>
          <div className="gd-grid">
            <MonthField label="始める月" value={S} onChange={(v) => v && set((p) => shiftPlanStart(p, v))} planStart={S} years={Y} help="計画の1か月目。変えると、売上・人員などの月も同じだけずれます。" />
            <SelectField label="計画の長さ" value={Y} options={Array.from({ length: 10 }, (_, i) => ({ value: i + 1, label: `${i + 1}年` }))} onChange={(v) => set((p) => ({ ...p, years: v }))} />
          </div>
          <Collapse title="税金・入金の遅れ・メモ">
            <div className="gd-grid">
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
        </Section>
      </Group>
    </div>
  )
}

/** 売上の、いちばん基本の欄（値段・数・仕入れ） */
function RevenueBasics({ r, onChange }: { r: RevenueStream; onChange: (x: Partial<RevenueStream>) => void }) {
  const fs = r.factors ?? []
  const cogsYen = Math.round((r.price * r.cogsRate) / 100)
  // 値段を変えても「1つあたりの仕入れ（円）」は変えない → 原価率を計算し直す
  const setPrice = (v: number) => onChange({ price: v, cogsRate: v > 0 && r.price > 0 ? (r.price * r.cogsRate) / v : r.cogsRate })
  const setCogs = (v: number) => onChange({ cogsRate: r.price > 0 ? (v / r.price) * 100 : 0 })
  return (
    <div className="gd-grid">
      <TextField label="名前" value={r.name} onChange={(v) => onChange({ name: v })} />
      {r.kind === 'unit' && (
        <>
          <NumField label="1つ（1回）の値段" unit="円" decimals={0} value={r.price} onChange={setPrice} />
          {fs.length
            ? <div className="gd-field"><span className="gd-field__label">1か月に売れる数</span><div className="gd-readout" style={{ margin: 0 }}><b>{n1(factorProduct(fs))}</b>（{fs.map((f) => f.name).join(' × ')}）</div></div>
            : <NumField label="1か月に売れる数" value={r.quantity} onChange={(v) => onChange({ quantity: v })} help="軌道に乗ったときの、ふつうの1か月の数。見当がつかないときは、下の「くわしく」で「席数 × 回転数 × 営業日」のように分けて考えられます。" />}
          <NumField label="1つあたりの仕入れ・材料" unit="円" decimals={0} value={cogsYen} onChange={setCogs} help="売れた分だけかかるお金。なければ0。" note={r.price > 0 && cogsYen > 0 ? `値段の${Math.round(r.cogsRate)}%` : undefined} />
        </>
      )}
      {r.kind === 'subscription' && (
        <>
          <NumField label="1人（1契約）の月額" unit="円" decimals={0} value={r.price} onChange={setPrice} />
          {fs.length
            ? <div className="gd-field"><span className="gd-field__label">毎月の新しい契約</span><div className="gd-readout" style={{ margin: 0 }}><b>{n1(factorProduct(fs))}</b>（{fs.map((f) => f.name).join(' × ')}）</div></div>
            : <NumField label="毎月の新しい契約" unit="件" value={r.newCustomers} onChange={(v) => onChange({ newCustomers: v })} />}
          <NumField label="やめる割合" unit="%/月" value={r.churnRate} max={100} onChange={(v) => onChange({ churnRate: v })} help="100人いたら毎月何人やめるか。3人なら3%。" />
          <NumField label="1契約あたりにかかるお金" unit="円/月" decimals={0} value={cogsYen} onChange={setCogs} help="サーバー代・教材など、契約の数に合わせて増えるお金。なければ0。" />
        </>
      )}
      {r.kind === 'fixed' && <ManField label="毎月の金額" value={r.amount} onChange={(v) => onChange({ amount: v })} />}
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
        <ManField label="月給" value={s.monthlySalary} onChange={(v) => onChange({ monthlySalary: v })} help="1人あたりの額面の月給。" />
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
        {c.kind === 'fixed' && <ManField label="毎月の金額" value={c.amount} onChange={(v) => onChange({ amount: v })} />}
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
      <ManField label="金額" value={v.amount} onChange={(x) => onChange({ amount: x })} />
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
        <ManField label="借りる額" value={l.amount} onChange={(x) => onChange({ amount: x })} />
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
        <ManField label="金額" value={j.amount} onChange={(x) => onChange({ amount: x })} />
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
