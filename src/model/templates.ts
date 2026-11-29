/**
 * ひな形。「何を変数にすればいいか」がわからない人のための出発点。
 * 数字はあくまで例。業種の平均値ではない。
 */
import type { Plan } from './types'
import { addMonths } from './month'
import { blankPlan, newCost, newInjection, newInvestment, newFactor, newLoan, newRevenue, newStaff } from './defaults'

export interface Template {
  key: string
  title: string
  desc: string
  /** この業種で効きやすい変数（入力画面で目立たせる説明に使う） */
  levers: string
  build: (start: string) => Plan
}

export const TEMPLATES: Template[] = [
  {
    key: 'cafe',
    title: '飲食店・カフェ',
    desc: '客単価 × 客数。原価率と家賃が鍵。',
    levers: '客単価・客数・原価率・家賃・人件費',
    build: (S) => {
      const at = (n: number) => addMonths(S, n)
      return blankPlan({
        startMonth: S, businessName: 'カフェ（20席）', description: '駅から徒歩5分の20席のカフェ。昼はランチ、午後はカフェ利用。',
        entity: 'corp', initialCash: 6000000,
        revenues: [
          newRevenue(S, 'unit', {
            name: '店内飲食', price: 1100, quantity: 2000, rampMonths: 6, cogsRate: 32,
            factors: [newFactor('席数', 20, '席'), newFactor('1日の回転数', 4, '回', { growth: 3 }), newFactor('月の営業日数', 25, '日')],
          }),
          newRevenue(S, 'unit', { name: 'テイクアウト', price: 600, quantity: 500, rampMonths: 6, quantityGrowth: 5, cogsRate: 35 }),
        ],
        staff: [
          newStaff(S, { name: '店長', count: 1, monthlySalary: 280000, raise: 2 }),
          newStaff(S, { name: 'アルバイト', count: 5, monthlySalary: 110000, welfareRate: 5 }),
        ],
        costs: [
          newCost(S, 'fixed', { name: '家賃', amount: 300000 }),
          newCost(S, 'fixed', { name: '水道光熱費', amount: 120000 }),
          newCost(S, 'fixed', { name: '通信・消耗品など', amount: 60000 }),
          newCost(S, 'ratio', { name: '広告・販促', ratio: 3 }),
          newCost(S, 'ratio', { name: '決済手数料', ratio: 2 }),
        ],
        investments: [
          newInvestment(at(-1), { name: '内装工事', amount: 8000000, usefulLife: 10 }),
          newInvestment(at(-1), { name: '厨房機器', amount: 3000000, usefulLife: 5 }),
          newInvestment(at(-1), { name: '物件の保証金・開業準備', amount: 1500000, usefulLife: 0 }),
        ],
        loans: [newLoan(at(-1), { name: '創業融資', amount: 10000000, rate: 1.8, years: 7, graceMonths: 6 })],
      })
    },
  },
  {
    key: 'saas',
    title: 'SaaS・サブスク',
    desc: '月額 × 契約数。新規獲得と解約率が鍵。',
    levers: '月額・新規契約数・解約率・開発チームの人数',
    build: (S) => {
      const at = (n: number) => addMonths(S, n)
      return blankPlan({
        startMonth: S, businessName: '中小企業向けSaaS', description: '中小企業向けの業務管理SaaS。月額制。',
        entity: 'corp', initialCash: 10000000, receivableMonths: 1,
        revenues: [
          newRevenue(S, 'subscription', { name: '月額プラン', price: 9800, customers0: 0, newCustomers: 15, newCustomersGrowth: 40, churnRate: 2, cogsRate: 12 }),
          newRevenue(S, 'unit', { name: '初期導入費', price: 50000, quantity: 5, quantityGrowth: 30, cogsRate: 20 }),
        ],
        staff: [
          newStaff(S, { name: '代表（役員報酬）', count: 1, monthlySalary: 400000 }),
          newStaff(S, { name: 'エンジニア', count: 2, monthlySalary: 500000, raise: 3 }),
          newStaff(at(6), { name: 'カスタマーサクセス', count: 1, monthlySalary: 350000, raise: 3 }),
          newStaff(at(12), { name: '営業', count: 2, monthlySalary: 400000, raise: 3 }),
        ],
        costs: [
          newCost(S, 'fixed', { name: 'オフィス', amount: 200000 }),
          newCost(S, 'fixed', { name: 'ツール・SaaS利用料', amount: 100000, growth: 20 }),
          newCost(S, 'fixed', { name: '広告費', amount: 500000, growth: 30 }),
          newCost(S, 'ratio', { name: '決済手数料', ratio: 3.6 }),
        ],
        injections: [newInjection(at(3), { name: 'シード出資', kind: 'equity', amount: 30000000 })],
      })
    },
  },
  {
    key: 'freelance',
    title: '受託・コンサル（個人）',
    desc: '案件単価 × 件数。稼働の上限が鍵。',
    levers: '案件単価・月の件数・経費',
    build: (S) =>
      blankPlan({
        startMonth: S, businessName: 'フリーランスのデザイン・制作', description: 'Webサイト制作とデザインの受託。個人事業。',
        entity: 'sole', taxRate: 20, minTax: 0, initialCash: 1500000, receivableMonths: 1,
        revenues: [
          newRevenue(S, 'unit', { name: 'Web制作の案件', price: 600000, quantity: 1.2, rampMonths: 4, priceGrowth: 5, cogsRate: 10 }),
          newRevenue(S, 'subscription', { name: '保守・運用の月額', price: 30000, customers0: 2, newCustomers: 0.5, churnRate: 2, cogsRate: 0 }),
        ],
        costs: [
          newCost(S, 'fixed', { name: 'コワーキング', amount: 20000 }),
          newCost(S, 'fixed', { name: 'ソフト・通信費', amount: 25000 }),
          newCost(S, 'fixed', { name: '国民健康保険・年金', amount: 45000 }),
          newCost(S, 'ratio', { name: '営業・紹介手数料', ratio: 5 }),
        ],
        investments: [newInvestment(S, { name: 'パソコン・機材', amount: 400000, usefulLife: 4 })],
      }),
  },
  {
    key: 'ec',
    title: 'EC・物販',
    desc: '客単価 × 注文数。原価率と広告費率が鍵。',
    levers: '客単価・注文数の伸び・原価率・広告費率・送料',
    build: (S) =>
      blankPlan({
        startMonth: S, businessName: 'オリジナル雑貨のネットショップ', description: '自社サイトとモールで販売するオリジナル雑貨。',
        entity: 'corp', initialCash: 4000000, payableMonths: 1, receivableMonths: 1,
        revenues: [newRevenue(S, 'unit', { name: 'ネット販売', price: 4500, quantity: 400, quantityGrowth: 50, rampMonths: 3, cogsRate: 40, seasonality: [90, 80, 95, 95, 100, 95, 105, 100, 95, 100, 115, 140] })],
        staff: [newStaff(S, { name: '代表（役員報酬）', count: 1, monthlySalary: 300000 }), newStaff(S, { name: '発送スタッフ', count: 1, monthlySalary: 120000, welfareRate: 5 })],
        costs: [
          newCost(S, 'ratio', { name: '送料・梱包', ratio: 12 }),
          newCost(S, 'ratio', { name: '広告費', ratio: 15 }),
          newCost(S, 'ratio', { name: 'モール・決済手数料', ratio: 8 }),
          newCost(S, 'fixed', { name: '倉庫・事務所', amount: 100000 }),
          newCost(S, 'fixed', { name: 'システム利用料', amount: 30000 }),
        ],
        investments: [newInvestment(S, { name: '初回の在庫・撮影・サイト制作', amount: 2000000, usefulLife: 0 })],
      }),
  },
  {
    key: 'school',
    title: '教室・サロン',
    desc: '月謝 × 会員数。退会率と講師の数が鍵。',
    levers: '月謝・入会数・退会率・家賃',
    build: (S) =>
      blankPlan({
        startMonth: S, businessName: '子ども向けプログラミング教室', description: '小中学生向けの通塾型プログラミング教室。',
        entity: 'sole', taxRate: 20, minTax: 0, initialCash: 3000000,
        revenues: [
          newRevenue(S, 'subscription', { name: '月謝', price: 14000, customers0: 10, newCustomers: 6, churnRate: 3, cogsRate: 5 }),
          newRevenue(S, 'unit', { name: '入会金', price: 10000, quantity: 6, cogsRate: 0 }),
          newRevenue(S, 'unit', { name: '体験会', price: 2000, quantity: 15, cogsRate: 10 }),
        ],
        staff: [newStaff(S, { name: 'パート講師', count: 2, monthlySalary: 90000, welfareRate: 0 })],
        costs: [
          newCost(S, 'fixed', { name: '家賃', amount: 150000 }),
          newCost(S, 'fixed', { name: '水道光熱・通信', amount: 30000 }),
          newCost(S, 'fixed', { name: 'チラシ・Web広告', amount: 60000 }),
        ],
        investments: [newInvestment(S, { name: '内装・PC・教材', amount: 2500000, usefulLife: 5 })],
        injections: [newInjection(addMonths(S, 6), { name: '小規模事業者持続化補助金', kind: 'subsidy', amount: 500000 })],
      }),
  },
  {
    key: 'blank',
    title: '白紙から',
    desc: '売上1つ・経費1つから始める。',
    levers: '',
    build: (S) => blankPlan({ startMonth: S }),
  },
]
