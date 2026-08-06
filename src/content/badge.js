// 文字数バッジの描画。Shadow DOM で Google の CSS から隔離する。
//
// 見た目そのものは src/common/chip.js（FC.CHIP_CSS）が持つ。選択テキストの
// ポップアップと共通で、このファイルは「フォーカス中の欄に 1 個だけ出す」
// という振る舞いの側だけを受け持つ。
//
// このファイルは chrome.scripting.executeScript の注入対象に**入れない**。
// フォーカス追従バッジは Google フォームの content script 専用で、
// 状態（host / badge）を注入のたびに作り直されると困るため。
var FC = (globalThis.FC ||= {});

let host = null;
let badge = null;
let lastText = null;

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
      // これが「Forms の操作を妨げない」の保証。見た目が重なっても
      // 次へ／送信 のタップを物理的に奪えない。
      'pointer-events: none !important',
    ].join(';');

    const root = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = FC.CHIP_CSS;
    badge = document.createElement('div');
    badge.className = 'fc-chip';
    root.append(style, badge);
  }

  // Google 側が body の子を消した場合に備えて入れ直す
  document.body.appendChild(host);
}

/** バッジの実測サイズ。表示前に測るため一時的に可視化する。 */
FC.measureBadge = function () {
  ensureHost();
  const wasVisible = badge.classList.contains('visible');
  if (!wasVisible) {
    badge.style.visibility = 'hidden';
    badge.classList.add('visible');
  }
  const rect = badge.getBoundingClientRect();
  if (!wasVisible) {
    badge.classList.remove('visible');
    badge.style.visibility = '';
  }
  return { width: rect.width, height: rect.height };
};

/** 文字数を反映する（変化がなければ DOM を触らない）。 */
FC.setCount = function (n) {
  ensureHost();
  const text = String(n);
  if (text !== lastText) {
    badge.textContent = text;
    lastText = text;
  }
};

/** 文字サイズを設定する。padding などは em なので追随する。 */
FC.setFontSize = function (px) {
  ensureHost();
  host.style.setProperty('--fc-font', px.toFixed(2) + 'px');
};

FC.showBadgeAt = function (x, y) {
  ensureHost();
  badge.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
  badge.classList.add('visible');
};

FC.hideBadge = function () {
  if (!badge) return;
  badge.classList.remove('visible');
};

// テスト・デバッグ用
FC._badgeElement = () => badge;
