/* 乱数ジェネくん — ツール本体
 * 乱数はすべて暗号学的 CSPRNG（crypto.getRandomValues）で生成。
 * 剰余演算による偏りを「拒絶サンプリング」で除去し、53bit 精度で扱う。
 * 整数・小数、重複なし、10/16進、並べ替え、CSV/Excel 出力に対応。
 * 数値は端末内でのみ処理され、サーバーへの送信は一切なし。
 */
(function () {
  'use strict';

  var MAX_COUNT = 10000;
  var TWO53 = 0x20000000000000; // 2^53
  var HISTORY_KEY = 'ransu_history_v1';
  function $(id) { return document.getElementById(id); }

  /* 53bit の一様乱数 [0, 2^53) を生成（上位21bit＋下位32bit） */
  function random53() {
    var buf = new Uint32Array(2);
    crypto.getRandomValues(buf);
    return (buf[0] >>> 11) * 0x100000000 + buf[1];
  }

  /* [0, 1) の一様実数 */
  function randomUnit() { return random53() / TWO53; }

  /* [0, n) の範囲で偏りのない整数を返す（拒絶サンプリング） */
  function uniformInt(n) {
    if (!Number.isSafeInteger(n) || n <= 0) throw new Error('invalid range');
    var limit = Math.floor(Number.MAX_SAFE_INTEGER / n) * n;
    var x;
    do { x = random53(); } while (x >= limit);
    return x % n;
  }

  function pickOne(min, max) { return min + uniformInt(max - min + 1); }

  /* 区間内の一様な小数を返し、指定桁で丸める */
  function pickDecimal(min, max, dec) {
    var v = min + randomUnit() * (max - min);
    var f = Math.pow(10, dec);
    return Math.round(v * f) / f;
  }

  /* 重複なしで count 個を抽出 */
  function pickUnique(min, max, count) {
    var span = max - min + 1;
    if (count > span) throw new Error('count-over');
    var out = [];
    if (span <= 100000 || count / span > 0.2) {
      /* Fisher–Yates 部分シャッフル */
      var pool = new Array(span);
      for (var i = 0; i < span; i++) pool[i] = min + i;
      for (i = 0; i < count; i++) {
        var j = i + uniformInt(span - i);
        var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
        out.push(pool[i]);
      }
    } else {
      var seen = new Set();
      while (out.length < count) {
        var v = pickOne(min, max);
        if (!seen.has(v)) { seen.add(v); out.push(v); }
      }
    }
    return out;
  }

  function sortNumeric(arr, order) {
    if (order === 'none') return arr;
    var copy = arr.slice();
    copy.sort(function (a, b) { return order === 'asc' ? a - b : b - a; });
    return copy;
  }

  function numValue(id) {
    var v = parseFloat($(id).value);
    return isFinite(v) ? v : NaN;
  }

  var state = { mode: 'range', values: [], formatted: [], label: '' };

  function showError(msg) {
    var e = $('msg-err');
    e.textContent = msg;
    e.hidden = false;
    $('out-box').hidden = true;
  }
  function clearError() { $('msg-err').hidden = true; }

  function generate() {
    clearError();
    var values, label, dec = 0;
    try {
      if (state.mode === 'dice') {
        var faces = numValue('d-faces');
        var dCount = numValue('d-count');
        if (!Number.isSafeInteger(faces) || faces < 2) throw new Error('サイコロの面数は2以上の整数にしてください。');
        if (!Number.isSafeInteger(dCount) || dCount < 1 || dCount > MAX_COUNT)
          throw new Error('個数は1〜' + MAX_COUNT + '個の間で指定してください。');
        values = [];
        for (var k = 0; k < dCount; k++) values.push(pickOne(1, faces));
        label = dCount + 'D' + faces;
      } else {
        var isDecimal = $('r-valtype').value === 'decimal';
        var min = numValue('r-min');
        var max = numValue('r-max');
        var count = numValue('r-count');
        if (!isFinite(min) || !isFinite(max)) throw new Error('最小値・最大値には数値を入力してください。');
        if (min > max) throw new Error('最小値は最大値以下にしてください。');
        if (!Number.isSafeInteger(count) || count < 1 || count > MAX_COUNT)
          throw new Error('個数は1〜' + MAX_COUNT + '個の間で指定してください。');

        if (isDecimal) {
          dec = parseInt($('r-dec').value, 10);
          if (!Number.isSafeInteger(dec) || dec < 0 || dec > 10)
            throw new Error('小数の桁数は0〜10の間で指定してください。');
          values = [];
          for (var d = 0; d < count; d++) values.push(pickDecimal(min, max, dec));
          label = min + '〜' + max + ' から' + count + '個の小数（' + dec + '桁）';
        } else {
          min = Math.trunc(min); max = Math.trunc(max);
          var unique = $('r-unique').checked;
          if (unique) {
            if (count > max - min + 1) throw new Error('重複なしの場合、個数は範囲の幅（' + (max - min + 1) + '）以下にしてください。');
            values = pickUnique(min, max, count);
          } else {
            values = [];
            for (var m = 0; m < count; m++) values.push(pickOne(min, max));
          }
          label = min + '〜' + max + ' から' + count + '個' + (unique ? '（重複なし）' : '');
        }
      }
    } catch (err) {
      showError(err.message);
      return;
    }

    /* 並べ替え（数値順） */
    var order = state.mode === 'range' ? $('r-sort').value : 'none';
    values = sortNumeric(values, order);

    var valType = $('r-valtype').value;
    var isHex = state.mode === 'range' && valType === 'integer' && $('r-base').value === '16';
    var isDecimal = valType === 'decimal';

    state.values = values;
    state.formatted = values.map(function (v) {
      if (isHex) return v.toString(16).toUpperCase();
      if (isDecimal) return v.toFixed(dec);
      return String(v);
    });
    state.label = label;
    renderOutput(isHex, isDecimal);
    saveHistory(label, state.formatted.slice(0, 20));
  }

  function renderOutput(isHex, isDecimal) {
    var box = $('out-box');
    var nums = $('out-numbers');
    nums.innerHTML = '';
    var frag = document.createDocumentFragment();
    state.formatted.forEach(function (t) {
      var s = document.createElement('span');
      s.textContent = isHex ? '0x' + t : t;
      frag.appendChild(s);
    });
    nums.appendChild(frag);

    var summary = $('out-summary');
    if (state.mode === 'dice') {
      var total = state.values.reduce(function (a, b) { return a + b; }, 0);
      summary.textContent = '合計 ' + total + ' / 平均 ' + (Math.round((total / state.values.length) * 100) / 100);
    } else {
      summary.textContent = label_text(isDecimal);
    }
    box.hidden = false;
    $('btn-copy').disabled = false;
    $('btn-csv').disabled = false;
    $('btn-xls').disabled = false;
  }
  function label_text() { return state.label + 'を生成しました（' + state.formatted.length + '件）'; }

  function copyText() {
    var text = state.formatted.join('\n');
    var done = $('copy-state');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        done.textContent = 'コピーしました'; setTimeout(function () { done.textContent = ''; }, 1800);
      }).catch(function () { fallbackCopy(text, done); });
    } else { fallbackCopy(text, done); }
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); done.textContent = 'コピーしました'; setTimeout(function () { done.textContent = ''; }, 1800); }
    catch (e) { showError('コピーできませんでした。手動で選択してください。'); }
    document.body.removeChild(ta);
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function downloadCsv() {
    var lines = ['value'];
    state.formatted.forEach(function (t) { lines.push(t); });
    var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, 'random-numbers.csv');
  }

  function xmlEscape(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  }

  /* Excel（SpreadsheetML 2003 XML・.xls）で出力 */
  function downloadExcel() {
    var rows = state.formatted.map(function (t) {
      return '<Row><Cell><Data ss:Type="String">' + xmlEscape(t) + '</Data></Cell></Row>';
    });
    var xml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ' +
      'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" ' +
      'xmlns:x="urn:schemas-microsoft-com:office:excel">' +
      '<Worksheet ss:Name="Random"><Table>' +
      '<Row><Cell><Data ss:Type="String">value</Data></Cell></Row>' +
      rows.join('') +
      '</Table></Worksheet></Workbook>';
    var blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' });
    downloadBlob(blob, 'random-numbers.xls');
  }

  /* 履歴（localStorage） */
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; }
    catch (e) { return []; }
  }
  function saveHistory(label, values) {
    var h = loadHistory();
    h.unshift({ at: new Date().toLocaleString('ja-JP'), label: label, values: values });
    h = h.slice(0, 10);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(h));
    renderHistory(h);
  }
  function renderHistory(h) {
    var list = $('hist-list');
    list.innerHTML = '';
    if (!h.length) { list.innerHTML = '<li class="note">まだ履歴はありません。</li>'; return; }
    h.forEach(function (item) {
      var li = document.createElement('li');
      li.textContent = item.at + ' — ' + item.label + '：' + item.values.join(', ') +
        (item.values.length < state.values.length ? ' …' : '');
      list.appendChild(li);
    });
  }

  function setMode(mode) {
    state.mode = mode;
    $('mode-range').setAttribute('aria-selected', mode === 'range' ? 'true' : 'false');
    $('mode-dice').setAttribute('aria-selected', mode === 'dice' ? 'true' : 'false');
    $('panel-range').hidden = mode !== 'range';
    $('panel-dice').hidden = mode !== 'dice';
    clearError();
  }

  function applyValType() {
    var isDecimal = $('r-valtype').value === 'decimal';
    $('field-dec').hidden = !isDecimal;
    $('field-int-opts').hidden = isDecimal;
  }

  /* イベント登録 */
  $('mode-range').addEventListener('click', function () { setMode('range'); });
  $('mode-dice').addEventListener('click', function () { setMode('dice'); });
  $('r-valtype').addEventListener('change', applyValType);
  $('btn-gen').addEventListener('click', generate);
  $('btn-copy').addEventListener('click', copyText);
  $('btn-csv').addEventListener('click', downloadCsv);
  $('btn-xls').addEventListener('click', downloadExcel);
  $('btn-lottery').addEventListener('click', function () {
    $('r-valtype').value = 'integer'; applyValType();
    $('r-min').value = 1; $('r-max').value = 100; $('r-count').value = 10;
    $('r-unique').checked = true; setMode('range');
  });
  $('btn-clear-hist').addEventListener('click', function () {
    localStorage.removeItem(HISTORY_KEY); renderHistory([]);
  });
  $('btn-copy').disabled = true;
  $('btn-csv').disabled = true;
  $('btn-xls').disabled = true;
  renderHistory(loadHistory());
})();
