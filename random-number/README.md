# 乱数ジェネくん — ja-ransu-generator

日本市場向けの乱数生成ツール。純静的（Cloudflare Pages）＋ Pages Functions（LLM / 翻訳のみ）。

## 構成

```
src/templates/    home.html / privacy.html（プレースホルダ {{t.xxx}}）
src/locales/      ja.json / en.json / zh-cn.json / zh-tw.json（収録4言語の全文言）
src/css/style.css
src/js/i18n.js    言語メニュー・長尾言語のクライアント翻訳
src/js/tool.js    生成ロジック（通常 / 進階 / LLM）
public/           静的ファイル（IndexNow キー、404.html）
functions/api/    llm.js / translate.js
dist/             ビルド成果物（デプロイ対象はここだけ）
_legacy/          旧8ページ構成のアーカイブ（デプロイ対象外）
```

## ビルドとデプロイ

```powershell
node build.mjs                                     # src → dist（8ページ + sitemap + 404）
node test-dom.js                                   # jsdom スモークテスト（27項目）
npx wrangler pages deploy dist --project-name ja-ransu-generator --branch main --commit-dirty=true
```

`dist/` は毎回作り直される。dist を直接編集しても次のビルドで消える。

## ルーティング

| 言語 | ツール | プライバシー |
|---|---|---|
| ja | `/` | `/privacy/` |
| en | `/en/` | `/en/privacy/` |
| zh-cn | `/zh-cn/` | `/zh-cn/privacy/` |
| zh-tw | `/zh-tw/` | `/zh-tw/privacy/` |

sitemap はこの 8 URL のみ。長尾 170 言語は右上の言語メニューから `/api/translate` でクライアント側翻訳（URL を作らない＝収録させない）。未知パスは `404.html` を 404 ステータスで返す。

## API

- `POST /api/llm` `{prompt}` → `{numbers:[...], note}`。Workers AI（llama-4-scout → mistral-small-3.1 → llama-3.3-70b の順に降格）。1〜100件。
- `POST /api/translate` `{to, from, texts[]}` → `{results:[...], engine}`。LLM 一括翻訳を優先、失敗時 m2m100、最終的に原文。最大40件・各220文字。

## 数値の上限

- 安全整数 2⁵³−1 = 9,007,199,254,740,991。超えたら打ち切り（等比・フィボナッチは自動停止して注記）。
- 数列の件数上限 100、通常生成の件数上限 10,000。

## 未完了

- カスタムドメイン `ja-ransu-generator.driflyn.com` は CNAME を `ja-ransu-generator.pages.dev` に手動変更する必要あり（既存の Vercel 向け CNAME が残っている）。
- GSC の所有権確認コードの差し込み、IndexNow 送信（`scripts/indexnow-submit.ps1`）はドメイン確定後。