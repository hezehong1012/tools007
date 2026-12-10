/* password-gen — 静的サイトビルダー（Node 標準モジュールのみ・依存ゼロ）
 * 使い方: node build.mjs
 * src/templates + src/locales + src/css + src/js → dist/password-gen/
 * 核心4言語(ja/en/zh-cn/zh-tw)を独立URLで生成。
 * 配置先: https://tools007.com/password-gen/
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, copyFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');
const SITE = 'https://tools007.com';
const BASE = '/password-gen';
const OUT = join(DIST, BASE.replace(/^\//, ''));   /* dist/password-gen */

/* code=辞書ファイル名, dir=出力先, htmlLang, hreflang, prefix=URL接頭辞, label=言語名 */
const LOCALES = [
  { code: 'ja',    dir: '',      htmlLang: 'ja',    hreflang: 'ja',    prefix: '',       label: '日本語' },
  { code: 'en',    dir: 'en',    htmlLang: 'en',    hreflang: 'en',    prefix: '/en',    label: 'English' },
  { code: 'zh-cn', dir: 'zh-cn', htmlLang: 'zh-CN', hreflang: 'zh-CN', prefix: '/zh-cn', label: '简体中文' },
  { code: 'zh-tw', dir: 'zh-tw', htmlLang: 'zh-TW', hreflang: 'zh-TW', prefix: '/zh-tw', label: '繁體中文' }
];

const LAST_MOD = '2026-12-10';

function loadLocale(code) {
  return JSON.parse(readFileSync(join(SRC, 'locales', `${code}.json`), 'utf8'));
}
function getPath(obj, path) {
  return path.split('.').reduce((a, k) => (a == null ? a : a[k]), obj);
}
function escapeAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
function pathFor(loc) { return BASE + loc.prefix + '/'; }
function canonicalFor(loc) { return SITE + pathFor(loc); }

function hreflangBlock() {
  const lines = LOCALES.map(l => `<link rel="alternate" hreflang="${l.hreflang}" href="${canonicalFor(l)}" />`);
  lines.push(`<link rel="alternate" hreflang="x-default" href="${canonicalFor(LOCALES[0])}" />`);
  return lines.join('\n');
}

function langLinks(current) {
  return LOCALES.map(l => {
    const active = l.code === current ? ' class="current" aria-current="page"' : '';
    return `<a${active} href="${pathFor(l)}">${l.label}</a>`;
  }).join('\n      ');
}

function jsonLd(t, loc) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: t.common.brand,
    url: canonicalFor(loc),
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any',
    inLanguage: loc.hreflang,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'JPY' },
    description: t.home.meta_desc
  };
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2)}\n</script>`;
}

function render(template, t, loc) {
  let out = template;
  out = out.replace(/\{\{t\.([a-zA-Z0-9_.]+)\}\}/g, (_, key) => {
    const v = getPath(t, key);
    return v == null ? '' : String(v);
  });
  out = out.replace(/\{\{langlinks\}\}/g, langLinks(loc.code));
  out = out.replace(/\{\{lang\}\}/g, loc.htmlLang);
  out = out.replace(/\{\{base\}\}/g, BASE);
  out = out.replace(/\{\{site\}\}/g, SITE);
  out = out.replace(/\{\{canonical\}\}/g, escapeAttr(canonicalFor(loc)));
  out = out.replace(/\{\{hreflang\}\}/g, hreflangBlock());
  out = out.replace(/\{\{jsonld\}\}/g, jsonLd(t, loc));
  return out;
}

function mkdirp(p) { mkdirSync(p, { recursive: true }); }
function copyDir(from, to) {
  if (!existsSync(from)) return;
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

const tpl = readFileSync(join(SRC, 'templates', 'home.html'), 'utf8');
const written = [];
for (const loc of LOCALES) {
  const t = loadLocale(loc.code);
  const base = loc.dir ? join(OUT, loc.dir) : OUT;
  const outFile = join(base, 'index.html');
  mkdirp(dirname(outFile));
  writeFileSync(outFile, render(tpl, t, loc), 'utf8');
  written.push(outFile);
}

copyDir(join(SRC, 'css'), join(OUT, 'css'));
copyDir(join(SRC, 'js'), join(OUT, 'js'));

/* 404（Worker が 404 ステータスで返す用） */
const notFound = `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>404 — tools007</title><link rel="stylesheet" href="${BASE}/css/style.css"></head>
<body><main class="center"><h1>404</h1><p>ページが見つかりません / Page not found</p>
<p><a href="${BASE}/">tools007 — パスワード生成</a></p></main></body></html>\n`;
writeFileSync(join(OUT, '404.html'), notFound, 'utf8');

/* sitemap（核心4言語） */
const urls = LOCALES.map(l => ({ loc: canonicalFor(l), priority: '1.0' }));
const sitemap =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map(u => `  <url><loc>${u.loc}</loc><lastmod>${LAST_MOD}</lastmod><priority>${u.priority}</priority></url>`).join('\n') +
  '\n</urlset>\n';
writeFileSync(join(OUT, 'sitemap.xml'), sitemap, 'utf8');

console.log(`build ok: ${written.length} pages → dist${BASE}/`);
written.forEach(f => console.log('  ' + f.replace(ROOT + '\\', '')));
