# CLAUDE.md

- 見た目は共通デザインシステム Generic Design（kono-taka/generic-design）を CDN の `@1` で読み込んで使う。色・余白・角丸は `--gd-*` トークンだけを使い、色コードを直接書かない。部品は `gd-*` クラスを使う。
- 他のプロダクトでも使えそうな部品が必要になったら、このリポジトリではなく generic-design に足す（version を上げて main に push すると自動でタグが付き、全プロダクトに反映される）。
- 方針: 無料・登録不要・外部送信なし。LLMなど従量課金APIは使わない。AI連携は「指示文をコピー → 答えのJSONを貼る」形のみ。
- 計算は `src/model/`（UIに依存しない）。式を変えたら `src/model/engine.test.ts` を更新し `npm test`。
- 文言: 専門用語には「?」の説明。絵文字は使わない。金額は「1,234万円」のように億・万で表示（`src/model/format.ts`）。
