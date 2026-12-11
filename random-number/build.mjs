/* 乱数ジェネくん — 静的サイトビルダー（Node標準モジュールのみ・依存ゼロ）
 * 使い方: node build.mjs
 * src/templates + src/locales + src/css + src/js + public → dist/random-number/
 * 核心4言語(ja/en/zh-cn/zh-tw)を独立URLで生成。他言語は端末側で切替。
 * 配置先: https://tools007.com/random-number/ （サブパス運用のため BASE 接頭辞を全URLへ付与）
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, copyFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');
const PUBLIC = join(ROOT, 'public');
const SITE = 'https://tools007.com';
const BASE = '/random-number';
const OUT = join(DIST, BASE.replace(/^\//, ''));   /* dist/random-number */

/* 言語定義：dir=出力ディレクトリ, htmlLang, hreflang, urlPrefix */
const LOCALES = [
  { code: 'ja',    dir: '',          htmlLang: 'ja-JP', prefix: '',        label: 'ja-JP' },
  { code: 'en',    dir: 'en',        htmlLang: 'en-US', prefix: '/en',     label: 'en-US' },
  { code: 'zh-cn', dir: 'zh-cn',     htmlLang: 'zh-CN', prefix: '/zh-cn',  label: 'zh-CN' },
  { code: 'zh-tw', dir: 'zh-tw',     htmlLang: 'zh-TW', prefix: '/zh-tw',  label: 'zh-TW' },
  { code: 'hi',    dir: 'hi',        htmlLang: 'hi-IN', prefix: '/hi',     label: 'hi-IN' },
  { code: 'id',    dir: 'id',        htmlLang: 'id-ID', prefix: '/id',     label: 'id-ID' },
  { code: 'pt-br', dir: 'pt-br',     htmlLang: 'pt-BR', prefix: '/pt-br',  label: 'pt-BR' },
  { code: 'es',    dir: 'es',        htmlLang: 'es-MX', prefix: '/es',     label: 'es-MX' },
  { code: 'ar',    dir: 'ar',        htmlLang: 'ar-EG', prefix: '/ar',     label: 'ar-EG', rtl: true },
  { code: 'vi',    dir: 'vi',        htmlLang: 'vi-VN', prefix: '/vi',     label: 'vi-VN' },
  { code: 'de',    dir: 'de',        htmlLang: 'de-DE', prefix: '/de',     label: 'de-DE' },
  { code: 'fr',    dir: 'fr',        htmlLang: 'fr-FR', prefix: '/fr',     label: 'fr-FR' }
];

/* 隐私页只保留日/中/英；其余语言由 Worker 301 到英文隐私页 */
const PRIVACY_LOCALES = LOCALES.filter(l => ['ja', 'en', 'zh-cn', 'zh-tw'].includes(l.code));

const LAST_MOD = '2026-12-11';

function loadLocale(code) {
  return JSON.parse(readFileSync(join(SRC, 'locales', `${code}.json`), 'utf8'));
}
function getPath(obj, path) {
  return path.split('.').reduce((a, k) => (a == null ? a : a[k]), obj);
}
function escapeAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

function pathsFor(loc) {
  return {
    home: BASE + loc.prefix + '/',
    privacy: BASE + loc.prefix + '/privacy/'
  };
}
function canonicalFor(loc, page) {
  const p = pathsFor(loc);
  return SITE + (page === 'home' ? p.home : p.privacy);
}
function hreflangBlock(page) {
  const list = page === 'privacy' ? PRIVACY_LOCALES : LOCALES;
  const lines = list.map(l => {
    const url = canonicalFor(l, page);
    return `<link rel="alternate" hreflang="${l.label}" href="${url}" />`;
  });
  if (page === 'home') {
    /* 英語圏は /en/ に集約（英国・ナイジェリアなど） */
    const en = LOCALES.find(l => l.code === 'en');
    lines.push(`<link rel="alternate" hreflang="en-GB" href="${canonicalFor(en, page)}" />`);
    lines.push(`<link rel="alternate" hreflang="en-NG" href="${canonicalFor(en, page)}" />`);
    /* スペイン語は /es/ を主入口にし、メキシコ以外も同じページへ */
    const es = LOCALES.find(l => l.code === 'es');
    lines.push(`<link rel="alternate" hreflang="es" href="${canonicalFor(es, page)}" />`);
  }
  /* 隐私页默认英文；功能页默认日文 */
  const fallback = page === 'privacy' ? LOCALES.find(l => l.code === 'en') : LOCALES[0];
  lines.push(`<link rel="alternate" hreflang="x-default" href="${canonicalFor(fallback, page)}" />`);
  return lines.join('\n');
}

function jsonLdHome(t, loc) {
  const url = canonicalFor(loc, 'home');
  const data = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: t.common.brand,
        url,
        applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any',
        inLanguage: loc.label,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'JPY' },
        description: t.home.meta_desc
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [{ '@type': 'ListItem', position: 1, name: t.common.nav_home, item: url }]
      }
    ]
  };
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2)}\n</script>`;
}
function jsonLdPrivacy(t, loc) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: t.privacy.meta_title,
    url: canonicalFor(loc, 'privacy'),
    inLanguage: loc.label,
    description: t.privacy.meta_desc
  };
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2)}\n</script>`;
}

function render(template, t, loc, page) {
  const paths = pathsFor(loc);
  let out = template;
  // {{t.a.b}}
  out = out.replace(/\{\{t\.([a-zA-Z0-9_.]+)\}\}/g, (_, key) => {
    const v = getPath(t, key);
    return v == null ? '' : String(v);
  });
  // {{paths.x}}
  out = out.replace(/\{\{paths\.([a-zA-Z0-9_]+)\}\}/g, (_, k) => paths[k] || BASE + '/');
  out = out.replace(/\{\{base\}\}/g, BASE);
  out = out.replace(/\{\{lang\}\}/g, loc.htmlLang);
  out = out.replace(/\{\{dir\}\}/g, loc.rtl ? 'rtl' : 'ltr');
  out = out.replace(/\{\{canonical\}\}/g, escapeAttr(canonicalFor(loc, page)));
  out = out.replace(/\{\{hreflang\}\}/g, hreflangBlock(page));
  out = out.replace(/\{\{jsonld\}\}/g, page === 'home' ? jsonLdHome(t, loc) : jsonLdPrivacy(t, loc));

  // ベースパスとロケール辞書をインライン注入（i18n.js が先に読む）
  const payload = JSON.stringify(t).replace(/</g, '\\u003c');
  const i18nTag = `<script src="${BASE}/js/i18n.js"></script>`;
  out = out.replace(
    i18nTag,
    `<script>window.__BASE__=${JSON.stringify(BASE)};window.__CORE__=${JSON.stringify(loc.code)};window.__LOCALE__=${payload};</script>\n${i18nTag}`
  );
  return out;
}

function mkdirp(p) { mkdirSync(p, { recursive: true }); }
function copyDir(from, to) {
  mkdirp(to);
  for (const f of readdirSync(from)) {
    const a = join(from, f), b = join(to, f);
    if (statSync(a).isDirectory()) copyDir(a, b);
    else copyFileSync(a, b);
  }
}

/* ---------- build ---------- */
if (existsSync(DIST)) rmSync(DIST, { recursive: true, force: true });
mkdirp(OUT);

const homeTpl = readFileSync(join(SRC, 'templates', 'home.html'), 'utf8');
const privacyTpl = readFileSync(join(SRC, 'templates', 'privacy.html'), 'utf8');

const written = [];
for (const loc of LOCALES) {
  const t = loadLocale(loc.code);
  const base = loc.dir ? join(OUT, loc.dir) : OUT;

  const homeOut = join(base, 'index.html');
  mkdirp(dirname(homeOut));
  writeFileSync(homeOut, render(homeTpl, t, loc, 'home'), 'utf8');
  written.push(homeOut);

  if (PRIVACY_LOCALES.includes(loc)) {
    const privOut = join(base, 'privacy', 'index.html');
    mkdirp(dirname(privOut));
    writeFileSync(privOut, render(privacyTpl, t, loc, 'privacy'), 'utf8');
    written.push(privOut);
  }
}

/* 静的アセット */
copyDir(join(SRC, 'css'), join(OUT, 'css'));
copyDir(join(SRC, 'js'), join(OUT, 'js'));

/* public（404 / translations.json / IndexNow key など） */
if (existsSync(PUBLIC)) copyDir(PUBLIC, OUT);

/* 404ページはサブパス接頭辞を付ける（テンプレート外の静的HTMLのため個別処理） */
const nf = join(OUT, '404.html');
if (existsSync(nf)) {
  writeFileSync(nf, readFileSync(nf, 'utf8').replace(/(href|src)="\/(css|js)\//g, `$1="${BASE}/$2/`), 'utf8');
}

/* sitemap：功能页12言語 + 隐私页4言語 */
const urls = [];
for (const loc of LOCALES) {
  urls.push({ loc: canonicalFor(loc, 'home'), priority: '1.0' });
}
for (const loc of PRIVACY_LOCALES) {
  urls.push({ loc: canonicalFor(loc, 'privacy'), priority: '0.4' });
}
const sitemap =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map(u => `  <url><loc>${u.loc}</loc><lastmod>${LAST_MOD}</lastmod><priority>${u.priority}</priority></url>`).join('\n') +
  '\n</urlset>\n';
writeFileSync(join(OUT, 'sitemap.xml'), sitemap, 'utf8');

/* ルート（tools007.com/）— ツール一覧のハブ。ツールを増やすときはここに追記 */
const hub = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>tools007 — 無料オンラインツール</title>
<meta name="description" content="登録不要で使える無料のオンラインツール集。" />
<link rel="canonical" href="${SITE}/" />
<style>
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Sans","Noto Sans JP",sans-serif;background:#f6f8fb;color:#1e293b;line-height:1.7}
.wrap{max-width:820px;margin:0 auto;padding:64px 20px}
h1{font-size:28px;margin:0 0 8px}
.lead{color:#64748b;margin:0 0 32px}
.grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}
a.card{display:block;padding:18px 20px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;text-decoration:none;color:inherit;transition:.15s}
a.card:hover{border-color:#2563eb;box-shadow:0 4px 14px rgba(37,99,235,.1)}
a.card strong{display:block;font-size:16px;margin-bottom:4px;color:#1e293b}
a.card span{font-size:13px;color:#64748b}
footer{margin-top:40px;font-size:12px;color:#94a3b8}
</style>
</head>
<body>
<main class="wrap">
  <h1>tools007</h1>
  <p class="lead">登録不要で使える無料のオンラインツール。</p>
  <div class="grid">
    <a class="card" href="${BASE}/"><strong>乱数ジェネくん</strong><span>乱数・数列・パスワードをブラウザ内で安全に生成</span></a>
    <a class="card" href="/password-gen/"><strong>パスワード生成</strong><span>安全なランダムパスワードをブラウザ内で生成（日/英/簡体/繁体）</span></a>
  </div>
  <footer>© tools007</footer>
</main>
</body>
</html>
`;
writeFileSync(join(DIST, 'index.html'), hub, 'utf8');

/* IndexNow: key 文件放到域名根路径（https://tools007.com/<key>.txt）。
 * Bing/Yandex 等校验时会请求这个 URL，内容必须是 key 本身。 */
const INDEXNOW_KEY = 'e0c60f22af654bd083544491519e71db';
writeFileSync(join(DIST, `${INDEXNOW_KEY}.txt`), INDEXNOW_KEY, 'utf8');

console.log(`build ok: ${written.length} pages, ${urls.length} sitemap urls → dist${BASE}/`);
written.forEach(f => console.log('  ' + f.replace(ROOT + '\\', '')));
