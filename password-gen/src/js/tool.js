/* password-gen — ブラウザ内のみで動作するパスワード生成（外部送信なし）
 * 乱数は crypto.getRandomValues（暗号学的に安全）を使用。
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
    upper:     document.getElementById('opt-upper'),
    lower:     document.getElementById('opt-lower'),
    digit:     document.getElementById('opt-digit'),
    symbol:    document.getElementById('opt-symbol'),
    similar:   document.getElementById('opt-similar'),
    gen:       document.getElementById('btn-gen'),
    value:     document.getElementById('pw-value'),
    copy:      document.getElementById('btn-copy'),
    strength:  document.getElementById('strength')
  };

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

  function messageNoCharset() {
    var lang = (document.documentElement.lang || 'ja').toLowerCase();
    var msg = {
      ja: '少なくとも1つの文字種を選択してください。',
      en: 'Select at least one character set.',
      'zh-cn': '请至少选择一种字符类型。',
      'zh-tw': '請至少選擇一種字元類型。'
    };
    el.value.textContent = msg[lang] || msg.en;
    el.strength.hidden = true;
    el.copy.disabled = true;
  }

  function generate() {
    var len = Math.min(64, Math.max(4, parseInt(el.length.value, 10) || 16));
    var chars = pool();
    if (!chars.length) { messageNoCharset(); return; }

    var out = '';
    for (var i = 0; i < len; i++) out += chars.charAt(randomInt(chars.length));
    el.value.textContent = out;
    el.copy.disabled = false;
    paintStrength(chars.length, len);
  }

  function copy() {
    var text = el.value.textContent;
    if (!text || el.copy.disabled) return;
    function done() {
      var old = el.copy.textContent;
      var lang = (document.documentElement.lang || 'ja').toLowerCase();
      el.copy.textContent = ({ ja: 'コピーしました', en: 'Copied', 'zh-cn': '已复制', 'zh-tw': '已複製' })[lang] || 'Copied';
      setTimeout(function () { el.copy.textContent = old; }, 1500);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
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
  }

  el.length.addEventListener('input', function () { el.lengthVal.textContent = el.length.value; });
  el.gen.addEventListener('click', generate);
  el.copy.addEventListener('click', copy);
  Array.prototype.forEach.call(
    [el.upper, el.lower, el.digit, el.symbol, el.similar],
    function (box) { box.addEventListener('change', function () { if (!el.copy.disabled) generate(); }); }
  );
  generate();
})();
