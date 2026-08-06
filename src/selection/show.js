// 選択テキストのカウント（注入の入口）。
//
// service worker がコンテキストメニューのクリックを受けて、このファイルを
// 含む一式を chrome.scripting.executeScript で注入する。注入されたその場で
// 1 回走り、選択範囲のそばに文字数を出す。
//
// 選択したテキストは service worker へ渡さない。ページの分離ワールドの中で
// 整数（合計・空白の数・改行の数）に変換し、そこで捨てる。
// contextMenus の info.selectionText を使わないのも同じ理由と、あちらが
// Chromium 側で trim され改行が半角スペースに置換されているため
// （README のプライバシーと数え方の節を参照）。
//
// 2 回目以降の注入では、モジュールの状態を作り直さずに run() だけを呼ぶ。
// こうしないと、配線済みのイベントリスナが古い状態を掴んだままになる。
(function () {
  const FC = globalThis.FC;

  // 注入の順序が崩れた場合に備える。壊れるより何もしないほうがよい。
  if (
    !FC ||
    !FC.countBreakdown ||
    !FC.totalFromBreakdown ||
    !FC.normalizeSettings ||
    !FC.computeTokens ||
    !FC.isFieldVisible ||
    !FC.selectedTextInField ||
    !FC.computeSelectionPlacement ||
    !FC.showSelectionPopupAt
  ) {
    return;
  }

  if (FC._runSelectionCount) {
    FC._runSelectionCount();
    return;
  }

  // 表示が消えるまでの時間。イベントが一切来ないページで貼り付いたまま
  // 残らないための安全網。
  const AUTO_HIDE_MS = 8000;

  // 数えた結果と、選択範囲の矩形を読み直す手段。文字列は持たない。
  let current = null;
  let hideTimer = null;
  let shownAt = 0;
  let ticking = false;

  // --- 可視領域（main.js と同じ手法） -------------------------------------

  function currentView() {
    const vv = window.visualViewport;
    if (!vv) {
      return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    }
    return {
      left: vv.offsetLeft,
      top: vv.offsetTop,
      right: vv.offsetLeft + vv.width,
      bottom: vv.offsetTop + vv.height,
    };
  }

  const coarsePointer =
    typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;

  // --- 選択範囲の読み取り -------------------------------------------------

  // input / textarea の中の選択は DOM Selection に現れないので、
  // フォーカスしている要素から取り出す。Web Components を使ったページでは
  // document.activeElement がホスト要素を返すため、shadow root を降りる。
  function deepActiveElement() {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) {
      el = el.shadowRoot.activeElement;
    }
    return el;
  }

  function usableRect(rect) {
    if (!rect) return null;
    if (rect.width === 0 && rect.height === 0) return null;
    return rect;
  }

  /**
   * @returns {?{text: string, readAnchor: function(): ?DOMRect}}
   *          readAnchor は再配置のたびに呼ぶ。消えていれば null を返す。
   */
  function readSelection() {
    const el = deepActiveElement();
    const inField = FC.selectedTextInField(el);
    if (inField) {
      // 入力欄の中では選択部分だけの矩形は取れないので、欄そのものを
      // 基準にする。欄の上に出るぶんには読みやすさは変わらない。
      return {
        text: inField,
        readAnchor: () => (el.isConnected ? usableRect(el.getBoundingClientRect()) : null),
      };
    }

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const text = sel.toString();
    if (!text) return null;

    // Range は DOM の変化に追随するので、スクロール後も矩形を読み直せる
    const range = sel.getRangeAt(0).cloneRange();
    return { text, readAnchor: () => usableRect(range.getBoundingClientRect()) };
  }

  // --- 設定 ---------------------------------------------------------------

  function loadSettings(callback) {
    const storage = typeof chrome !== 'undefined' && chrome.storage ? chrome.storage : null;
    if (!storage) {
      callback(FC.DEFAULTS);
      return;
    }
    storage.sync.get(FC.STORAGE_KEY, (stored) => {
      if (chrome.runtime.lastError) {
        callback(FC.DEFAULTS); // 取得できなければ既定値
        return;
      }
      callback(FC.normalizeSettings(stored && stored[FC.STORAGE_KEY]));
    });
  }

  // --- 表示 ---------------------------------------------------------------

  // フォーカス追従バッジが出ている場合の矩形。Google フォームの欄の中で
  // 文字を選ぶと両方出るので、重ならない位置を選ぶための材料にする。
  function badgeRect() {
    if (typeof FC._badgeElement !== 'function') return null;
    const el = FC._badgeElement();
    if (!el || !el.classList.contains('visible')) return null;
    return usableRect(el.getBoundingClientRect());
  }

  function reposition() {
    if (!current) return;

    const anchor = current.readAnchor();
    if (!anchor) {
      hide();
      return;
    }

    const view = currentView();
    if (view.right - view.left <= 0 || view.bottom - view.top <= 0) {
      hide();
      return;
    }

    // 選択範囲がスクロールで画面外へ去ったら消す。ここで返さないと
    // computeSelectionPlacement の clamp が座標を画面の端へ引き戻し、
    // 無関係な場所に数字が貼り付いたまま残る（position.js と同じ理由）。
    if (!FC.isFieldVisible({ field: anchor, view })) {
      hide();
      return;
    }

    const tokens = FC.computeTokens(view, !!(coarsePointer && coarsePointer.matches));

    // 数値と文字サイズの反映を先に行う。どちらも大きさを変えるので、
    // 実測はそのあとでなければならない。
    FC.setSelectionFontSize(tokens.font);
    FC.setSelectionCount({
      total: FC.totalFromBreakdown(current.counts, current.settings),
      spaces: current.counts.spaces,
      newlines: current.counts.newlines,
      settings: current.settings,
    });

    const placement = FC.computeSelectionPlacement({
      anchor,
      view,
      popup: FC.measureSelectionPopup(),
      gap: tokens.gap,
      edge: tokens.edge,
      avoid: badgeRect(),
    });

    FC.showSelectionPopupAt(placement.x, placement.y);
  }

  function schedule() {
    if (!current || ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      reposition();
    });
  }

  function hide() {
    current = null;
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    FC.hideSelectionPopup();
  }

  // --- 消えるきっかけ -----------------------------------------------------

  function wire() {
    const passive = { passive: true };

    document.addEventListener('selectionchange', () => {
      if (!current) return;
      // メニューが閉じた直後にブラウザ側が選択を触って発火させることが
      // あるため、表示した直後の一瞬は無視する。
      if (Date.now() - shownAt < 300) return;
      hide();
    });

    document.addEventListener('pointerdown', hide, { passive: true, capture: true });

    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') hide();
      },
      true
    );

    // capture にすることで、任意の祖先のスクロールを拾える
    document.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule, passive);
    window.addEventListener('orientationchange', schedule, passive);

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', schedule, passive);
      window.visualViewport.addEventListener('scroll', schedule, passive);
    }
  }

  // --- 入口 ---------------------------------------------------------------

  function run() {
    const picked = readSelection();
    if (!picked) return;

    // ここで文字列を整数 3 つに変える。以降、選択したテキストはどこにも
    // 残さない（表示にも再配置にも使わない）。
    const counts = FC.countBreakdown(picked.text);
    const readAnchor = picked.readAnchor;
    picked.text = null;

    loadSettings((settings) => {
      current = { counts, readAnchor, settings };
      shownAt = Date.now();

      // タイマーは reposition より先に張る。選択が既に画面外なら
      // reposition が hide() を呼び、そこでこのタイマーも片付く。
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(hide, AUTO_HIDE_MS);

      reposition();
    });
  }

  wire();
  FC._runSelectionCount = run;
  run();
})();
