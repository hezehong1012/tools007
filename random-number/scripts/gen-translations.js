/* 全長尾言語の翻訳を事前生成し、public/translations.json に書き出す。
 * 実行時の /api/translate 呼び出しを廃止するための一括生成スクリプト。
 * 進捗は scripts/_progress.json に随時保存する。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const API = 'https://ja-ransu-generator.pages.dev/api/translate';
const CHUNK = 30, CONCURRENCY = 4, RETRY = 2;

/* ja 辞書から UI キー（home + common）を抽出 */
const ja = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/locales/ja.json'), 'utf8'));
function flat(o, prefix, out) {
  Object.keys(o).forEach(k => {
    const key = prefix ? prefix + '.' + k : k;
    if (o[k] && typeof o[k] === 'object') flat(o[k], key, out);
    else out.push([key, String(o[k])]);
  });
}
const all = [];
flat(ja, '', all);
const keys = all.filter(([k]) => k.startsWith('home.') || k.startsWith('common.'));
const src = keys.map(([, v]) => v);

/* i18n.js の LANGS から長尾言語コードを取り出す */
const i18src = fs.readFileSync(path.join(ROOT, 'src/js/i18n.js'), 'utf8');
const langs = [];
const re = /\[\s*'([a-z-]+)'\s*,\s*'[^']*'(\s*,\s*1)?\s*\]/g;
let m;
while ((m = re.exec(i18src)) !== null) {
  const code = m[1], core = !!m[2];
  if (!core && code !== 'ja') langs.push(code);
}
console.log('keys:', keys.length, 'long-tail langs:', langs.length);

const progressPath = path.join(__dirname, '_progress.json');
let done = {};
try { done = JSON.parse(fs.readFileSync(progressPath), 'utf8'); } catch { done = {}; }

async function translateChunk(to, texts) {
  const body = JSON.stringify({ to, from: 'ja', texts });
  let last = null;
  for (let attempt = 0; attempt <= RETRY; attempt++) {
    try {
      const r = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      if (Array.isArray(data.results) && data.results.length === texts.length) return data.results;
      throw new Error('bad shape');
    } catch (e) {
      last = e;
      await new Promise(r => setTimeout(r, 1200 * (attempt + 1)));
    }
  }
  throw last;
}

async function buildLang(code) {
  const strings = {};
  for (let i = 0; i < src.length; i += CHUNK) {
    const chunkSrc = src.slice(i, i + CHUNK);
    const chunkKeys = keys.slice(i, i + CHUNK).map(([k]) => k);
    const results = await translateChunk(code, chunkSrc);
    chunkKeys.forEach((k, j) => { strings[k] = results[j] || chunkSrc[j]; });
  }
  return strings;
}

let idx = 0, finished = Object.keys(done).length;
async function worker() {
  while (idx < langs.length) {
    const code = langs[idx++];
    if (done[code]) continue;
    try {
      done[code] = await buildLang(code);
      finished++;
      if (finished % 10 === 0 || finished === langs.length) {
        fs.writeFileSync(progressPath, JSON.stringify(done), 'utf8');
      }
      process.stdout.write('\r' + finished + '/' + langs.length + '  last: ' + code + '   ');
    } catch (e) {
      console.log('\nFAILED ' + code + ': ' + e.message);
      idx = langs.length; // 止めて再実行で再開
    }
  }
}

(async () => {
  const workers = Array.from({ length: CONCURRENCY }, worker);
  await Promise.all(workers);
  const list = Object.keys(done).sort().map(code => ({ code, strings: done[code] }));
  if (list.length === langs.length) {
    const outPath = path.join(ROOT, 'public/translations.json');
    fs.writeFileSync(outPath, JSON.stringify(list), 'utf8');
    const size = fs.statSync(outPath).size;
    console.log('\nDONE ' + list.length + ' langs, ' + (size / 1024).toFixed(0) + ' KB -> public/translations.json');
  } else {
    console.log('\nINCOMPLETE ' + list.length + '/' + langs.length + ' — rerun to resume');
    process.exit(1);
  }
})();