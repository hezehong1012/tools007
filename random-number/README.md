# 乱数ジェネくん — tools007/random-number

日本市場向けの乱数生成ツール。純静的アセット ＋ Cloudflare Worker（LLM のみ）。
本番URL: `https://tools007.com/random-number/`

リポジトリは `tools007`（モノレポ）。このディレクトリがツール1つ分。

## 構成

```
src/templates/    home.html / privacy.html（プレースホルダ {{t.xxx}} / {{base}} / {{paths.x}}）
src/locales/      ja / en / zh-cn / zh-tw / hi / id / pt-br / es / ar / vi / de / fr（12言語）
src/css/style.css
src/js/i18n.js    言語メニュー・長尾言語のクライアント翻訳
src/js/tool.js    生成ロジック（通常 / 進階 / LLM）
public/           静的ファイル（404.html、translations.json、IndexNow キー）
worker/index.js   Worker本体（ルーティング / 404 / API）
worker/llm.js     POST /random-number/api/llm
build.mjs         src → dist/random-number（+ dist/index.html のツール一覧）
dist/             ビルド成果物（デプロイ対象）
_legacy/          旧8ページ構成のアーカイブ（デプロイ対象外）
```

## ビルドとデプロイ

```bash
node build.mjs        # src → dist/random-number/*（機能12 + 隐私4 = 16ページ + sitemap + 404 + ルートのハブ）
node test-dom.js      # jsdom スモークテスト（71項目）
npx wrangler deploy   # Worker「tools007」を tools007.com/* に反映
```

`dist/` は毎回作り直される。dist を直接編集しても次のビルドで消える。

## ルーティング（サブパス運用）

`BASE = /random-number`。`build.mjs` が全URL（css/js/api/translations/canonical）に接頭辞を付け、
`window.__BASE__` をページに注入する。`i18n.js` / `tool.js` はこの値を読んで組み立てる。

| 言語 | ツール | プライバシー |
|---|---|---|
| ja | `/random-number/` | `/random-number/privacy/` |
| en | `/random-number/en/` | `/random-number/en/privacy/` |
| zh-cn | `/random-number/zh-cn/` | `/random-number/zh-cn/privacy/` |
| zh-tw | `/random-number/zh-tw/` | `/random-number/zh-tw/privacy/` |
| hi | `/random-number/hi/` | 301 → `/random-number/en/privacy/` |
| id | `/random-number/id/` | 301 → `/random-number/en/privacy/` |
| pt-br | `/random-number/pt-br/` | 301 → `/random-number/en/privacy/` |
| es | `/random-number/es/` | 301 → `/random-number/en/privacy/` |
| ar | `/random-number/ar/` | 301 → `/random-number/en/privacy/` |
| vi | `/random-number/vi/` | 301 → `/random-number/en/privacy/` |
| de | `/random-number/de/` | 301 → `/random-number/en/privacy/` |
| fr | `/random-number/fr/` | 301 → `/random-number/en/privacy/` |

sitemap は `https://tools007.com/random-number/sitemap.xml`（機能12 + 隐私4 = 16 URL）。
機能ページは12言語で独立URLを持つ。その他の言語は右上の言語メニューから
`/random-number/translations.json` を読んで端末側翻訳する（URL を作らない）。
未知パスは `404.html` を 404 ステータスで返す。

### 多言語の追加

1. `scripts/merge-locales.py` で既存の `translations.json` と追加訳をマージし、`src/locales/<code>.json` を生成。
2. `build.mjs` の `LOCALES` に追加（`htmlLang` / hreflang / prefix を指定）。
3. `src/js/i18n.js` の `CORE` と `LANGS` に追加。
4. 隐私ページは増やさず、`worker/index.js` の `PRIVACY_REDIRECT` に追加して英語へ301。

RTL 言語は `LOCALES` の `rtl: true` を指定すると `dir="rtl"` が付与される。

## API

- `POST /random-number/api/llm` `{prompt}` → `{numbers:[...], note}`。OpenAI 互換ゲートウェイ経由、1〜100件。
  キーは Worker secret `LLM_TOOLS007_KEY`（`npx wrangler secret put LLM_TOOLS007_KEY`）。未設定時は 500 を返す。

## 数値の上限

- 安全整数 2⁵³−1 = 9,007,199,254,740,991。超えたら打ち切り（等比・フィボナッチは自動停止して注記）。
- 数列の件数上限 100、通常生成の件数上限 10,000。

## IndexNow

key は `e0c60f22af654bd083544491519e71db`。`build.mjs` が `dist/<key>.txt` を生成し、
`https://tools007.com/<key>.txt` で検証できる。URL 一覧は sitemap（16 URL）から作成し、
`www.bing.com/indexnow` と `api.indexnow.org/indexnow` の両方へ POST する。

## メモ

- 旧ドメイン `ja-ransu-generator.driflyn.com` は廃止予定。canonical / sitemap はすべて tools007.com 側。
- ツールを増やすときは `build.mjs` のルートハブ（tools007.com/ の一覧）にカードを追記する。
