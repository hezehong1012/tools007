/* password-gen — ブラウザ内のみで動作するパスワード生成（外部送信なし）
 * 乱数は crypto.getRandomValues（暗号学的に安全）を使用。
 * 複数パスワードを一括生成し、個別コピー／全コピーに対応。
 */
(function () {
  'use strict';

  var SETS = {
    upper:  'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    lower:  'abcdefghijklmnopqrstuvwxyz',
    digit:  '0123456789',
    symbol: '!@#$%^&*()-_=+[]{};:,.?'
  };
  var SIMILAR = /[0O1lI|]/g;

  var el = {
    length:    document.getElementById('pw-length'),
    lengthVal: document.getElementById('length-val'),
    count:     document.getElementById('pw-count'),
    upper:     document.getElementById('opt-upper'),
    lower:     document.getElementById('opt-lower'),
    digit:     document.getElementById('opt-digit'),
    symbol:    document.getElementById('opt-symbol'),
    similar:   document.getElementById('opt-similar'),
    gen:       document.getElementById('btn-gen'),
    list:      document.getElementById('pw-list'),
    copyAll:   document.getElementById('btn-copy-all'),
    strength:  document.getElementById('strength')
  };
  var quick = Array.prototype.slice.call(document.querySelectorAll('.quick-count button'));

  var I18N = {
    copy:      el.list.getAttribute('data-copy') || 'Copy',
    copied:    el.list.getAttribute('data-copied') || 'Copied',
    copiedAll: el.list.getAttribute('data-copied-all') || 'All copied',
    err:       el.list.getAttribute('data-err') || 'Select at least one character set.'
  };

  var passwords = [];

  /* 0..max-1 の一様乱数（rejection sampling で偏りを除去） */
  function randomInt(max) {
    if (max <= 0) return 0;
    var limit = Math.floor(4294967296 / max) * max;
    var buf = new Uint32Array(1);
    var v;
    do { crypto.getRandomValues(buf); v = buf[0]; } while (v >= limit);
    return v % max;
  }

  function pool() {
    var s = '';
    if (el.upper.checked)  s += SETS.upper;
    if (el.lower.checked)  s += SETS.lower;
    if (el.digit.checked)  s += SETS.digit;
    if (el.symbol.checked) s += SETS.symbol;
    if (el.similar.checked) s = s.replace(SIMILAR, '');
    return s;
  }

  function labelFor(level) {
    var lang = (document.documentElement.lang || 'ja').toLowerCase();
    var map = {
      ja:     ['弱い', '普通', '強い', '非常に強い'],
      en:     ['Weak', 'Fair', 'Strong', 'Very strong'],
      'zh-cn': ['弱', '一般', '强', '非常强'],
      'zh-tw': ['弱', '普通', '強', '非常強']
    };
    var list = map[lang] || map.en;
    return list[level - 1];
  }

  function paintStrength(poolSize, len) {
    var bits = len * Math.log(poolSize) / Math.LN2;
    var level = bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
    el.strength.textContent = labelFor(level);
    el.strength.className = 'strength lv' + level;
    el.strength.hidden = false;
  }

  function flash(btn, text) {
    var old = btn.textContent;
    btn.textContent = text;
    setTimeout(function () { btn.textContent = old; }, 1500);
  }

  function writeClipboard(text, done) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) {}
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  function makeRow(value, index) {
    var row = document.createElement('div');
    row.className = 'pw-row';

    var idx = document.createElement('span');
    idx.className = 'idx';
    idx.textContent = index + 1;

    var code = document.createElement('code');
    code.textContent = value;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ghost';
    btn.textContent = I18N.copy;
    btn.addEventListener('click', function () {
      writeClipboard(value, function () { flash(btn, I18N.copied); });
    });

    row.appendChild(idx);
    row.appendChild(code);
    row.appendChild(btn);
    return row;
  }

  function render() {
    el.list.innerHTML = '';
    passwords.forEach(function (value, i) {
      el.list.appendChild(makeRow(value, i));
    });
  }

  function generate() {
    var len = Math.min(64, Math.max(4, parseInt(el.length.value, 10) || 16));
    var count = Math.min(20, Math.max(1, parseInt(el.count.value, 10) || 5));
    el.count.value = count;
    var chars = pool();

    if (!chars.length) {
      passwords = [];
      var p = document.createElement('p');
      p.className = 'placeholder';
      p.textContent = I18N.err;
      el.list.innerHTML = '';
      el.list.appendChild(p);
      el.strength.hidden = true;
      el.copyAll.disabled = true;
      return;
    }

    passwords = [];
    for (var i = 0; i < count; i++) {
      var out = '';
      for (var j = 0; j < len; j++) out += chars.charAt(randomInt(chars.length));
      passwords.push(out);
    }

    render();
    el.copyAll.disabled = false;
    paintStrength(chars.length, len);
  }

  el.length.addEventListener('input', function () { el.lengthVal.textContent = el.length.value; });
  el.gen.addEventListener('click', generate);
  el.copyAll.addEventListener('click', function () {
    if (!passwords.length) return;
    writeClipboard(passwords.join('\n'), function () { flash(el.copyAll, I18N.copiedAll); });
  });
  quick.forEach(function (btn) {
    btn.addEventListener('click', function () {
      el.count.value = btn.getAttribute('data-count');
      quick.forEach(function (b) { b.classList.toggle('active', b === btn); });
      generate();
    });
  });
  Array.prototype.forEach.call(
    [el.upper, el.lower, el.digit, el.symbol, el.similar],
    function (box) { box.addEventListener('change', function () { if (passwords.length) generate(); }); }
  );

  quick.forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-count') === '5'); });
  generate();
})();
