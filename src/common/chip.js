// 画面に重ねるチップの意匠。Shadow DOM の中へ流し込む CSS を 1 か所に持つ。
//
// 使う側は 2 つある。フォーカス追従バッジ（content/badge.js）と、
// 選択テキストのポップアップ（selection/popup.js）。どちらも「ページの上に
// 数字を重ねる」という同じ問題を解いているので、意匠を分けても良いことがない。
//
// IIFE で包んであるのは、chrome.scripting.executeScript による再注入で
// トップレベル宣言が衝突しないようにするため（counter.js の冒頭を参照）。
(function () {
  var FC = (globalThis.FC ||= {});

  // prefers-color-scheme は使わない。あれは OS／ブラウザの設定しか教えて
  // くれず、実際の背景色を教えてくれないため:
  //   - フォームのテーマは「作成者」が選ぶもので、利用者の OS 設定とは無関係
  //   - Android の Auto Dark Theme は無通知でページを暗転させる
  //   - 選択テキストのカウントは任意のサイトの上に出る（背景は何でもありうる）
  //
  // 代わりに、どんな背景でも読める 1 つの意匠にする（地図ラベルや動画の
  // タイムスタンプと同じ手法）: 暗い半透明チップ＋白文字＋二重リング。
  //   内側の明るいリング → 暗い背景から分離する
  //   外側の暗いリング   → 明るい背景から分離する
  // 白文字のコントラスト比: 白背景 5.17:1 (AA) / 黒背景 18.9:1 (AAA)
  FC.CHIP_CSS = `
.fc-chip {
  all: initial;
  position: fixed;
  top: 0;
  left: 0;
  display: block;
  box-sizing: border-box;
  direction: ltr;
  pointer-events: none;
  visibility: hidden;
  will-change: transform;

  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  font-weight: 500;
  font-size: var(--fc-font, 12px);
  line-height: 1;
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;

  padding: 0.30em 0.55em;
  border-radius: 0.45em;
  min-width: 1.6em;
  text-align: center;
  white-space: nowrap;

  color: #fff;
  background: rgba(24, 26, 30, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.45);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35), 0 1px 4px rgba(0, 0, 0, 0.30);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55);
  -webkit-backdrop-filter: blur(3px) saturate(1.15);
  backdrop-filter: blur(3px) saturate(1.15);

  contain: layout style paint;
}

.fc-chip.visible { visibility: visible; }

/* 内訳の行（選択テキストのポップアップだけが使う）。
   合計に含まれている項目には "+" を付け、含まれていない項目は薄くする。
   記号と濃さの二重の手がかりにしてあるのは、opacity だけだと
   「ただの補足」に見えてしまい、設定との対応が読み取れないため。 */
.fc-chip__sub {
  display: block;
  margin-top: 0.32em;
  font-size: 0.78em;
  font-weight: 400;
}

.fc-chip__sub .fc-off { opacity: 0.45; }
.fc-chip__sub .fc-sep { opacity: 0.45; padding: 0 0.45em; }

/* Windows ハイコントラスト */
@media (forced-colors: active) {
  .fc-chip {
    forced-color-adjust: none;
    background: Canvas;
    color: CanvasText;
    border-color: CanvasText;
    box-shadow: none;
    text-shadow: none;
  }
  /* 半透明が効かない環境でも「含む／含まない」が分かるようにする。
     "+" の有無だけが残る手がかりになる。 */
  .fc-chip__sub .fc-off,
  .fc-chip__sub .fc-sep { opacity: 1; }
}

/* 「動きを減らす」設定では位置の補間をしない（元々していないが明示） */
@media (prefers-reduced-motion: reduce) {
  .fc-chip { transition: none; }
}
`;

  if (typeof module !== 'undefined' && module.exports) module.exports = FC;
})();
