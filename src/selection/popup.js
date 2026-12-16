// 選択テキストの文字数ポップアップ（描画）。
//
// フォーカス追従バッジ（content/badge.js）とは別のホスト・別の Shadow root に
// する。あちらのモジュール状態は「フォーカス中の欄に 1 個」専用で、同じ要素へ
// 書き込むと次の rAF で数字を上書きされてしまうため。意匠は FC.CHIP_CSS を
// 共有しているので、見た目は 1 つの拡張機能として揃う。
//
// IIFE ＋ 冒頭のガードで、二度目の注入では何もしない。こうしておくと
// host / chip といったモジュール状態が注入をまたいで生き残り、
// ホストが 2 個生えることがない。
(function () {
  var FC = (globalThis.FC ||= {});
  if (FC.showSelectionPopupAt) return;

  let host = null;
  let chip = null;
  let main = null;
  let sub = null;
  // 直近に描いた内容。再配置のたびに同じものを組み直さないための目印
  // （badge.js の lastText と同じ考え方）。
  let lastRendered = null;

  // 拡張機能として読み込まれていない環境（fixture ページなど）では
  // chrome.i18n が無いので、既定の日本語をそのまま使う。
  function msg(key, fallback) {
    try {
      if (typeof chrome !== 'undefined' && chrome.i18n) {
        const text = chrome.i18n.getMessage(key);
        if (text) return text;
      }
    } catch (e) {
      /* 取れなければ既定値 */
    }
    return fallback;
  }

  function ensureHost() {
    if (host && host.isConnected) return;

    if (!host) {
      host = document.createElement('div');
      // ホスト自体は「大きさゼロの入れ物」。position: fixed の座標系を
      // 壊さないよう、transform / filter / contain は絶対に付けない。
      host.style.cssText = [
        'all: initial !important',
        'position: fixed !important',
        'top: 0 !important',
        'left: 0 !important',
        'width: 0 !important',
        'height: 0 !important',
        'overflow: visible !important',
        'z-index: 2147483647 !important',
        // 数字が何かの上に重なっても、そのボタンやリンクを押せなくならない。
        'pointer-events: none !important',
      ].join(';');

      const root = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = FC.CHIP_CSS;

      chip = document.createElement('div');
      chip.className = 'fc-chip';
      // 明示的な操作の結果として出るので、読み上げでも結果が分かるようにする
      chip.setAttribute('role', 'status');

      main = document.createElement('span');
      sub = document.createElement('span');
      sub.className = 'fc-chip__sub';

      chip.append(main, sub);
      root.append(style, chip);
      lastRendered = null;
    }

    // ページ側が body の子を消した場合に備えて入れ直す。
    // body が無い文書（XML / SVG など）でも動くようにしておく。
    (document.body || document.documentElement).appendChild(host);
  }

  // 「空白 +3」「改行 2」のような 1 項目。合計に含まれているものには "+" を
  // 付け、含まれていないものは薄くする（CHIP_CSS の .fc-off）。
  function item(label, n, counted) {
    const span = document.createElement('span');
    if (!counted) span.className = 'fc-off';
    span.textContent = `${label} ${counted ? '+' : ''}${n}`;
    return span;
  }

  /**
   * 文字数と内訳を反映する。
   *
   * @param {object} args
   * @param {number} args.total 現在の設定での文字数（FC.countCharacters と一致する）
   * @param {number} args.spaces   選択に含まれる空白の数
   * @param {number} args.newlines 選択に含まれる改行の数
   * @param {{countSpaces:boolean, countNewlines:boolean}} args.settings
   */
  FC.setSelectionCount = function ({ total, spaces, newlines, settings }) {
    ensureHost();

    // 表示中、数字も内訳も変わらない（テキストを保持しない設計なので
    // 数え直しが起きない）。スクロールのたびに span を作り直さないよう、
    // 中身が同じなら DOM を触らずに戻る。
    const signature = [total, spaces, newlines, !!settings.countSpaces, !!settings.countNewlines].join('|');
    if (signature === lastRendered) return;
    lastRendered = signature;

    main.textContent = String(total);

    sub.textContent = '';
    const parts = [];
    if (spaces > 0) parts.push(item(msg('selSpaces', '空白'), spaces, !!settings.countSpaces));
    if (newlines > 0) {
      parts.push(item(msg('selNewlines', '改行'), newlines, !!settings.countNewlines));
    }

    // 空白も改行も無い選択では内訳の行を出さない（数字だけになる）
    parts.forEach((el, i) => {
      if (i > 0) {
        const sep = document.createElement('span');
        sep.className = 'fc-sep';
        sep.textContent = '・';
        sub.appendChild(sep);
      }
      sub.appendChild(el);
    });
  };

  /** 文字サイズを設定する。padding などは em なので追随する。 */
  FC.setSelectionFontSize = function (px) {
    ensureHost();
    host.style.setProperty('--fc-font', px.toFixed(2) + 'px');
  };

  /** 実測サイズ。表示前に測るため一時的に可視化する。 */
  FC.measureSelectionPopup = function () {
    ensureHost();
    const wasVisible = chip.classList.contains('visible');
    if (!wasVisible) {
      chip.style.visibility = 'hidden';
      chip.classList.add('visible');
    }
    const rect = chip.getBoundingClientRect();
    if (!wasVisible) {
      chip.classList.remove('visible');
      chip.style.visibility = '';
    }
    return { width: rect.width, height: rect.height };
  };

  FC.showSelectionPopupAt = function (x, y) {
    ensureHost();
    chip.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    chip.classList.add('visible');
  };

  FC.hideSelectionPopup = function () {
    if (!chip) return;
    chip.classList.remove('visible');
  };

  FC.isSelectionPopupVisible = function () {
    return !!(chip && chip.classList.contains('visible'));
  };

  // テスト・デバッグ用
  FC._selectionPopupElement = () => chip;
})();
