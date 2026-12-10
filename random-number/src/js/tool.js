/* 乱数ジェネくん — ツール本体（通常 / 進階 / LLM）
 * 乱数はすべて暗号学的 CSPRNG（crypto.getRandomValues）で生成。
 * 剰余の偏りは拒絶サンプリングで除去。分布・数列・分析・各種コピー・Excel/CSVに対応。
 * 数値は端末内でのみ処理され、サーバーへの送信は LLM を除き一切なし。
 */
(function () {
  'use strict';
  var T = function (k) { return window.I18n ? window.I18n.t(k) : k; };
  var BASE = window.__BASE__ || '';
  function $(id) { return document.getElementById(id); }
  var TWO53 = 0x20000000000000;            // 2^53
  var MAX_SAFE = Number.MAX_SAFE_INTEGER;
  var MAX_COUNT = 10000, SEQ_MAX = 100, MAX_RENDER = 500;
  var HISTORY_KEY = 'ransu_history_v1';

  /* ---------- 乱数の基礎（CSPRNG） ---------- */
  function random53() {
    var buf = new Uint32Array(2);
    crypto.getRandomValues(buf);
    return (buf[0] >>> 11) * 0x100000000 + buf[1];
  }
  function randomUnit() { return random53() / TWO53; }          // [0,1)
  function randomUnitPos() { var u; do { u = randomUnit(); } while (u === 0); return u; } // (0,1)
  function uniformInt(n) {
    if (!Number.isSafeInteger(n) || n <= 0) throw new Error('invalid range');
    var limit = Math.floor(MAX_SAFE / n) * n, x;
    do { x = random53(); } while (x >= limit);
    return x % n;
  }
  function pickOne(min, max) { return min + uniformInt(max - min + 1); }
  /* 2つの配列が同じ集合か（博彩モードの重複判定用） */
  function sameSet(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    var x = a.slice().sort(function (p, q) { return p - q; });
    var y = b.slice().sort(function (p, q) { return p - q; });
    for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }
  function roundDec(v, d) { var f = Math.pow(10, d); return Math.round(v * f) / f; }
  /* 10進以外の表記に変換（16進のみ 0x を付ける） */
  function toBase(v, base) {
    if (base === 10) return String(v);
    var s = Math.abs(v).toString(base).toUpperCase();
    return (v < 0 ? '-' : '') + (base === 16 ? '0x' : '') + s;
  }

  /* ---------- 分布サンプリング ---------- */
  var spare = null;
  function stdNormal() {
    if (spare !== null) { var z = spare; spare = null; return z; }
    var u = randomUnitPos(), v = randomUnitPos();
    var mag = Math.sqrt(-2 * Math.log(u));
    spare = mag * Math.sin(2 * Math.PI * v);
    return mag * Math.cos(2 * Math.PI * v);
  }
  function samplePoisson(lambda) {
    if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * stdNormal()));
    var L = Math.exp(-lambda), k = 0, p = 1;
    do { k++; p *= randomUnit(); } while (p > L);
    return k - 1;
  }
  function sampleBinom(n, p) {
    var c = 0;
    for (var i = 0; i < n; i++) if (randomUnit() < p) c++;
    return c;
  }

  /* ---------- 動的パラメータ定義 ---------- */
  var DIST_CONF = {
    uniform: [],
    normal: [['mean', 'home.mean', 0], ['sd', 'home.stddev', 1]],
    lognormal: [['mu', 'home.mean', 0], ['sigma', 'home.stddev', 1]],
    exp: [['mean', 'home.mean', 5]],
    binom: [['trials', 'home.trials', 10], ['p', 'home.prob', 0.5]],
    poisson: [['lambda', 'home.lambda', 5]]
  };
  var SEQ_CONF = {
    arith: [['first', 'home.first', 1], ['diff', 'home.diff', 2]],
    geo: [['first', 'home.first', 1], ['ratio', 'home.ratio', 2]],
    fib: []
  };
  function renderParams(container, conf, idPrefix) {
    container.innerHTML = '';
    conf.forEach(function (p) {
      var wrap = document.createElement('div');
      wrap.className = 'field';
      var lab = document.createElement('label');
      lab.textContent = T(p[1]);
      var inp = document.createElement('input');
      inp.type = 'number'; inp.inputMode = 'decimal'; inp.value = p[2];
      inp.id = idPrefix + '-' + p[0];
      wrap.appendChild(lab); wrap.appendChild(inp);
      container.appendChild(wrap);
    });
  }
  function readParam(id) { var el = $(id); return el ? parseFloat(el.value) : NaN; }

  /* ---------- 状態 ---------- */
  var level = 'simple', sub = 'dist';
  var state = { values: [], formatted: [], label: '', numeric: true };

  function showError(msg) {
    var e = $('msg-err');
    e.textContent = msg; e.hidden = false;
  }
  function clearError() { $('msg-err').hidden = true; }
  function num(id) { var v = parseFloat($(id).value); return isFinite(v) ? v : NaN; }

  /* ---------- 通常版 ---------- */
  var lastLottery = null;   /* 博彩模式：直近の生成結果 */
  var POOL_LIMIT = 200000;  /* これ以下の範囲は配列プールで一様抽出、超える場合は棄却サンプリング */

  /* 32bit 範囲なら決定的に判定できる Miller-Rabin ではなく試し割りで十分（範囲上限 1e9 想定） */
  function isPrime(n) {
    if (n < 2) return false;
    if (n % 2 === 0) return n === 2;
    if (n % 3 === 0) return n === 3;
    for (var i = 5; i * i <= n; i += 6) {
      if (n % i === 0 || n % (i + 2) === 0) return false;
    }
    return true;
  }
  function typeOK(v, type) {
    if (type === 'prime') return isPrime(v);
    if (type === 'even') return v % 2 === 0;
    if (type === 'odd') return v % 2 !== 0;
    return true;
  }

  function genSimple() {
    var type = $('r-valtype').value || 'integer';
    var isDecimal = type === 'decimal';
    var min = num('r-min'), max = num('r-max'), count = num('r-count');
    if (!isFinite(min) || !isFinite(max)) throw new Error(T('home.err_param'));
    if (min > max) throw new Error(T('home.err_minmax'));
    if (!Number.isSafeInteger(count) || count < 1 || count > MAX_COUNT) throw new Error(T('home.err_count'));
    var values = [], dec = 0, base = 10;
    var lottery = !isDecimal && $('r-mode').value === 'lottery';

    if (isDecimal) {
      dec = parseInt($('r-dec').value, 10);
      if (!Number.isSafeInteger(dec) || dec < 0 || dec > 10) throw new Error(T('home.err_dec'));
      for (var i = 0; i < count; i++) values.push(roundDec(min + randomUnit() * (max - min), dec));
      state.numeric = true;
    } else {
      min = Math.trunc(min); max = Math.trunc(max);
      base = type === 'integer' ? (parseInt($('r-base').value, 10) || 10) : 10;
      if (base < 2 || base > 16) throw new Error(T('home.err_param'));
      var span = max - min + 1;
      /* 素数・偶数・奇数は性質上「重複なし」で抽く */
      var noDup = $('r-unique').checked || lottery || type !== 'integer';
      var ban = {};
      if (lottery && lastLottery) lastLottery.forEach(function (x) { ban[x] = 1; });

      if (noDup) {
        var pool = [], v, drawn = null, attempt, k, j, t, out, tmp, cand;
        if (span <= POOL_LIMIT) {
          for (v = min; v <= max; v++) if (!ban[v] && typeOK(v, type)) pool.push(v);
          if (pool.length < count && lottery) {
            /* 前回分を除くと足りない → 前回除外を諦め、組が同一にならないことだけ保証 */
            pool = [];
            for (v = min; v <= max; v++) if (typeOK(v, type)) pool.push(v);
          }
          if (pool.length < count) throw new Error(T(type === 'integer' ? 'home.err_unique_range' : 'home.err_type_range'));
          for (attempt = 0; attempt < 40; attempt++) {
            tmp = pool.slice(); out = [];
            for (k = 0; k < count; k++) {
              j = k + uniformInt(tmp.length - k);
              t = tmp[k]; tmp[k] = tmp[j]; tmp[j] = t;
              out.push(tmp[k]);
            }
            drawn = out;
            if (!lottery || !lastLottery || !sameSet(out, lastLottery)) break;
          }
        } else {
          /* 巨大範囲：拒否サンプリング（メモリを食わない） */
          for (attempt = 0; attempt < 40 || !drawn; attempt++) {
            out = []; ban = {};
            if (lottery && lastLottery) lastLottery.forEach(function (x) { ban[x] = 1; });
            var tries = 0, cap = count * 400 + 2000;
            while (out.length < count && tries < cap) {
              tries++;
              cand = pickOne(min, max);
              if (ban[cand] || !typeOK(cand, type)) continue;
              if (out.indexOf(cand) >= 0) continue;
              out.push(cand);
            }
            if (out.length < count) throw new Error(T(type === 'integer' ? 'home.err_unique_range' : 'home.err_type_range'));
            drawn = out;
            if (!lottery || !lastLottery || !sameSet(out, lastLottery)) break;
          }
        }
        values = drawn;
      } else {
        for (var m = 0; m < count; m++) values.push(pickOne(min, max));
      }
    }

    var order = $('r-sort').value;
    if (order !== 'none') values.sort(order === 'asc' ? function (a, b) { return a - b; } : function (a, b) { return b - a; });

    state.values = values;
    state.numeric = base === 10;
    state.formatted = values.map(function (v) {
      if (isDecimal) return v.toFixed(dec);
      return toBase(v, base);
    });
    state.label = min + '〜' + max + ' / ' + count + '個';
    if (lottery) lastLottery = state.values.slice();
  }

  /* ---------- 進階：分布（通常版の全オプション＋分布） ---------- */
  function genDist() {
    var name = $('a-dist').value;
    var count = num('a-count');
    if (!Number.isSafeInteger(count) || count < 1 || count > MAX_COUNT) throw new Error(T('home.err_count'));

    var isUniform = name === 'uniform';
    var isDiscreteDist = (name === 'binom' || name === 'poisson');
    var isInt = isUniform && $('a-valtype').value === 'integer';
    var dec = Math.max(0, Math.min(6, parseInt($('a-dec').value, 10) || 0));
    var lo = num('a-min'), hi = num('a-max');
    var clipped = !isUniform && $('a-clip').checked;

    if (isUniform || clipped) {
      if (!isFinite(lo) || !isFinite(hi)) throw new Error(T('home.err_param'));
      if (lo > hi) throw new Error(T('home.err_minmax'));
    }

    var values = [], i, k, j, tmp;

    if (isUniform) {
      if (isInt) {
        var imin = Math.trunc(lo), imax = Math.trunc(hi);
        if (!Number.isSafeInteger(imin) || !Number.isSafeInteger(imax)) throw new Error(T('home.err_param'));
        var span = imax - imin + 1;
        if ($('a-unique').checked) {
          if (count > span) throw new Error(T('home.err_unique_range'));
          var pool = new Array(span);
          for (k = 0; k < span; k++) pool[k] = imin + k;
          for (k = 0; k < count; k++) {
            j = k + uniformInt(span - k); tmp = pool[k];
            pool[k] = pool[j]; pool[j] = tmp; values.push(pool[k]);
          }
        } else {
          for (i = 0; i < count; i++) values.push(pickOne(imin, imax));
        }
      } else {
        for (i = 0; i < count; i++) values.push(roundDec(lo + randomUnit() * (hi - lo), dec));
      }
    } else {
      var sample = buildSampler(name);
      var cutoff = Math.max(20000, count * 200);
      for (i = 0; i < count; i++) {
        if (clipped) {
          var got = false, v = 0;
          for (var t = 0; t < cutoff; t++) {
            v = sample();
            if (v >= lo && v <= hi) { got = true; break; }
          }
          if (!got) throw new Error(T('home.err_range'));
          values.push(v);
        } else {
          values.push(sample());
        }
      }
      if (!isDiscreteDist) values = values.map(function (x) { return roundDec(x, dec); });
    }

    /* 並べ替え（通常版と同じ） */
    var order = $('a-sort').value;
    if (order === 'asc') values.sort(function (a, b) { return a - b; });
    else if (order === 'desc') values.sort(function (a, b) { return b - a; });

    var hexBase = isUniform && isInt ? (parseInt($('a-base').value, 10) || 10) : 10;
    if (hexBase < 2 || hexBase > 16) throw new Error(T('home.err_param'));
    state.values = values;
    state.numeric = hexBase === 10;
    state.formatted = values.map(function (x) {
      if ((isUniform && isInt) || isDiscreteDist) return toBase(x, hexBase);
      return x.toFixed(dec);
    });
    state.label = $('a-dist').selectedOptions[0].textContent + ' / ' + count + '個';
  }

  /* 分布ごとのサンプラー（1回分を返す関数を作る） */
  function buildSampler(name) {
    if (name === 'normal') {
      var mean = readParam('dp-mean'), sd = readParam('dp-sd');
      if (!isFinite(mean) || !(sd > 0)) throw new Error(T('home.err_param'));
      return function () { return mean + sd * stdNormal(); };
    }
    if (name === 'lognormal') {
      var mu = readParam('dp-mu'), sigma = readParam('dp-sigma');
      if (!isFinite(mu) || !(sigma > 0)) throw new Error(T('home.err_param'));
      return function () { return Math.exp(mu + sigma * stdNormal()); };
    }
    if (name === 'exp') {
      var em = readParam('dp-mean');
      if (!(em > 0)) throw new Error(T('home.err_param'));
      return function () { return -em * Math.log(randomUnitPos()); };
    }
    if (name === 'binom') {
      var trials = readParam('dp-trials'), p = readParam('dp-p');
      if (!Number.isSafeInteger(trials) || trials < 1 || trials > MAX_COUNT) throw new Error(T('home.err_param'));
      if (!(p >= 0 && p <= 1)) throw new Error(T('home.err_param'));
      return function () { return sampleBinom(trials, p); };
    }
    if (name === 'poisson') {
      var lambda = readParam('dp-lambda');
      if (!(lambda > 0)) throw new Error(T('home.err_param'));
      return function () { return samplePoisson(lambda); };
    }
    return function () { return 0; };
  }

  /* 分布の種類に応じて、通常版のオプションの有効/無効を切り替える */
  function onDistChange() {
    var name = $('a-dist').value;
    var isUniform = name === 'uniform';
    var isDiscreteDist = (name === 'binom' || name === 'poisson');
    var vt = $('a-valtype');

    $('field-a-valtype').hidden = !isUniform;
    if (!isUniform) vt.value = 'decimal';

    $('field-clip').hidden = isUniform;
    var clipOn = !isUniform && $('a-clip').checked;
    $('a-min').disabled = !(isUniform || clipOn);
    $('a-max').disabled = !(isUniform || clipOn);

    var needDec = isUniform ? (vt.value === 'decimal') : !isDiscreteDist;
    $('field-a-dec').hidden = !needDec;
    $('field-a-int-opts').hidden = !(isUniform && vt.value === 'integer');
  }

  /* ---------- 進階：数列 ---------- */
  function genSeq() {
    var name = $('a-seq').value;
    var count = num('s-count');
    if (!Number.isSafeInteger(count) || count < 1) throw new Error(T('home.err_param'));
    if (count > SEQ_MAX) throw new Error(T('home.err_seq_count'));
    var values = [], stopped = false;

    if (name === 'arith') {
      var a = readParam('sp-first'), d = readParam('sp-diff');
      var isInt = Number.isInteger(a) && Number.isInteger(d);
      for (var i = 0; i < count; i++) {
        var v = a + d * i;
        if (isInt && !Number.isSafeInteger(v)) { stopped = true; break; }
        values.push(isInt ? v : roundDec(v, 6));
      }
    } else if (name === 'geo') {
      var f = readParam('sp-first'), r = readParam('sp-ratio');
      var intMode = Number.isInteger(f) && Number.isInteger(r);
      for (i = 0; i < count; i++) {
        var g = f * Math.pow(r, i);
        if (!isFinite(g)) { stopped = true; break; }
        if (intMode && !Number.isSafeInteger(g)) { stopped = true; break; }
        values.push(intMode ? g : roundDec(g, 6));
      }
    } else if (name === 'fib') {
      var x = 0, y = 1;
      for (i = 0; i < count; i++) {
        if (!Number.isSafeInteger(x)) { stopped = true; break; }
        values.push(x);
        var nx = y, ny = x + y; x = nx; y = ny;
      }
    }

    state.values = values; state.numeric = true;
    var sorder = $('s-sort') ? $('s-sort').value : 'none';
    if (sorder === 'asc') values.sort(function (p, q) { return p - q; });
    else if (sorder === 'desc') values.sort(function (p, q) { return q - p; });
    state.formatted = values.map(function (z) { return String(z); });
    state.label = $('a-seq').selectedOptions[0].textContent + ' / ' + values.length + '個';
    if (stopped) state.label += '（' + T('home.err_precision') + '）';
  }

  /* ---------- LLM ---------- */
  function updateLlmCounter() {
    var n = $('llm-input').value.length;
    $('llm-counter').textContent = T('home.llm_counter').replace('{n}', String(n));
  }
  $('llm-input').addEventListener('input', updateLlmCounter);
  updateLlmCounter();

  function genLlm() {
    var prompt = $('llm-input').value.trim();
    if (!prompt) throw new Error(T('home.err_param'));
    return fetch(BASE + '/api/llm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: prompt })
    }).then(function (r) {
      if (r.ok) return r.json();
      return r.json().catch(function () { return {}; }).then(function (j) {
        throw new Error(j.message || T('home.err_llm'));
      });
    }).then(function (data) {
      var values = data.numbers || [];
      state.values = values; state.numeric = true;
      state.formatted = values.map(function (v) { return String(v); });
      state.label = (data.note || 'LLM') + ' / ' + values.length + '個';
    });
  }

  /* ---------- 描画 ---------- */
  function render(silent) {
    var box = $('out-numbers');
    var list = state.formatted, total = list.length;
    var shown = Math.min(total, MAX_RENDER);

    /* 10000件でも固まらないよう、描画は上位数百件まで（コピー・書き出しは全件） */
    var parts = [];
    for (var i = 0; i < shown; i++) parts.push('<div class="num-line">' + esc(list[i]) + '</div>');
    if (total > shown) {
      parts.push('<p class="truncated">' +
        T('home.truncated').replace('{shown}', shown).replace('{total}', total) + '</p>');
    }
    if (!total) parts.push('<p class="placeholder-text">' + T('home.no_result') + '</p>');
    box.innerHTML = parts.join('');

    $('out-summary').textContent = state.label;
    if (total) { $('btn-csv').disabled = false; $('btn-xls').disabled = false; }
    if ($('show-analysis').checked && level === 'advanced') renderAnalysis();
    else $('analysis-box').hidden = true;
    if (!silent) saveHistory();
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---------- データ分析 ---------- */
  function quantile(sorted, q) {
    var pos = (sorted.length - 1) * q, base = Math.floor(pos), rest = pos - base;
    return sorted[base + 1] !== undefined ? sorted[base] + rest * (sorted[base + 1] - sorted[base]) : sorted[base];
  }
  function renderAnalysis() {
    var vals = state.values.slice().sort(function (a, b) { return a - b; });
    var n = vals.length;
    if (!n) { $('analysis-box').hidden = true; return; }
    var sum = vals.reduce(function (a, b) { return a + b; }, 0);
    var mean = sum / n;
    var variance = vals.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / (n > 1 ? n - 1 : 1);
    var med = quantile(vals, 0.5), q1 = quantile(vals, 0.25), q3 = quantile(vals, 0.75);

    var rows = [
      ['home.stat_count', n], ['home.stat_sum', roundDec(sum, 4)], ['home.stat_mean', roundDec(mean, 4)],
      ['home.stat_median', roundDec(med, 4)], ['home.stat_min', vals[0]], ['home.stat_max', vals[n - 1]],
      ['home.stat_range', roundDec(vals[n - 1] - vals[0], 4)], ['home.stat_std', roundDec(Math.sqrt(variance), 4)],
      ['home.stat_q1', roundDec(q1, 4)], ['home.stat_q3', roundDec(q3, 4)]
    ];
    var dl = $('stats-list');
    dl.innerHTML = '';
    rows.forEach(function (r) {
      var div = document.createElement('div');
      var ddt = document.createElement('dt'); ddt.textContent = T(r[0]);
      var ddd = document.createElement('dd'); ddd.textContent = r[1];
      div.appendChild(ddt); div.appendChild(ddd); dl.appendChild(div);
    });

    /* ヒストグラム（10ビン） */
    var bins = 10, lo = vals[0], hi = vals[n - 1], width = (hi - lo) / bins || 1;
    var counts = new Array(bins).fill(0);
    vals.forEach(function (v) {
      var idx = Math.min(bins - 1, Math.floor((v - lo) / width));
      counts[idx]++;
    });
    var maxC = Math.max.apply(null, counts) || 1;
    var hist = $('histogram'); hist.innerHTML = '';
    counts.forEach(function (c, i) {
      var row = document.createElement('div'); row.className = 'hist-row';
      var lab = document.createElement('span');
      lab.textContent = roundDec(lo + i * width, 2) + '–';
      var barWrap = document.createElement('span');
      var bar = document.createElement('span'); bar.className = 'bar';
      bar.style.width = (c / maxC * 100) + '%';
      barWrap.appendChild(bar);
      var cc = document.createElement('span'); cc.className = 'hcount'; cc.textContent = c;
      row.appendChild(lab); row.appendChild(barWrap); row.appendChild(cc);
      hist.appendChild(row);
    });

    /* 偏り判定（簡易カイ二乗） */
    var expected = n / bins, chi = 0;
    counts.forEach(function (c) { chi += Math.pow(c - expected, 2) / (expected || 1); });
    var uni = $('uniformity');
    var critical = bins - 1 + 1.645 * Math.sqrt(2 * (bins - 1));
    if (chi > critical) { uni.textContent = '⚠ ' + T('home.uniform_warn'); uni.className = 'uniformity warn'; }
    else { uni.textContent = '✓ ' + T('home.uniform_ok'); uni.className = 'uniformity ok'; }
    $('analysis-box').hidden = false;
  }

  /* ---------- コピー ---------- */
  function buildCopy(kind) {
    var f = state.formatted, v = state.values;
    switch (kind) {
      case 'vertical': return f.join('\n');
      case 'horizontal': return f.join('\t');
      case 'comma': return f.join(',');
      case 'touten': return f.join('、');
      case 'space': return f.join(' ');
      case 'json': return state.numeric ? JSON.stringify(v) : JSON.stringify(f);
      case 'quoted': return JSON.stringify(f.join(','));
      case 'sql': return 'IN (' + f.join(',') + ')';
      case 'tuple': return '(' + f.join(',') + ')';
      default: return f.join('\n');
    }
  }
  function doCopy(kind) {
    var text = buildCopy(kind);
    var done = $('out-summary');
    function ok() {
      var old = done.textContent;
      done.textContent = T('home.copied');
      setTimeout(function () { done.textContent = old; }, 1400);
    }
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(text).then(ok).catch(function () { fallback(text, ok); });
    else fallback(text, ok);
  }
  function fallback(text, ok) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); ok(); } catch (e) { showError(T('home.copy_fail')); }
    document.body.removeChild(ta);
  }

  /* ---------- CSV / Excel ---------- */
  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  function downloadCsv() {
    var lines = ['value'].concat(state.formatted);
    downloadBlob(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'random-numbers.csv');
  }
  function xmlEscape(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  /* ---------- 本物の .xlsx（OOXML + ZIP, 無圧縮）を組み立てる ---------- */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function zipStore(files) {
    var enc = new TextEncoder();
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var nameBytes = enc.encode(f.name);
      var data = f.data;
      var crc = crc32(data);

      var local = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(local.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);
      dv.setUint16(6, 0x0800, true);      // UTF-8 名
      dv.setUint16(8, 0, true);           // 無圧縮
      dv.setUint16(10, 0, true);
      dv.setUint16(12, 0, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true);
      dv.setUint32(22, data.length, true);
      dv.setUint16(26, nameBytes.length, true);
      dv.setUint16(28, 0, true);
      local.set(nameBytes, 30);
      parts.push(local, data);

      var cd = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);

      offset += local.length + data.length;
    });

    var cdSize = central.reduce(function (a, b) { return a + b.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);

    return new Blob(parts.concat(central, [eocd]), {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function downloadExcel() {
    var enc = new TextEncoder();
    var numRe = /^-?\d+(\.\d+)?$/;

    var rows = ['<row r="1"><c r="A1" t="inlineStr"><is><t>value</t></is></c></row>'];
    state.formatted.forEach(function (v, i) {
      var r = i + 2;
      if (numRe.test(v)) rows.push('<row r="' + r + '"><c r="A' + r + '"><v>' + v + '</v></c></row>');
      else rows.push('<row r="' + r + '"><c r="A' + r + '" t="inlineStr"><is><t>' + xmlEscape(v) + '</t></is></c></row>');
    });

    var sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
      rows.join('') + '</sheetData></worksheet>';

    var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '</Types>';

    var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    var workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Random" sheetId="1" r:id="rId1"/></sheets></workbook>';

    var wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '</Relationships>';

    downloadBlob(zipStore([
      { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
      { name: '_rels/.rels', data: enc.encode(rels) },
      { name: 'xl/workbook.xml', data: enc.encode(workbook) },
      { name: 'xl/_rels/workbook.xml.rels', data: enc.encode(wbRels) },
      { name: 'xl/worksheets/sheet1.xml', data: enc.encode(sheet) }
    ]), 'random-numbers.xlsx');
  }

  /* ---------- 履歴 ---------- */
  function loadHistoryAll() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch (e) { return []; } }
  function saveHistory() {
    var h = loadHistoryAll();
    h.unshift({ at: new Date().toLocaleString(), label: state.label, values: state.formatted.slice(0, 20) });
    h = h.slice(0, 10);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(h));
  }

  /* ---------- タブ切替 ---------- */
  function setLevel(name) {
    level = name;
    document.querySelectorAll('.level-tab').forEach(function (b) {
      b.setAttribute('aria-selected', b.getAttribute('data-level') === name ? 'true' : 'false');
    });
    document.querySelectorAll('.level-panel').forEach(function (p) {
      p.hidden = p.getAttribute('data-panel') !== name;
    });
    clearError();
  }
  function setSub(name) {
    sub = name;
    document.querySelectorAll('.sub-tab').forEach(function (b) {
      b.setAttribute('aria-selected', b.getAttribute('data-sub') === name ? 'true' : 'false');
    });
    document.querySelectorAll('.sub-panel').forEach(function (p) {
      p.hidden = p.getAttribute('data-subpanel') !== name;
    });
  }

  /* ---------- イベント ---------- */
  function onGenerate() {
    clearError();
    var work;
    try {
      if (level === 'simple') { genSimple(); work = Promise.resolve(); }
      else if (level === 'advanced') { if (sub === 'dist') genDist(); else genSeq(); work = Promise.resolve(); }
      else { work = genLlm(); }
    } catch (e) { showError(e.message); return; }
    work.then(render).catch(function (e) { showError(e && e.message ? e.message : T('home.err_llm')); });
  }

  document.querySelectorAll('.level-tab').forEach(function (b) {
    b.addEventListener('click', function () { setLevel(b.getAttribute('data-level')); });
  });
  document.querySelectorAll('.sub-tab').forEach(function (b) {
    b.addEventListener('click', function () { setSub(b.getAttribute('data-sub')); });
  });
  $('r-valtype').addEventListener('change', function () {
    var v = $('r-valtype').value;
    var dec = v === 'decimal';
    $('field-dec').hidden = !dec;
    $('field-int-opts').hidden = dec || v !== 'integer';
    $('field-dup').hidden = dec; $('field-mode').hidden = dec;
    if (dec) $('r-mode').value = 'normal';
    /* 素数・偶数・奇数は「重複なし」前提で抽くので、表示も合わせる */
    if (v === 'prime' || v === 'even' || v === 'odd') $('r-unique').checked = true;
  });
  $('r-mode').addEventListener('change', function () {
    /* 博彩モードでは範囲内の重複なし抽選が前提なので、重複なしを自動で有効にする */
    if ($('r-mode').value === 'lottery') $('r-unique').checked = true;
  });
  /* クイック設定：よくある抽選条件を一発で入力 */
  $('preset-lotto').addEventListener('click', function () {
    $('r-valtype').value = 'integer';
    $('r-valtype').dispatchEvent(new window.Event('change'));
    $('r-min').value = 1; $('r-max').value = 49; $('r-count').value = 6;
    $('r-unique').checked = true; $('r-sort').value = 'asc';
    $('r-mode').value = 'normal';
  });
  $('preset-winner').addEventListener('click', function () {
    $('r-valtype').value = 'integer';
    $('r-valtype').dispatchEvent(new window.Event('change'));
    $('r-count').value = 1; $('r-unique').checked = true;
    $('r-mode').value = 'normal';
  });
  $('a-dist').addEventListener('change', function () {
    renderParams($('dist-params'), DIST_CONF[$('a-dist').value] || [], 'dp');
    onDistChange();
  });
  $('a-valtype').addEventListener('change', onDistChange);
  $('a-clip').addEventListener('change', onDistChange);
  $('a-seq').addEventListener('change', function () {
    renderParams($('seq-params'), SEQ_CONF[$('a-seq').value], 'sp');
  });
  document.querySelectorAll('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () { doCopy(b.getAttribute('data-copy')); });
  });
  var dropToggle = document.querySelector('.drop-toggle');
  if (dropToggle) {
    dropToggle.addEventListener('click', function (e) {
      e.stopPropagation();
      var menu = this.parentNode.querySelector('.drop-menu');
      if (menu) menu.hidden = !menu.hidden;
    });
  }
  document.addEventListener('click', function (e) {
    var menu = document.querySelector('.drop-menu');
    if (!menu || menu.hidden) return;
    if (!menu.contains(e.target) && !e.target.classList.contains('drop-toggle')) menu.hidden = true;
  });
  $('btn-gen').addEventListener('click', onGenerate);
  $('btn-csv').addEventListener('click', downloadCsv);
  $('btn-xls').addEventListener('click', downloadExcel);
  $('btn-csv').disabled = true; $('btn-xls').disabled = true;

  /* 初期パラメータ */
  renderParams($('dist-params'), DIST_CONF.uniform, 'dp');
  renderParams($('seq-params'), SEQ_CONF.arith, 'sp');
  onDistChange();

  /* 言語を切り替えたら、JS が生成した部分も訳語で作り直す */
  function rerenderParams(container, conf, prefix) {
    var saved = {};
    conf.forEach(function (p) {
      var el = $(prefix + '-' + p[0]);
      if (el) saved[p[0]] = el.value;
    });
    renderParams(container, conf, prefix);
    conf.forEach(function (p) {
      var el = $(prefix + '-' + p[0]);
      if (el && saved[p[0]] != null) el.value = saved[p[0]];
    });
  }
  if (window.I18n) {
    window.I18n.onLangChange = function () {
      rerenderParams($('dist-params'), DIST_CONF[$('a-dist').value] || [], 'dp');
      rerenderParams($('seq-params'), SEQ_CONF[$('a-seq').value], 'sp');
      updateLlmCounter();
      render(true);
    };
  }
})();
