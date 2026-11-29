import type { CostItem, Injection, Investment, Loan, Plan, RevenueStream, StaffRole } from '../model/types'
import type { SimResult } from '../model/engine'
import { ENTITY_DEFAULTS, newCost, newInjection, newInvestment, newLoan, newRevenue, newStaff, shiftPlanStart } from '../model/defaults'
import { yen, pct } from '../model/format'
import { Card, Choice, Collapse, Help, Item, MonthField, NumField, SelectField, TextField } from './fields'

type SetPlan = (f: (p: Plan) => Plan) => void

function patchList<K extends 'revenues' | 'staff' | 'costs' | 'investments' | 'loans' | 'injections'>(set: SetPlan, key: K) {
  type T = Plan[K][number]
  return {
    update: (id: string, patch: Partial<T>) => set((p) => ({ ...p, [key]: (p[key] as T[]).map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
    remove: (id: string) => set((p) => ({ ...p, [key]: (p[key] as T[]).filter((x) => x.id !== id) })),
    add: (item: T) => set((p) => ({ ...p, [key]: [...(p[key] as T[]), item] })),
  }
}

const MONTHS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']

export function InputView({ plan, res, set }: { plan: Plan; res: SimResult; set: SetPlan }) {
  const S = plan.startMonth
  const Y = plan.years
  const y1 = res.years[0]
  const yl = res.years[res.years.length - 1]
  const mf = { planStart: S, years: Y }

  const rv = patchList(set, 'revenues')
  const st = patchList(set, 'staff')
  const co = patchList(set, 'costs')
  const iv = patchList(set, 'investments')
  const lo = patchList(set, 'loans')
  const ij = patchList(set, 'injections')

  return (
    <div className="gd-stack">
      {/* ---------------- 基本 ---------------- */}
      <Card title="事業のこと" id="sec-basic">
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
          <NumField label="最初の資金" unit="円" value={plan.initialCash} onChange={(v) => set((p) => ({ ...p, initialCash: v }))} help="始める時点で事業に使えるお金（自己資金・資本金）。借入や出資は下の「資金」で入れます。" />
        </div>
        <Collapse title="税金と入金のタイミング">
          <div className="gd-grid">
            <NumField label="税率" unit="%" value={plan.taxRate} max={70} onChange={(v) => set((p) => ({ ...p, taxRate: v }))} help="利益にかかる税金のざっくりした割合。法人は30%前後、個人事業は所得によって10〜40%程度。" />
            {plan.entity === 'corp' && <NumField label="均等割" unit="円/年" value={plan.minTax} onChange={(v) => set((p) => ({ ...p, minTax: v }))} help="赤字でもかかる税金（法人住民税の均等割）。小さな会社は年7万円程度。" />}
            <NumField label="入金の遅れ" unit="か月" decimals={0} max={6} value={plan.receivableMonths} onChange={(v) => set((p) => ({ ...p, receivableMonths: v }))} help="売上が立ってから、お金が入るまでの月数。月末締め翌月末払いなら1。現金商売なら0。" />
            <NumField label="支払いの遅れ" unit="か月" decimals={0} max={6} value={plan.payableMonths} onChange={(v) => set((p) => ({ ...p, payableMonths: v }))} help="仕入れ（原価）を買ってから、支払うまでの月数。" />
          </div>
        </Collapse>
      </Card>

      {/* ---------------- 売上 ---------------- */}
      <Card title="売上" desc="売上の柱ごとに、何がいくつ売れるかを入れます。" id="sec-revenue">
        {plan.revenues.map((r) => (
          <RevenueItem key={r.id} r={r} res={res} idx={plan.revenues.indexOf(r)} mf={mf} onChange={(x) => rv.update(r.id, x)} onRemove={() => rv.remove(r.id)} />
        ))}
        <div className="gd-add-row">
          <button type="button" className="gd-add" onClick={() => rv.add(newRevenue(S, 'unit'))}>＋ 単価×数量の売上</button>
          <button type="button" className="gd-add" onClick={() => rv.add(newRevenue(S, 'subscription'))}>＋ 月額課金の売上</button>
          <button type="button" className="gd-add" onClick={() => rv.add(newRevenue(S, 'fixed'))}>＋ 毎月決まった売上</button>
        </div>
        <SectionTotal title="売上のまとめ" figs={[
          ['1年目の売上', yen(y1.revenue), true],
          ['1年目の粗利', yen(y1.grossProfit)],
          ['粗利率', y1.revenue ? pct(y1.grossProfit / y1.revenue, 0) : '—'],
          [`${Y}年目の売上`, yen(yl.revenue)],
        ]} />
      </Card>

      {/* ---------------- 人件費 ---------------- */}
      <Card title="人件費" desc="給与を払う人を、役割ごとに入れます。個人事業の本人の取り分は入れません。" id="sec-staff">
        {plan.staff.map((s, i) => (
          <Item key={s.id} title={s.name} onRemove={() => st.remove(s.id)}>
            <StaffFields s={s} mf={mf} onChange={(x) => st.update(s.id, x)} />
            <div className="gd-readout">1年目の人件費 <b>{yen(y1.staffBy[i])}</b></div>
          </Item>
        ))}
        <button type="button" className="gd-add" onClick={() => st.add(newStaff(S, {}, plan.entity))}>＋ 人員を追加</button>
        {plan.staff.length > 0 && <SectionTotal title="人件費のまとめ" figs={[['1年目', yen(y1.staff), true], [`${Y}年目`, yen(yl.staff)], ['売上に対して', yl.revenue ? pct(yl.staff / yl.revenue, 0) : '—']]} />}
      </Card>

      {/* ---------------- 経費 ---------------- */}
      <Card title="経費" desc="家賃・広告費など、人件費と原価のほかにかかるお金。" id="sec-cost">
        {plan.costs.map((c, i) => (
          <Item key={c.id} title={c.name} onRemove={() => co.remove(c.id)}>
            <CostFields c={c} mf={mf} onChange={(x) => co.update(c.id, x)} />
            <div className="gd-readout">1年目 <b>{yen(y1.costBy[i])}</b></div>
          </Item>
        ))}
        <div className="gd-add-row">
          <button type="button" className="gd-add" onClick={() => co.add(newCost(S, 'fixed', { name: '経費' }))}>＋ 毎月の固定費</button>
          <button type="button" className="gd-add" onClick={() => co.add(newCost(S, 'ratio', { name: '売上に比例する経費' }))}>＋ 売上に比例する経費</button>
        </div>
        {plan.costs.length > 0 && <SectionTotal title="経費のまとめ" figs={[['1年目', yen(y1.costs), true], [`${Y}年目`, yen(yl.costs)]]} />}
      </Card>

      {/* ---------------- 投資 ---------------- */}
      <Card title="設備・開業の費用" desc="内装・機器・パソコン・開業準備など、まとまって出ていくお金。" id="sec-invest">
        {plan.investments.map((v) => (
          <Item key={v.id} title={v.name} onRemove={() => iv.remove(v.id)}>
            <InvestmentFields v={v} mf={mf} onChange={(x) => iv.update(v.id, x)} />
          </Item>
        ))}
        <button type="button" className="gd-add" onClick={() => iv.add(newInvestment(S))}>＋ 設備・開業の費用を追加</button>
      </Card>

      {/* ---------------- 資金 ---------------- */}
      <Card title="資金の調達" desc="借入・出資・補助金。" id="sec-fund">
        {plan.loans.map((l) => (
          <Item key={l.id} title={l.name} onRemove={() => lo.remove(l.id)}>
            <LoanFields l={l} mf={mf} onChange={(x) => lo.update(l.id, x)} />
          </Item>
        ))}
        {plan.injections.map((j) => (
          <Item key={j.id} title={j.name} onRemove={() => ij.remove(j.id)}>
            <InjectionFields j={j} mf={mf} onChange={(x) => ij.update(j.id, x)} />
          </Item>
        ))}
        <div className="gd-add-row">
          <button type="button" className="gd-add" onClick={() => lo.add(newLoan(S))}>＋ 借入</button>
          <button type="button" className="gd-add" onClick={() => ij.add(newInjection(S, { name: '出資', kind: 'equity' }))}>＋ 出資・自己資金の追加</button>
          <button type="button" className="gd-add" onClick={() => ij.add(newInjection(S, { name: '補助金', kind: 'subsidy', amount: 500000 }))}>＋ 補助金・助成金</button>
        </div>
      </Card>

      <Card title="前提・メモ" desc="数字の根拠や、確かめたいことを残しておく。">
        <textarea className="gd-textarea" value={plan.notes} placeholder="例: 客数は近隣の同業店の観察から。家賃は不動産屋の提示額。" onChange={(e) => set((p) => ({ ...p, notes: e.target.value }))} />
      </Card>
    </div>
  )
}

function SectionTotal({ title, figs }: { title: string; figs: [string, string, boolean?][] }) {
  return (
    <div className="gd-total">
      <div className="gd-total__title">{title}</div>
      <div className="gd-total__figs">
        {figs.map(([l, v, main]) => (
          <div key={l} className={`gd-total__fig${main ? ' is-main' : ''}`}><span>{l}</span><b>{v}</b></div>
        ))}
      </div>
    </div>
  )
}

type MF = { planStart: string; years: number }

function RevenueItem({ r, res, idx, mf, onChange, onRemove }: { r: RevenueStream; res: SimResult; idx: number; mf: MF; onChange: (x: Partial<RevenueStream>) => void; onRemove: () => void }) {
  const firstFull = res.months.find((m) => m.streams[idx]?.revenue > 0)
  const y1 = res.years[0].streamRevenue[idx]
  return (
    <Item title={r.name} onRemove={onRemove}>
      <div className="gd-grid">
        <TextField label="名前" value={r.name} onChange={(v) => onChange({ name: v })} />
        <MonthField label="売上が立つ月" value={r.start} onChange={(v) => v && onChange({ start: v })} {...mf} />
      </div>
      <div className="gd-sublabel" style={{ marginTop: 14 }}>売上の形</div>
      <Choice
        value={r.kind}
        onChange={(v) => onChange({ kind: v })}
        options={[
          { value: 'unit', label: '単価×数量' },
          { value: 'subscription', label: '月額×契約数' },
          { value: 'fixed', label: '毎月決まった額' },
        ]}
      />
      <div className="gd-grid" style={{ marginTop: 14 }}>
        {r.kind === 'unit' && (
          <>
            <NumField label="単価" unit="円" value={r.price} onChange={(v) => onChange({ price: v })} help="1つ（1人・1件）あたりの金額。税抜。" />
            <NumField label="月の数量" unit="/月" value={r.quantity} onChange={(v) => onChange({ quantity: v })} help="1か月に売れる数・来るお客さんの数・受ける案件の数。" />
          </>
        )}
        {r.kind === 'subscription' && (
          <>
            <NumField label="月額" unit="円" value={r.price} onChange={(v) => onChange({ price: v })} help="1契約あたりの毎月の金額。税抜。" />
            <NumField label="最初の契約数" unit="件" value={r.customers0} onChange={(v) => onChange({ customers0: v })} help="始める時点ですでにある契約の数。" />
            <NumField label="月の新規" unit="件" value={r.newCustomers} onChange={(v) => onChange({ newCustomers: v })} help="1か月に増える新しい契約の数。" />
            <NumField label="解約率" unit="%/月" value={r.churnRate} max={100} onChange={(v) => onChange({ churnRate: v })} help="毎月、契約のうち何%がやめるか。3%なら、1年でおよそ3分の1が入れ替わります。" />
          </>
        )}
        {r.kind === 'fixed' && <NumField label="毎月の金額" unit="円" value={r.amount} onChange={(v) => onChange({ amount: v })} help="顧問料・賃料収入など、毎月ほぼ決まって入る売上。" />}
        <NumField label="原価率" unit="%" value={r.cogsRate} max={100} onChange={(v) => onChange({ cogsRate: v })} help="売上のうち、仕入れ・材料・外注など、売れた分だけかかるお金の割合。飲食は30%前後、物販は40〜60%、サービスは0〜20%が多い。" />
      </div>
      <Collapse title="伸び方・季節の波">
        <div className="gd-grid">
          <NumField label={r.kind === 'fixed' ? '金額の伸び' : '単価の伸び'} unit="%/年" min={-100} value={r.kind === 'fixed' ? r.amountGrowth : r.priceGrowth} onChange={(v) => onChange(r.kind === 'fixed' ? { amountGrowth: v } : { priceGrowth: v })} help="1年ごとに、この割合で増やします（値上げなど）。マイナスも入れられます。" />
          {r.kind === 'unit' && <NumField label="数量の伸び" unit="%/年" min={-100} value={r.quantityGrowth} onChange={(v) => onChange({ quantityGrowth: v })} help="1年ごとに、数量をこの割合で増やします。" />}
          {r.kind === 'subscription' && <NumField label="新規の伸び" unit="%/年" min={-100} value={r.newCustomersGrowth} onChange={(v) => onChange({ newCustomersGrowth: v })} help="1年ごとに、月の新規契約数をこの割合で増やします。" />}
          {r.kind !== 'subscription' && <NumField label="立ち上がり" unit="か月" decimals={0} max={60} value={r.rampMonths} onChange={(v) => onChange({ rampMonths: v })} help="お店の認知が広がるまでなど、売上が100%になるまでの月数。この間は0から直線的に増えます。" />}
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
      <div className="gd-readout">
        {firstFull ? <>1年目の売上 <b>{yen(y1)}</b></> : <>計画の期間中に売上が立ちません</>}
        {r.kind === 'subscription' && <span>・1年目の終わりの契約数 <b>{Math.round(res.years[0].endCustomers[idx]).toLocaleString('ja-JP')}件</b></span>}
      </div>
    </Item>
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
      <div className="gd-grid">
        <TextField label="名前" value={c.name} onChange={(v) => onChange({ name: v })} />
        {c.kind === 'fixed'
          ? <NumField label="毎月の金額" unit="円" value={c.amount} onChange={(v) => onChange({ amount: v })} />
          : <NumField label="売上の" unit="%" value={c.ratio} max={100} onChange={(v) => onChange({ ratio: v })} help="売上に対して何%かかるか。広告費・決済手数料・送料・ロイヤリティなど。" />}
        <MonthField label="いつから" value={c.start} onChange={(v) => v && onChange({ start: v })} {...mf} />
      </div>
      <div style={{ marginTop: 12 }}>
        <Choice value={c.kind} onChange={(v) => onChange({ kind: v })} options={[{ value: 'fixed', label: '毎月の固定費' }, { value: 'ratio', label: '売上に比例' }]} />
      </div>
      <Collapse>
        <div className="gd-grid">
          <MonthField label="いつまで" value={c.end} emptyLabel="ずっと" onChange={(v) => onChange({ end: v })} {...mf} />
          {c.kind === 'fixed' && <NumField label="伸び" unit="%/年" min={-100} value={c.growth} onChange={(v) => onChange({ growth: v })} help="1年ごとに、この割合で増やします。" />}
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
