/**
 * AI（ChatGPT・Claude・Gemini など）との連携。
 * このツールは AI の API を呼ばない（無料で運用し続けるため）。
 * 代わりに、ユーザーが自分の AI にこのプロンプトを渡し、返ってきた JSON を貼り付ける。
 * このツールが「型」になるので、AI の出力がぶれても、毎回同じ形で計算・比較できる。
 */
import type { Plan } from './types'
import { normalizePlan } from './defaults'
import { nextMonth } from './month'

export const SCHEMA_TEXT = `{
  "businessName": "事業の名前",
  "description": "事業のひとこと説明",
  "name": "シナリオ名（例: 標準 / 楽観 / 慎重）",
  "entity": "corp（法人） | sole（個人事業）",
  "startMonth": "YYYY-MM（計画の最初の月）",
  "years": 5,                      // 何年分（1〜10）
  "taxRate": 30,                   // 利益にかかる税率のざっくりした目安（%）。法人30・個人20程度
  "minTax": 70000,                 // 赤字でもかかる税金（円/年）。法人は均等割7万円、個人は0
  "initialCash": 3000000,          // 開始時点の手元資金（円）
  "receivableMonths": 0,           // 売上の入金が何か月遅れるか（0〜6）
  "payableMonths": 0,              // 仕入れの支払いが何か月遅れるか（0〜6）
  "revenues": [                    // 売上の柱。kind で形を選ぶ
    { "name": "店内飲食", "kind": "unit", "start": "YYYY-MM",
      "price": 1200,               // 単価（円）
      "quantity": 2600,            // 1か月に売れる数
      "priceGrowth": 0, "quantityGrowth": 5,   // 1年ごとの伸び（%）
      "rampMonths": 6,             // 立ち上がり期間（か月）。0なら初月から100%
      "cogsRate": 32,              // 原価率（%）
      "seasonality": [90,85,100,100,100,95,105,110,95,100,105,120], // 任意。1〜12月の倍率（100=ふつう）
      "factors": [                 // 任意。数量を掛け算に分ける。書いたら quantity ではなくこの積が1か月の数量になる
        { "name": "席数", "value": 20, "unit": "席", "growth": 0 },
        { "name": "1日の回転数", "value": 5, "unit": "回", "growth": 5 },   // growth = この数字の1年ごとの伸び（%）
        { "name": "月の営業日数", "value": 26, "unit": "日", "growth": 0 }
        // unit が "%" なら 100 で割って掛ける（来店率 3% → ×0.03）。"op": "div" を付けると割り算（広告費 ÷ 1人を集める費用）
      ],
      "capacity": 3120             // 任意。1か月にこなせる上限。超える分は売上にならない。0 か省略で上限なし
    },
    { "name": "月額プラン", "kind": "subscription", "start": "YYYY-MM",
      "price": 9800,               // 1契約の月額（円）
      "customers0": 0,             // 開始時点の契約数
      "newCustomers": 15,          // 1か月の新規契約数
      "newCustomersGrowth": 40,    // 新規契約数の1年ごとの伸び（%）
      "churnRate": 2,              // 解約率（%/月）
      "priceGrowth": 0, "cogsRate": 12 },   // subscription の factors は「1か月の新規契約数」を分ける。capacity は契約数の上限
    { "name": "顧問料", "kind": "fixed", "start": "YYYY-MM",
      "amount": 300000,            // 毎月の金額（円）
      "amountGrowth": 0, "rampMonths": 0, "cogsRate": 0 }
  ],
  "staff": [                       // 人件費。事業主本人に給与を払わない個人事業なら空でよい
    { "name": "店長", "count": 1, "monthlySalary": 280000, "raise": 2,  // 昇給率（%/年）
      "bonusMonths": 0,            // 賞与（年に何か月分）
      "welfareRate": 15,           // 会社負担の社会保険など（%）。法人の正社員は15前後、アルバイト0〜5、個人の本人0
      "start": "YYYY-MM", "end": null }  // end は辞める月。null ならずっと
  ],
  "costs": [                       // 経費。kind で形を選ぶ
    { "name": "家賃", "kind": "fixed", "amount": 300000, "growth": 0, "start": "YYYY-MM", "end": null },
    { "name": "広告費", "kind": "ratio", "ratio": 3, "start": "YYYY-MM" },  // 売上の何%か
    { "name": "配送料", "kind": "per", "amount": 600, "basis": "quantity", "growth": 0, "start": "YYYY-MM", "end": null }
    // per = 1つあたりの金額 × 数。basis: quantity（売れた数）| customers（契約数）| newCustomers（新規契約数）| headcount（人数）
  ],
  "investments": [                 // 設備投資・開業費など
    { "name": "内装工事", "amount": 8000000, "month": "YYYY-MM",
      "usefulLife": 10 }           // 耐用年数。0ならその月に全額費用
  ],
  "loans": [
    { "name": "創業融資", "amount": 10000000, "month": "YYYY-MM", "rate": 1.8, "years": 7, "graceMonths": 6 }
  ],
  "injections": [                  // 出資・補助金
    { "name": "シード出資", "kind": "equity", "amount": 30000000, "month": "YYYY-MM" },   // equity=利益にならない
    { "name": "持続化補助金", "kind": "subsidy", "amount": 500000, "month": "YYYY-MM" }   // subsidy=利益になる
  ],
  "targetProfit": 300000,          // 任意。毎月、手元に残したい額（円・税引前）。ツールがここから必要な売上と数を逆算する
  "notes": "前提・根拠・不確かな点のメモ"
}`

const RULES = `## このツールの計算ルール（前提として理解しておくこと）
- 金額はすべて円・税抜。率は % の数字（30 = 30%）。月は "YYYY-MM"。
- 売上 = 単価×数量（unit）／月額×契約数（subscription）／毎月の金額（fixed）。伸び率は1年ごとの階段状。
- 数量は factors があればその掛け算（割り算）で決まる。「なぜその数になるか」を説明できる分け方にする（席数×回転数×営業日、通行人×入店率、広告費÷獲得単価 など）。分けられないときは quantity だけでよい。
- capacity（上限）があれば、数量・契約数はそこで頭打ちになる。席数・稼働時間・人手で決まる上限があるなら入れる。
- 契約数 = 前月の契約数 −（前月 × 解約率）＋ 新規。
- 経費は fixed（毎月の金額）／ratio（売上の%）／per（1つあたりの金額 × 売れた数・契約数・新規契約数・人数）。
- 粗利 = 売上 − 原価（売上×原価率）。営業利益 = 粗利 − 人件費 − 経費 − 減価償却 − 一括の費用。
- 人件費 = 人数 × 月給 × (1 + 賞与月数/12) × (1 + 会社負担率)。
- 投資は買った月に資金が出ていき、利益には耐用年数で割って毎月費用にする。
- 借入は元利均等返済。据置期間は利息だけ。税金は年度末に (経常利益 − 繰越欠損) × 税率 + 均等割。`

/** 1から作るときのプロンプト（AIがヒアリングしてJSONを出す） */
export function buildInterviewPrompt(today = nextMonth()): string {
  return `あなたは中小企業・個人事業の事業計画づくりを手伝う、経験豊富な財務アドバイザーです。
私は「事業計画シミュレーター」という無料のWebツールを使っています。このツールに読み込める JSON を、私と対話しながら作ってください。

## 進め方
1. まず私の事業について、1回に2〜3問ずつ、やさしい言葉で質問してください（専門用語には短い説明を添える）。
   聞くこと: どんな事業か／誰に何をいくらで売るか／月にどれくらい売れそうか・どう伸びるか／原価や仕入れ／人を雇うか・給与／家賃などの毎月の経費／最初に必要な設備や開業費／手元資金・借入・出資・補助金／法人か個人か／いつ始めるか。
2. 私が「わからない」と答えた項目は、業種の一般的な目安を提案し、その根拠を一言で添えてください。勝手に決めずに、提案として確認してください。
3. 売上を「単価 × 数量」「月額 × 契約数」などの式に分解し、何が利益を左右する変数かを私に説明してください。
4. 情報がそろったら、下の「JSONの形」どおりの JSON を、\`\`\`json のコードブロック1つで出してください。コメント（// 〜）は書かないでください。
5. JSON の後に、置いた前提のうち「確かめるべき不確かな数字」を3つ挙げてください。notes にも同じことを書いてください。

開始月の目安: ${today}（私の答えに合わせて変えてよい）

${RULES}

## JSONの形（// はこの説明のためのコメント。出力には含めない）
${SCHEMA_TEXT}

では、最初の質問をお願いします。`
}

/** 今のプランを見てもらうときのプロンプト */
export function buildReviewPrompt(plan: Plan): string {
  const { id: _id, updatedAt: _u, ...rest } = plan
  void _id; void _u
  return `あなたは中小企業・個人事業の事業計画を見てきた、経験豊富な財務アドバイザーです。
次の JSON は、私が「事業計画シミュレーター」というツールで作った事業計画です。

お願い:
1. 前提の中で、楽観的すぎる・悲観的すぎる・抜けている項目を、根拠とともに指摘してください（業種の一般的な目安と比べて）。
2. 利益や資金繰りを大きく左右しそうな変数を3つ挙げ、それぞれ何を確かめればよいか教えてください。
3. 指摘を反映した「慎重なシナリオ」の JSON を、同じ形で \`\`\`json のコードブロック1つで出してください。name は「慎重」にしてください。コメントは書かないでください。

${RULES}

## 私の事業計画（JSON）
\`\`\`json
${JSON.stringify(rest, null, 2)}
\`\`\``
}

/** AIの答え（文章まじり）から JSON を取り出して、プランにする */
export function parseAiAnswer(text: string): { plan: Plan | null; error?: string } {
  const src = text.trim()
  if (!src) return { plan: null, error: 'AIの答えを貼り付けてください。' }
  const candidates: string[] = []
  const fence = /```(?:json)?\s*([\s\S]*?)```/g
  let m: RegExpExecArray | null
  while ((m = fence.exec(src))) candidates.push(m[1])
  const first = src.indexOf('{')
  const last = src.lastIndexOf('}')
  if (first >= 0 && last > first) candidates.push(src.slice(first, last + 1))
  for (const c of candidates.reverse()) {
    const cleaned = c
      .replace(/\/\/[^\n"]*$/gm, '') // 行末のコメント
      .replace(/,\s*([}\]])/g, '$1') // 末尾のカンマ
    try {
      const o = JSON.parse(cleaned)
      if (o && typeof o === 'object' && (Array.isArray(o.revenues) || Array.isArray(o.costs))) {
        return { plan: normalizePlan(o) }
      }
    } catch {
      /* 次の候補へ */
    }
  }
  return { plan: null, error: 'JSONを読み取れませんでした。AIに「JSONだけをコードブロックで出して」と頼んでから、もう一度貼り付けてください。' }
}

/** 今のプランをそのまま JSON にする（保存・別ツール用） */
export function planToJson(plan: Plan): string {
  const { id: _id, updatedAt: _u, ...rest } = plan
  void _id; void _u
  return JSON.stringify(rest, null, 2)
}
