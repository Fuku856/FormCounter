// 選択テキストのカウントのテストケース。
//
// selectedTextInField は「値と選択位置を持つただのオブジェクト」を相手に
// するので、実際の input / textarea なしで境界条件を全部試せる。
// computeSelectionPlacement は cases-position.js と同じ流儀の純粋関数。
var FC_CASES_SELECTION = (function () {
  const FC = globalThis.FC;
  const cases = [];
  const t = (name, run, expected) => cases.push({ name, run, expected });

  // --- selectedTextInField ------------------------------------------------

  const field = (value, start, end, tagName = 'TEXTAREA') => ({
    tagName,
    value,
    selectionStart: start,
    selectionEnd: end,
  });

  t('textarea: 選択部分だけを返す', () => FC.selectedTextInField(field('あいうえお', 1, 3)), 'いう');
  t('input: 選択部分だけを返す', () => FC.selectedTextInField(field('abcdef', 2, 5, 'INPUT')), 'cde');

  // 改行が \n のまま保たれること。contextMenus の selectionText は改行を
  // 半角スペースに置換してしまうので、こちらの経路を使う根拠になる。
  t('textarea: 改行が保たれる', () => FC.selectedTextInField(field('あ\nい\nう', 0, 5)), 'あ\nい\nう');

  t('全体を選択', () => FC.selectedTextInField(field('abc', 0, 3)), 'abc');
  t('キャレットだけなら空文字', () => FC.selectedTextInField(field('abc', 2, 2)), '');
  t('start > end は選択なし扱い', () => FC.selectedTextInField(field('abc', 3, 1)), '');

  t('div は対象外', () => FC.selectedTextInField({ tagName: 'DIV' }), null);
  t('null は対象外', () => FC.selectedTextInField(null), null);
  t('selectionStart が null なら対象外',
    () => FC.selectedTextInField(field('abc', null, null, 'INPUT')), null);

  // type="number" / "email" などは selectionStart の読み取り自体が投げる
  t('selectionStart が例外を投げても落ちない', () => {
    const throwing = {
      tagName: 'INPUT',
      value: '123',
      get selectionStart() {
        throw new Error('InvalidStateError');
      },
    };
    return FC.selectedTextInField(throwing);
  }, null);

  t('value が空でも落ちない', () => FC.selectedTextInField(field('', 0, 0)), '');

  // --- computeSelectionPlacement ------------------------------------------

  const rect = (left, top, width, height) => ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  });

  const view = (width, height, top = 0, left = 0) => ({
    left,
    top,
    right: left + width,
    bottom: top + height,
  });

  const POPUP = { width: 60, height: 30 };
  const GAP = 6;
  const EDGE = 8;

  function place(anchor, v, avoid = null, popup = POPUP) {
    return FC.computeSelectionPlacement({ anchor, view: v, popup, gap: GAP, edge: EDGE, avoid });
  }

  {
    // 画面の真ん中あたりの選択: 上に出す
    const a = rect(100, 200, 200, 20);
    const p = place(a, view(1280, 800));
    t('通常: モードは above', () => p.mode, 'above');
    t('通常: 選択範囲の左端そろえ', () => p.x, 100);
    t('通常: 選択範囲の真上', () => p.y, 164); // 200 - 6 - 30
  }

  {
    // 選択が画面上端に近い: 下に回る
    const a = rect(100, 10, 200, 20);
    const p = place(a, view(1280, 800));
    t('上端付近: モードは below', () => p.mode, 'below');
    t('上端付近: 選択範囲の真下', () => p.y, 36); // 10 + 20 + 6
    t('上端付近: 左端そろえのまま', () => p.x, 100);
  }

  {
    // 横向き＋キーボードで可視領域が細い帯。選択が帯より高い。
    const a = rect(40, -20, 560, 150);
    const p = place(a, view(640, 140));
    t('帯状の可視領域: corner へ退避', () => p.mode, 'corner');
    t('corner: 可視領域の左上', () => p.x, 8);
    t('corner: 可視領域の上端', () => p.y, 8);
  }

  {
    // フォーカス追従バッジと重なる位置に出そうになったら反対側へ回る。
    // Google フォームの欄の中で文字を選んだときに起きる。
    const a = rect(100, 200, 200, 20);
    const avoid = { left: 90, top: 160, right: 200, bottom: 200 };
    const p = place(a, view(1280, 800), avoid);
    t('バッジと重なるなら below へ回る', () => p.mode, 'below');
    t('回った先はバッジの下', () => p.y, 226); // 220 + 6
  }

  {
    // 避けようがない場合は重なりを諦めて、収まることを優先する
    const a = rect(100, 200, 200, 20);
    const avoid = { left: 0, top: 0, right: 1280, bottom: 800 };
    const p = place(a, view(1280, 800), avoid);
    t('避けようがなければ above のまま', () => p.mode, 'above');
  }

  {
    // 選択が右端にある場合、ポップアップは可視領域内へ引き戻される
    const a = rect(1270, 300, 10, 20);
    const p = place(a, view(1280, 800));
    t('右端の選択でも可視領域内', () => p.x, 1212); // 1280 - 8 - 60
  }

  {
    // visualViewport のオフセット（キーボードで可視領域が下にずれた状態）
    const a = rect(16, 300, 300, 20);
    const v = view(360, 400, 100);
    const p = place(a, v);
    t('view.top のオフセットを尊重する', () => p.y >= v.top + EDGE, true);
    t('view.bottom を超えない', () => p.y + POPUP.height <= v.bottom - EDGE, true);
  }

  {
    // 可視領域がポップアップより狭い異常ケースでも暴走しない
    const p = place(rect(0, 0, 10, 10), view(20, 20));
    t('極端に狭くても x は有限', () => Number.isFinite(p.x), true);
    t('極端に狭くても y は有限', () => Number.isFinite(p.y), true);
  }

  {
    // 総当たり: 必ず可視領域の内側に収まる
    let allInside = true;
    const views = [view(1280, 800), view(360, 640), view(360, 340), view(640, 140), view(320, 568)];
    const anchors = [
      rect(16, -50, 328, 200),
      rect(16, 0, 328, 20),
      rect(16, 100, 328, 20),
      rect(300, 200, 600, 40),
      rect(0, 500, 300, 300),
      rect(1200, 700, 60, 20),
    ];
    for (const v of views) {
      for (const a of anchors) {
        const p = place(a, v);
        const insideX = p.x >= v.left && p.x + POPUP.width <= v.right;
        const insideY = p.y >= v.top && p.y + POPUP.height <= v.bottom;
        if (!insideX || !insideY) allInside = false;
      }
    }
    t('全組み合わせで可視領域内に収まる', () => allInside, true);
  }

  // --- 内訳と合計の整合 ---------------------------------------------------

  const OFF = { countSpaces: false, countNewlines: false };
  const BOTH = { countSpaces: true, countNewlines: true };

  t('内訳: 通常の文', () => JSON.stringify(FC.countBreakdown('こんにちは 世界\n！')),
    JSON.stringify({ chars: 8, spaces: 1, newlines: 1 }));
  t('内訳: CRLF は改行 1 つ', () => FC.countBreakdown('a\r\nb').newlines, 1);
  t('内訳: 絵文字は 1 文字', () => FC.countBreakdown('👨‍👩‍👧‍👦').chars, 1);
  t('内訳: 空文字', () => JSON.stringify(FC.countBreakdown('')),
    JSON.stringify({ chars: 0, spaces: 0, newlines: 0 }));

  t('合計は内訳から再現できる', () => {
    const texts = ['こんにちは 世界\n！', 'a\r\nb', '  ', '👍🏽 と 🇯🇵\n\n終', ''];
    const settings = [
      OFF,
      { countSpaces: true, countNewlines: false },
      { countSpaces: false, countNewlines: true },
      BOTH,
    ];
    for (const text of texts) {
      for (const s of settings) {
        const b = FC.countBreakdown(text);
        if (FC.totalFromBreakdown(b, s) !== FC.countCharacters(text, s)) return false;
      }
    }
    return true;
  }, true);

  // --- selectionText を使わない根拠（回帰） -------------------------------
  //
  // Chromium は contextMenus に渡す selectionText を trim し、\n \r \t を
  // 半角スペースへ置換する（render_view_context_menu.cc の
  // AppendSearchProvider が params_ を直接書き換えている）。
  // 同じ選択でも、その加工を通すと答えが変わってしまう。

  t('selectionText 相当: 改行がスペースに化けると改行を数えられない',
    () => FC.countCharacters('a\nb', { countNewlines: true }) !==
          FC.countCharacters('a b', { countNewlines: true }), true);

  t('selectionText 相当: CRLF が 2 スペースに化けると 1 文字多くなる',
    () => FC.countCharacters('a  b', { countSpaces: true }) -
          FC.countCharacters('a\r\nb', { countSpaces: true, countNewlines: true }), 1);

  t('selectionText 相当: trim で前後の空白が消える',
    () => FC.countCharacters('  abc  ', { countSpaces: true }) -
          FC.countCharacters('abc', { countSpaces: true }), 4);

  return cases;
})();

if (typeof module !== 'undefined' && module.exports) module.exports = FC_CASES_SELECTION;
