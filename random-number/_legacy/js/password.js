/* パスワードジェネレータ — CSPRNG + 拒絶サンプリング、端末内完結・サーバー送信なし */
(function () {
  'use strict';

  var SETS = {
    lower: 'abcdefghijklmnopqrstuvwxyz',
    upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    digit: '0123456789',
    symbol: '!#$%&()*+,-./:;<=>?@[]^_{|}~'
  };
  var AMBIG = 'Il1O0o';
  var MAX_LEN = 128, MAX_COUNT = 50;
  function $(id) { return document.getElementById(id); }

  /* 32bit 乱数から [0, n) の偏りのない添字を返す（拒絶サンプリング） */
  function randomIndex(n) {
    var limit = Math.floor(0x100000000 / n) * n;
    var buf = new Uint32Array(1);
    var x;
    do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
    return x % n;
  }

  function readOptions() {
    return {
      lower: $('p-lower').checked,
      upper: $('p-upper').checked,
      digit: $('p-digit').checked,
      symbol: $('p-symbol').checked,
      exclude: $('p-exclude').checked
    };
  }

  function buildCharset(opts) {
    var cs = '';
    ['lower', 'upper', 'digit', 'symbol'].forEach(function (k) {
      if (opts[k]) cs += SETS[k];
    });
    if (opts.exclude) {
      cs = cs.split('').filter(function (c) { return AMBIG.indexOf(c) < 0; }).join('');
    }
    return cs;
  }

  function generateOne(charset, len) {
    var out = '';
    for (var i = 0; i < len; i++) out += charset.charAt(randomIndex(charset.length));
    return out;
  }

  function entropyBits(len, charsetSize) {
    return len * Math.log2(charsetSize);
  }

  function strengthLabel(bits) {
    if (bits < 40) return { label: '弱い', cls: 'lv1' };
    if (bits < 60) return { label: '普通', cls: 'lv2' };
    if (bits < 80) return { label: '強い', cls: 'lv3' };
    if (bits < 120) return { label: '非常に強い', cls: 'lv4' };
    return { label: '極めて強い', cls: 'lv5' };
  }

  function showError(msg) {
    var e = $('p-err');
    e.textContent = msg; e.hidden = false;
    $('p-result').hidden = true;
  }

  function copyValue(text, btn) {
    function done() {
      var old = btn.textContent;
      btn.textContent = 'コピー済み';
      setTimeout(function () { btn.textContent = old; }, 1500);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { showError('コピーできませんでした。'); });
    }
  }

  function generate() {
    $('p-err').hidden = true;
    var len = parseInt($('p-length').value, 10);
    var count = parseInt($('p-count').value, 10);
    if (!Number.isSafeInteger(len) || len < 4 || len > MAX_LEN) {
      showError('長さは4〜' + MAX_LEN + '文字の間で指定してください。'); return;
    }
    if (!Number.isSafeInteger(count) || count < 1 || count > MAX_COUNT) {
      showError('生成数は1〜' + MAX_COUNT + '個の間で指定してください。'); return;
    }
    var charset = buildCharset(readOptions());
    if (charset.length < 2) {
      showError('文字種類を少なくとも1つ選択してください。'); return;
    }

    var passwords = [];
    for (var i = 0; i < count; i++) passwords.push(generateOne(charset, len));

    var bits = entropyBits(len, charset.length);
    var strength = strengthLabel(bits);
    $('p-meter').className = 'meter ' + strength.cls;
    $('p-meter').textContent = strength.label;
    $('p-bits').textContent = 'エントロピー約 ' + Math.round(bits) + ' bit（文字種 ' + charset.length + ' 種 × ' + len + ' 文字）';

    var list = $('p-list');
    list.innerHTML = '';
    passwords.forEach(function (pw) {
      var row = document.createElement('div');
      row.className = 'pw-row';
      var code = document.createElement('code');
      code.textContent = pw;
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn btn-ghost pw-copy'; btn.textContent = 'コピー';
      btn.addEventListener('click', function () { copyValue(pw, btn); });
      row.appendChild(code); row.appendChild(btn);
      list.appendChild(row);
    });
    $('p-result').hidden = false;
    $('p-copy-all').onclick = function () {
      copyValue(passwords.join('\n'), $('p-copy-all'));
    };
  }

  /* 長さスライダと数値の連動 */
  $('p-length').addEventListener('input', function () { $('p-length-out').textContent = $('p-length').value; });
  $('btn-pgen').addEventListener('click', generate);
  $('p-length-out').textContent = $('p-length').value;
})();
