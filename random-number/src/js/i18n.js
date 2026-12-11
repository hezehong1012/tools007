/* 国際化(i18n) — 言語メニューと切替。
 * 核心言語は専用URLへ遷移、その他は事前生成した静的
 * 翻訳 JSON（/translations.json）を端末側で適用する。実行時の翻訳 API は使わない。
 * ページ内の翻訳対象は [data-i18n]（本文）と [data-i18n-ph]（placeholder）。
 */
(function () {
  'use strict';
  var BASE = window.__BASE__ || '';
  var CORE = {
    ja: '', en: '/en', 'zh-cn': '/zh-cn', 'zh-tw': '/zh-tw',
    hi: '/hi', id: '/id', 'pt-br': '/pt-br', es: '/es',
    ar: '/ar', vi: '/vi', de: '/de', fr: '/fr'
  };
  var STORE_KEY = 'ransu_locale';
  var DATA_URL = BASE + '/translations.json';

  /* [code, native name] — コア言語＋主要言語（Google Translate 互換コード） */
  var LANGS = [
    ['ja', '日本語', 1], ['en', 'English', 1], ['zh-cn', '简体中文', 1], ['zh-tw', '繁體中文', 1],
    ['af', 'Afrikaans'], ['sq', 'Shqip'], ['am', 'አማርኛ'], ['ar', 'العربية'], ['hy', 'հայերեն'],
    ['az', 'azərbaycan'], ['eu', 'euskara'], ['be', 'беларуская'], ['bn', 'বাংলা'], ['bs', 'bosanski'],
    ['bg', 'български'], ['my', 'မြန်မာ'], ['ca', 'català'], ['ceb', 'Cebuano'], ['ny', 'Chichewa'],
    ['cs', 'čeština'], ['da', 'dansk'], ['de', 'Deutsch'], ['el', 'Ελληνικά'], ['eo', 'Esperanto'],
    ['es', 'español'], ['et', 'eesti'], ['tl', 'Filipino'], ['fi', 'suomi'], ['fr', 'français'],
    ['gl', 'galego'], ['ka', 'ქართული'], ['gu', 'ગુજરાતી'], ['ht', 'Kreyòl ayisyen'], ['ha', 'Hausa'],
    ['haw', 'ʻŌlelo Hawaiʻi'], ['he', 'עברית'], ['hi', 'हिन्दी'], ['hmn', 'Hmong'], ['hr', 'hrvatski'],
    ['hu', 'magyar'], ['is', 'íslenska'], ['ig', 'Igbo'], ['id', 'Bahasa Indonesia'], ['ga', 'Gaeilge'],
    ['it', 'italiano'], ['jv', 'Basa Jawa'], ['kn', 'ಕನ್ನಡ'], ['kk', 'қазақша'], ['km', 'ខ្មែរ'],
    ['rw', 'Kinyarwanda'], ['ko', '한국어'], ['ku', 'Kurdî'], ['ky', 'кыргызча'], ['lo', 'ລາວ'],
    ['la', 'Latina'], ['lv', 'latviešu'], ['lt', 'lietuvių'], ['lb', 'Lëtzebuergesch'], ['mk', 'македонски'],
    ['mg', 'Malagasy'], ['ms', 'Bahasa Melayu'], ['ml', 'മലയാളം'], ['mt', 'Malti'], ['mi', 'te reo Māori'],
    ['mr', 'मराठी'], ['mn', 'монгол'], ['ne', 'नेपाली'], ['no', 'norsk'], ['or', 'ଓଡ଼ିଆ'], ['ps', 'پښتو'],
    ['fa', 'فارسی'], ['pl', 'polski'], ['pt-br', 'Português (Brasil)'], ['pt', 'português'], ['pa', 'ਪੰਜਾਬੀ'], ['ro', 'română'], ['ru', 'русский'],
    ['sm', 'gagana Samoa'], ['sr', 'српски'], ['st', 'Sesotho'], ['sn', 'chiShona'], ['sd', 'سنڌي'],
    ['si', 'සිංහල'], ['sk', 'slovenčina'], ['sl', 'slovenščina'], ['so', 'Soomaali'], ['su', 'Basa Sunda'],
    ['sw', 'Kiswahili'], ['sv', 'svenska'], ['tg', 'тоҷикӣ'], ['ta', 'தமிழ்'], ['tt', 'татарча'],
    ['te', 'తెలుగు'], ['th', 'ไทย'], ['tr', 'Türkçe'], ['uk', 'українська'], ['ur', 'اردو'], ['ug', 'ئۇيغۇرچە'],
    ['uz', 'oʻzbekcha'], ['vi', 'Tiếng Việt'], ['cy', 'Cymraeg'], ['xh', 'isiXhosa'], ['yi', 'ייִדיש'],
    ['yo', 'Yorùbá'], ['yue', '粵語'], ['zu', 'isiZulu']
  ];

  var dict = window.__LOCALE__ || {};
  var override = {};
  var allData = null;

  function getPath(o, path) {
    return path.split('.').reduce(function (a, k) { return (a == null) ? a : a[k]; }, o);
  }
  function t(key) {
    if (override[key] != null) return override[key];
    var v = getPath(dict, key);
    return (v == null) ? key : v;
  }

  function currentCore() {
    if (window.__CORE__) return window.__CORE__;
    var l = document.documentElement.lang.toLowerCase();
    return (l === 'zh-cn' || l === 'zh-tw') ? l : (l === 'en' ? 'en' : 'ja');
  }

  function buildMenu() {
    var menu = document.getElementById('lang-menu');
    if (!menu) return;
    menu.innerHTML = '';
    var core = currentCore();
    LANGS.forEach(function (item) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = item[1];
      if (item[0] === core) b.className = 'current';
      b.addEventListener('click', function () { choose(item[0]); });
      menu.appendChild(b);
    });
  }

  function choose(code) {
    document.getElementById('lang-menu').hidden = true;
    if (Object.prototype.hasOwnProperty.call(CORE, code)) {
      /* 核心言語：対応URLへ。現在のパスを維持 */
      var path = window.location.pathname;
      if (BASE && path.indexOf(BASE) === 0) path = path.slice(BASE.length);
      Object.keys(CORE).forEach(function (c) {
        if (c !== 'ja' && path.indexOf(CORE[c] + '/') === 0) path = path.slice(CORE[c].length);
      });
      if (path === '' || path === '/') path = '/';
      window.location.href = BASE + (CORE[code] || '') + path + window.location.search;
      return;
    }
    applyRemote(code);
  }

  function collectTargets() {
    var nodes = document.querySelectorAll('[data-i18n],[data-i18n-ph]');
    var targets = [];
    nodes.forEach(function (el) {
      var ph = el.hasAttribute('data-i18n-ph');
      var src = ph ? el.getAttribute('placeholder') : el.textContent;
      if (src && src.trim()) targets.push({ el: el, ph: ph, src: src });
    });
    return targets;
  }

  /* 静的 JSON を一度だけ読み込む */
  function loadAll() {
    if (allData) return Promise.resolve(allData);
    return fetch(DATA_URL).then(function (r) {
      if (!r.ok) throw new Error('load fail');
      return r.json();
    }).then(function (list) {
      allData = list;
      return list;
    });
  }

  function applyRemote(code) {
    loadAll().then(function (list) {
      var entry = null;
      for (var i = 0; i < list.length; i++) {
        if (list[i].code === code) { entry = list[i]; break; }
      }
      if (!entry) throw new Error('no lang');
      paint(code, entry.strings);
    }).catch(function () {
      var err = document.getElementById('msg-err');
      if (err) { err.textContent = t('home.err_llm'); err.hidden = false; }
    });
  }

  function paint(code, strings) {
    var targets = collectTargets();
    override = strings || {};
    targets.forEach(function (tg) {
      var key = tg.el.getAttribute('data-i18n') || tg.el.getAttribute('data-i18n-ph');
      var val = strings[key];
      if (val == null) return;
      if (tg.ph) tg.el.setAttribute('placeholder', val);
      else if (tg.el.classList && tg.el.classList.contains('drop-toggle')) tg.el.textContent = val + ' ▾';
      else tg.el.textContent = val;
    });

    /* 収録4言語以外では下部の説明文を出さない */
    var fs = document.querySelector('.foot-summary');
    if (fs) fs.hidden = true;

    try { localStorage.setItem(STORE_KEY, code); } catch (e) {}
    document.documentElement.setAttribute('lang', code);

    if (typeof window.I18n.onLangChange === 'function') {
      try { window.I18n.onLangChange(); } catch (e) {}
    }
  }

  /* 言語ボタン開閉（外側クリックで閉じる） */
  function init() {
    var btn = document.getElementById('lang-btn');
    var menu = document.getElementById('lang-menu');
    if (btn && menu) {
      buildMenu();
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        menu.hidden = !menu.hidden;
      });
      document.addEventListener('click', function (e) {
        if (!menu.hidden && !menu.contains(e.target) && e.target !== btn) menu.hidden = true;
      });
    }
  }

  window.I18n = { t: t, dict: dict, core: currentCore() };
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', init);
  else init();
})();