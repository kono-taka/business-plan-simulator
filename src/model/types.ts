/**
 * 事業計画のデータ構造。
 * 金額はすべて「円・税抜」。率は「%」の数字（30 = 30%）。月は "YYYY-MM"。
 * この形は AI（LLM）に渡す JSON の形と同じ（src/model/ai.ts の説明文もこれに合わせる）。
 */

export type Ym = string

/** 売上の形 */
export type RevenueKind = 'unit' | 'subscription' | 'fixed'

/**
 * 数量を「名前のついた数字の掛け算」に分けたときの、1つの数字。
 * 例: 客数 = 席数(20席) × 1日の回転数(2.5回) × 営業日数(26日)
 */
export interface Factor {
  id: string
  name: string
  value: number
  /** 単位（席・回・日 など）。"%" のときは 100 で割って掛ける（60% → ×0.6） */
  unit: string
  /** この数字の伸び（%/年） */
  growth: number
  /** 掛けるか割るか。未設定は掛ける。例: 広告費 ÷ 1人を集める費用 */
  op?: 'mul' | 'div'
}

export interface RevenueStream {
  id: string
  name: string
  kind: RevenueKind
  /** 売上が立ち始める月 */
  start: Ym
  /** unit / subscription: 単価（subscription は1契約の月額） */
  price: number
  /** 単価の上がり方（%/年。毎年この割合で変わる） */
  priceGrowth: number
  /** unit: 1か月に売れる数 */
  quantity: number
  /** unit: 数量の伸び（%/年） */
  quantityGrowth: number
  /** unit / fixed: 立ち上がり期間（か月）。この間は0から直線的に増える */
  rampMonths: number
  /** subscription: 開始時点の契約数 */
  customers0: number
  /** subscription: 1か月に増える新規契約数 */
  newCustomers: number
  /** subscription: 新規契約数の伸び（%/年） */
  newCustomersGrowth: number
  /** subscription: 解約率（%/月） */
  churnRate: number
  /** fixed: 毎月の金額 */
  amount: number
  /** fixed: 金額の伸び（%/年） */
  amountGrowth: number
  /** 原価率（%）。売上に比例してかかる仕入れ・材料・外注など */
  cogsRate: number
  /** 季節の波（1月〜12月、100 = ふつう）。unit の数量・fixed の金額にかける。未設定は波なし */
  seasonality?: number[]
  /**
   * 数量の分解。あれば、unit は quantity の代わり、subscription は newCustomers の代わりに、この掛け算の結果を使う。
   * このとき quantityGrowth / newCustomersGrowth は使わず、各 Factor の growth を使う。
   */
  factors?: Factor[]
  /** 1か月にこなせる上限（unit: 数量、subscription: 契約数）。0・未設定は上限なし。超える分は売上にならない */
  capacity?: number
}

export interface StaffRole {
  id: string
  name: string
  count: number
  /** 1人あたり月給（額面） */
  monthlySalary: number
  /** 昇給率（%/年） */
  raise: number
  /** 賞与（年に何か月分） */
  bonusMonths: number
  /** 社会保険など会社負担の割合（% of 給与）。法人は15前後、個人の事業主本人は0 */
  welfareRate: number
  start: Ym
  /** 空 = ずっと */
  end?: Ym
}

export type CostKind = 'fixed' | 'ratio' | 'per'
/** per のとき、何に比例するか: 売れた数 / 契約数 / 新規の契約数 / 雇っている人数 */
export type CostBasis = 'quantity' | 'customers' | 'newCustomers' | 'headcount'

export interface CostItem {
  id: string
  name: string
  kind: CostKind
  /** fixed: 毎月の金額 / per: 1つ（1件・1人）あたりの金額 */
  amount: number
  /** fixed・per: 金額の伸び（%/年） */
  growth: number
  /** ratio: 売上に対する割合（%）。広告費・決済手数料・ロイヤリティなど */
  ratio: number
  /** per: 何に比例するか。送料（売れた数）・獲得費用（新規の契約数）・備品（人数）など */
  basis?: CostBasis
  start: Ym
  end?: Ym
}

export interface Investment {
  id: string
  name: string
  amount: number
  month: Ym
  /** 耐用年数。0 = その月に全額費用にする */
  usefulLife: number
}

export interface Loan {
  id: string
  name: string
  amount: number
  month: Ym
  /** 年利（%） */
  rate: number
  /** 返済期間（年。据置を含まない） */
  years: number
  /** 据置期間（か月）。この間は利息だけ払う */
  graceMonths: number
}

export type InjectionKind = 'equity' | 'subsidy'

export interface Injection {
  id: string
  name: string
  /** equity = 出資・自己資金の追加（利益にならない） / subsidy = 補助金・助成金（利益になる） */
  kind: InjectionKind
  amount: number
  month: Ym
}

export type Entity = 'corp' | 'sole'

export interface Plan {
  version: 1
  id: string
  /** プラン（シナリオ）の名前 */
  name: string
  /** 事業の名前・ひとこと説明 */
  businessName: string
  description: string
  entity: Entity
  /** 計画の最初の月（1期目の初月） */
  startMonth: Ym
  /** 何年分シミュレーションするか（1〜10） */
  years: number
  /** 税率（%）。利益にかかる税金のざっくりした割合 */
  taxRate: number
  /** 赤字でもかかる税金（円/年）。法人住民税の均等割など */
  minTax: number
  /** 事業を始める時点で手元にある資金 */
  initialCash: number
  /** 売上の入金が何か月遅れるか（売掛金のサイト） */
  receivableMonths: number
  /** 仕入れ（原価）の支払いが何か月遅れるか（買掛金のサイト） */
  payableMonths: number
  revenues: RevenueStream[]
  staff: StaffRole[]
  costs: CostItem[]
  investments: Investment[]
  loans: Loan[]
  injections: Injection[]
  /** 前提・メモ */
  notes: string
  /** 目標: 毎月、手元に残したい額（円。税金を払う前の利益）。逆算に使う。未設定・0は目標なし */
  targetProfit?: number
  /** 「質問で作る」で選んだ事業の種類（質問の言葉づかいに使う） */
  bizType?: string
  /** まだ目安のまま（仮）の数字。「質問で作る」の質問のキー（price / volume / cogs など） */
  tentative?: string[]
  updatedAt: number
}
