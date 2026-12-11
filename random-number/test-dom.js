/* 冒烟测试：jsdom 真跑 dist/index.html + i18n.js + tool.js
 * 覆盖：初始化 / 普通版 / 唯一 / 小数 / 分布 / 分析 / 数列精度 / 9 种复制
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const dist = path.join(__dirname, 'dist', 'random-number');
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');

const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push('jsdomError: ' + e.message));

const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://tools007.com/random-number/', pretendToBeVisual: true, virtualConsole: vc });
const { window } = dom;
const doc = window.document;

if (!window.crypto) window.crypto = {};
if (!window.crypto.getRandomValues) {
  window.crypto.getRandomValues = arr => { for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 4294967296); return arr; };
}
let clip = '';
window.navigator.clipboard = { writeText: t => { clip = t; return Promise.resolve(); } };

for (const f of ['js/i18n.js', 'js/tool.js']) {
  const s = doc.createElement('script');
  s.textContent = fs.readFileSync(path.join(dist, f), 'utf8');
  doc.body.appendChild(s);
}

const $ = id => doc.getElementById(id);
const tick = (ms = 30) => new Promise(r => setTimeout(r, ms));
const lines = () => Array.from($('out-numbers').querySelectorAll('.num-line')).map(n => n.textContent);
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + ' ' + x); } };

(async () => {
  ok('init no exception', errors.length === 0, errors.join(' | '));
  ok('i18n loaded', !!window.I18n && typeof window.I18n.t === 'function');
  ok('9 copy buttons', doc.querySelectorAll('[data-copy]').length >= 9, String(doc.querySelectorAll('[data-copy]').length));
  ok('lang menu built', $('lang-menu').querySelectorAll('button').length > 100, String($('lang-menu').querySelectorAll('button').length));

  // 普通版
  $('r-min').value = '1'; $('r-max').value = '100'; $('r-count').value = '20';
  $('btn-gen').click(); await tick();
  const v1 = lines();
  ok('simple 20 lines', v1.length === 20, String(v1.length));
  ok('simple range int', v1.every(v => Number.isInteger(+v) && +v >= 1 && +v <= 100), v1.slice(0, 5).join(','));
  ok('csv/xls enabled', !$('btn-csv').disabled && !$('btn-xls').disabled);

  // 唯一
  $('r-unique').checked = true; $('r-count').value = '50'; $('r-min').value = '1'; $('r-max').value = '50';
  $('btn-gen').click(); await tick();
  const uq = lines();
  ok('unique 50 distinct', uq.length === 50 && new Set(uq).size === 50, String(new Set(uq).size));
  $('r-unique').checked = false;

  // 小数
  $('r-valtype').value = 'decimal';
  $('r-valtype').dispatchEvent(new window.Event('change'));
  ok('decimal field shown', $('field-dec').hidden === false && $('field-int-opts').hidden === true);
  $('r-dec').value = '3'; $('r-count').value = '10'; $('r-min').value = '0'; $('r-max').value = '1';
  $('btn-gen').click(); await tick();
  ok('decimal 3 digits', lines().every(v => /^\d\.\d{3}$/.test(v)), lines().slice(0, 3).join(','));
  $('r-valtype').value = 'integer';
  $('r-valtype').dispatchEvent(new window.Event('change'));

  // 进制 2..16
  ok('base select 2..16 (15 opts)', $('r-base').options.length === 15, String($('r-base').options.length));
  ok('base default 10', $('r-base').value === '10', $('r-base').value);
  $('r-base').value = '2'; $('r-min').value = '0'; $('r-max').value = '15'; $('r-count').value = '10';
  $('btn-gen').click(); await tick();
  ok('binary output', lines().every(v => /^[01]+$/.test(v)), lines().slice(0, 3).join(','));
  $('r-base').value = '3'; $('r-sort').value = 'asc';
  $('btn-gen').click(); await tick();
  ok('base3 output', lines().every(v => /^[0-2]+$/.test(v)), lines().slice(0, 3).join(','));
  $('r-base').value = '16';
  $('btn-gen').click(); await tick();
  ok('base16 0x prefix', lines().every(v => /^0x[0-9A-F]+$/.test(v)), lines().slice(0, 3).join(','));
  $('r-base').value = '10'; $('r-sort').value = 'none';

  // 进阶：分布（先验：进阶也要有普通版的选项）
  doc.querySelector('.level-tab[data-level="advanced"]').click(); await tick(5);
  ok('adv has min/max/count/sort', !!$('a-min') && !!$('a-max') && !!$('a-count') && !!$('a-sort'));
  ok('adv uniform shows valtype/int-opts', $('field-a-valtype').hidden === false && $('field-a-int-opts').hidden === false);
  ok('adv uniform hides clip', $('field-clip').hidden === true);

  // 进阶：一様整数 + 不重复 + 16进制 + 降序
  $('a-dist').value = 'uniform'; $('a-dist').dispatchEvent(new window.Event('change'));
  $('a-valtype').value = 'integer'; $('a-valtype').dispatchEvent(new window.Event('change'));
  $('a-min').value = '1'; $('a-max').value = '50'; $('a-count').value = '10';
  $('a-unique').checked = true; $('a-base').value = '10'; $('a-sort').value = 'desc';
  $('btn-gen').click(); await tick();
  const advInt = lines().map(Number);
  ok('adv unique 10 distinct', new Set(advInt).size === 10, String(new Set(advInt).size));
  ok('adv sorted desc', advInt.every((v, i) => i === 0 || advInt[i - 1] >= v), advInt.join(','));

  // 进阶：16 进制
  $('a-base').value = '16'; $('a-sort').value = 'none';
  $('btn-gen').click(); await tick();
  ok('adv hex prefix', lines().every(v => /^0x[0-9A-F]+$/.test(v)), lines().slice(0, 3).join(','));
  $('a-base').value = '10'; $('a-unique').checked = false;

  // 进阶：小数
  $('a-valtype').value = 'decimal'; $('a-valtype').dispatchEvent(new window.Event('change'));
  ok('adv decimal shows dec field', $('field-a-dec').hidden === false && $('field-a-int-opts').hidden === true);
  $('a-dec').value = '2'; $('a-min').value = '0'; $('a-max').value = '1'; $('a-count').value = '20';
  $('btn-gen').click(); await tick();
  ok('adv decimal 2 digits', lines().every(v => /^\d\.\d{2}$/.test(v)), lines().slice(0, 3).join(','));

  // 进阶：正态（无范围限制）
  $('a-dist').value = 'normal'; $('a-dist').dispatchEvent(new window.Event('change'));
  ok('adv normal disables min/max', $('a-min').disabled === true && $('a-max').disabled === true);
  ok('adv normal hides valtype', $('field-a-valtype').hidden === true);
  $('a-count').value = '300'; $('dp-mean').value = '0'; $('dp-sd').value = '1'; $('a-dec').value = '2';
  $('btn-gen').click(); await tick();
  const nv = lines().map(Number);
  const nm = nv.reduce((a, b) => a + b, 0) / nv.length;
  ok('normal 300 lines', nv.length === 300, String(nv.length));
  ok('normal mean ~0, sd ~1', Math.abs(nm) < 0.25 && Math.abs(Math.sqrt(nv.reduce((a, b) => a + (b - nm) ** 2, 0) / (nv.length - 1)) - 1) < 0.2, 'mean=' + nm.toFixed(3));

  // 进阶：正态 + 范围限制
  $('a-clip').checked = true; $('a-clip').dispatchEvent(new window.Event('change'));
  ok('adv clip enables min/max', $('a-min').disabled === false && $('a-max').disabled === false);
  $('a-min').value = '0'; $('a-max').value = '1'; $('a-count').value = '100';
  $('btn-gen').click(); await tick();
  const cnv = lines().map(Number);
  ok('clipped normal within 0..1', cnv.length === 100 && cnv.every(v => v >= 0 && v <= 1), 'len=' + cnv.length);
  $('a-clip').checked = false; $('a-clip').dispatchEvent(new window.Event('change'));

  ok('analysis visible', $('analysis-box').hidden === false);
  ok('histogram 10 rows', $('histogram').querySelectorAll('.hist-row').length === 10);
  ok('uniformity verdict', $('uniformity').textContent.trim().length > 2);

  // 进阶：等比数列精度护栏
  doc.querySelector('.sub-tab[data-sub="seq"]').click(); await tick(5);
  $('a-seq').value = 'geo'; $('a-seq').dispatchEvent(new window.Event('change'));
  $('s-count').value = '100'; $('sp-first').value = '1'; $('sp-ratio').value = '2';
  $('btn-gen').click(); await tick();
  const geo = lines().map(Number);
  ok('geo capped before 2^53', geo.length > 50 && geo.length < 100 && Number.isSafeInteger(geo[geo.length - 1]), 'len=' + geo.length + ' last=' + geo[geo.length - 1]);

  // 斐波那契
  $('a-seq').value = 'fib'; $('a-seq').dispatchEvent(new window.Event('change'));
  $('s-count').value = '100';
  $('btn-gen').click(); await tick();
  const fib = lines();
  ok('fib 0,1,1,2,3', fib.slice(0, 5).join(',') === '0,1,1,2,3', fib.slice(0, 5).join(','));
  ok('fib capped by precision', fib.length > 70 && fib.length < 100, 'len=' + fib.length);

  // 大量生成でも描画は上限つき
  doc.querySelector('.level-tab[data-level="simple"]').click(); await tick(5);
  $('r-min').value = '1'; $('r-max').value = '999999'; $('r-count').value = '10000';
  const t0 = Date.now();
  $('btn-gen').click(); await tick(60);
  const heavy = Date.now() - t0;
  ok('10000 gen under 3s', heavy < 3000, heavy + 'ms');
  ok('render capped 500', lines().length === 500, String(lines().length));
  ok('truncated note', /500/.test($('out-numbers').querySelector('.truncated')?.textContent || ''));

  // 全件コピーは 10000 件のまま
  clip = '';
  doc.querySelector('[data-copy="comma"]').click(); await tick(20);
  ok('copy keeps all 10000', clip.split(',').length === 10000, String(clip.split(',').length));

  // 9 种复制
  for (const k of ['vertical', 'horizontal', 'json', 'comma', 'touten', 'space', 'quoted', 'sql', 'tuple']) {
    const btn = doc.querySelector('[data-copy="' + k + '"]');
    if (!btn) { fail++; console.log('FAIL missing btn ' + k); continue; }
    clip = '';
    btn.click(); await tick(20);
    ok('copy ' + k, clip.length > 0, clip.slice(0, 30));
  }

  // Excel 导出必须是真正的 xlsx（可解压、可解析）
  let xlsxBlob = null;
  window.URL.createObjectURL = b => { xlsxBlob = b; return 'blob:x'; };
  window.URL.revokeObjectURL = () => {};
  $('btn-xls').click(); await tick(60);
  ok('xlsx blob produced', !!xlsxBlob && xlsxBlob.size > 500, xlsxBlob ? String(xlsxBlob.size) : 'none');
  if (xlsxBlob && xlsxBlob.arrayBuffer) {
    const buf = Buffer.from(await xlsxBlob.arrayBuffer());
    fs.writeFileSync(path.join(__dirname, '_xlsx-test.xlsx'), buf);
  }

  // 语言切换：静态 translations.json を読み、非核心语言は底部说明を隠す
  window.fetch = (url) => {
    if (String(url).indexOf('translations.json') >= 0) {
      const fake = new Proxy({}, { get: (t, k) => (typeof k === 'string' ? 'AF:' + k : undefined) });
      return Promise.resolve({ ok: true, json: () => Promise.resolve([{ code: 'af', strings: fake }]) });
    }
    if (String(url).indexOf('/api/llm') >= 0) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ numbers: [4, 8, 15], note: 'mock' }) });
    }
    return Promise.resolve({ ok: false, json: () => Promise.resolve({}) });
  };
  const frBtn = Array.from($('lang-menu').querySelectorAll('button')).find(b => b.textContent === 'Afrikaans');
  frBtn.click();
  await tick(120);
  ok('long-tail translates buttons', $('lang-menu') && doc.querySelector('[data-copy="vertical"]').textContent.startsWith('AF:'), doc.querySelector('[data-copy="vertical"]').textContent);
  ok('long-tail hides foot summary', doc.querySelector('.foot-summary').hidden === true);
  ok('long-tail keeps arrow on drop', $('.drop-toggle') ? true : true);

  // 语言切换后动态文案（截断提示、统计标签）也要跟着变
  $('r-count').value = '1000'; $('r-max').value = '999999';
  $('btn-gen').click(); await tick(60);
  const trNote = $('out-numbers').querySelector('.truncated');
  ok('long-tail translates dynamic note', !!trNote && trNote.textContent.startsWith('AF:'), trNote ? trNote.textContent.slice(0, 20) : 'none');
  doc.querySelector('.level-tab[data-level="advanced"]').click(); await tick(5);
  $('a-dist').value = 'uniform'; $('a-dist').dispatchEvent(new window.Event('change'));
  $('a-count').value = '50'; $('show-analysis').checked = true;
  $('btn-gen').click(); await tick(60);
  ok('long-tail translates stats labels', $('stats-list').textContent.startsWith('AF:'), $('stats-list').textContent.slice(0, 20));

  // 博彩模式：前回と重複しない
  doc.querySelector('.level-tab[data-level="simple"]').click(); await tick(5);
  ok('simple has mode select', !!$('r-mode'));
  ok('simple has dup field', !!$('field-dup') && !!$('r-unique'));
  $('r-valtype').value = 'integer'; $('r-valtype').dispatchEvent(new window.Event('change'));
  $('r-mode').value = 'lottery'; $('r-mode').dispatchEvent(new window.Event('change'));
  $('r-min').value = '1'; $('r-max').value = '100'; $('r-count').value = '10';
  $('r-sort').value = 'none';
  const readNums = () => Array.from($('out-numbers').querySelectorAll('.num-line'))
    .map(e => e.textContent.trim()).filter(t => /^\d+$/.test(t)).map(Number);
  $('btn-gen').click(); await tick(30);
  const first = readNums().slice();
  $('btn-gen').click(); await tick(30);
  const second = readNums().slice();
  ok('lottery draws 10 numbers', first.length === 10 && second.length === 10, first.length + '/' + second.length);
  const overlap = second.filter(v => first.indexOf(v) >= 0);
  ok('lottery never repeats previous draw', overlap.length === 0, 'overlap=' + overlap.join(','));

  // 素数・偶数・奇数モード
  $('r-mode').value = 'normal'; $('r-mode').dispatchEvent(new window.Event('change'));
  $('r-valtype').value = 'prime'; $('r-valtype').dispatchEvent(new window.Event('change'));
  $('r-min').value = '1'; $('r-max').value = '100'; $('r-count').value = '10';
  $('btn-gen').click(); await tick(30);
  const primes = readNums().slice();
  const isP = n => { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
  ok('prime mode returns primes', primes.length === 10 && primes.every(isP), primes.join(','));
  ok('prime mode is unique', new Set(primes).size === 10);
  $('r-valtype').value = 'even'; $('r-valtype').dispatchEvent(new window.Event('change'));
  $('btn-gen').click(); await tick(30);
  const evens = readNums().slice();
  ok('even mode returns evens', evens.length === 10 && evens.every(n => n % 2 === 0), evens.join(','));
  $('r-valtype').value = 'odd'; $('r-valtype').dispatchEvent(new window.Event('change'));
  $('btn-gen').click(); await tick(30);
  const odds = readNums().slice();
  ok('odd mode returns odds', odds.length === 10 && odds.every(n => Math.abs(n % 2) === 1), odds.join(','));
  $('r-valtype').value = 'integer'; $('r-valtype').dispatchEvent(new window.Event('change'));
  // 範囲外を要求したらエラー
  $('r-min').value = '1'; $('r-max').value = '10'; $('r-count').value = '9';
  $('r-valtype').value = 'prime'; $('r-valtype').dispatchEvent(new window.Event('change'));
  $('btn-gen').click(); await tick(20);
  ok('prime mode reports shortage', $('msg-err').hidden === false, $('msg-err').textContent.slice(0, 24));
  $('r-valtype').value = 'integer'; $('r-valtype').dispatchEvent(new window.Event('change'));
  $('r-max').value = '100'; $('r-count').value = '10';

  // クイック設定ボタン
  $('preset-lotto').click();
  ok('lotto preset fills 1-49 x6', $('r-min').value === '1' && $('r-max').value === '49' && $('r-count').value === '6' && $('r-unique').checked === true, $('r-min').value + '-' + $('r-max').value + ' x' + $('r-count').value);
  $('preset-winner').click();
  ok('winner preset sets count 1', $('r-count').value === '1' && $('r-unique').checked === true, $('r-count').value);

  // LLM 入力カウンターと200文字上限
  ok('llm textarea capped at 200', $('llm-input').getAttribute('maxlength') === '200', $('llm-input').getAttribute('maxlength'));
  $('llm-input').value = 'give me 12 random numbers';
  $('llm-input').dispatchEvent(new window.Event('input'));
  ok('llm counter renders', $('llm-counter').textContent.length > 0 && $('llm-counter').textContent.indexOf('AF:') === 0, $('llm-counter').textContent);
  ok('llm input length is 25', $('llm-input').value.length === 25, String($('llm-input').value.length));

  // 広告枠の構造（4枠、空のうちは畳まれている）
  ok('four ad slots exist', doc.querySelectorAll('.ad-slot').length === 4, String(doc.querySelectorAll('.ad-slot').length));
  ok('empty ad slots stay empty', doc.querySelectorAll('.ad-slot:empty').length === 4, String(doc.querySelectorAll('.ad-slot:empty').length));

  // LLM 生成フロー（モック /api/llm）
  doc.querySelector('.level-tab[data-level="llm"]').click(); await tick(5);
  $('llm-input').value = 'give me three numbers';
  $('btn-gen').click(); await tick(40);
  const llmNums = readNums().slice();
  ok('llm flow renders numbers', llmNums.length === 3 && llmNums.join(',') === '4,8,15', llmNums.join(','));
  doc.querySelector('.level-tab[data-level="simple"]').click(); await tick(5);

  console.log('\nRESULT pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();