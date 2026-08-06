// 選択テキストのカウントで使う純粋関数。
//
// position.js と同じ方針で、DOM にも window にも触れない。入力欄の選択の
// 取り出しは「値と選択位置を持つただのオブジェクト」を相手にするので、
// ブラウザなしで境界条件（type=number、キャレットだけ、改行を含む選択）を
// 全部テストできる。
//
// IIFE で包んであるのは、chrome.scripting.executeScript による再注入で
// トップレベル宣言が衝突しないようにするため（counter.js の冒頭を参照）。
(function () {
  var FC = (globalThis.FC ||= {});

  /**
   * 入力欄（input / textarea）の中で選択されている部分を取り出す。
   *
   * なぜ必要か: input / textarea の中の選択は DOM Selection に現れない。
   * window.getSelection().toString() は空文字を返すので、欄の中を選んで
   * 右クリックした場合はこちらの経路で拾うしかない。
   *
   * 返す値で呼び出し側が分岐できるようにしてある:
   *   null … この要素は対象外（DOM Selection 側を見るべき）
   *   ''   … 対象だが選択されていない（キャレットがあるだけ）
   *   文字列 … 選択部分
   *
   * el.value の改行は \n に正規化済みなので、CRLF が混ざることはない。
   * これは contextMenus の info.selectionText を使わない理由の 1 つでもある
   * （あちらは改行が半角スペースに置換され、CRLF は 2 文字に化ける）。
   *
   * @param {{tagName:string, value:string, selectionStart:?number, selectionEnd:?number}|null} el
   * @returns {?string}
   */
  FC.selectedTextInField = function (el) {
    if (!el) return null;
    if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return null;

    let start;
    let end;
    try {
      // type="number" / "email" / "date" などは selectionStart の読み取り
      // そのものが InvalidStateError を投げる（HTML 仕様）。
      start = el.selectionStart;
      end = el.selectionEnd;
    } catch (e) {
      return null;
    }

    if (typeof start !== 'number' || typeof end !== 'number') return null;

    // キャレットがあるだけなら選択ではない。逆順（end < start）は
    // ブラウザが正規化するので起きないが、来ても選択なしとして扱う。
    if (end <= start) return '';

    return String(el.value == null ? '' : el.value).slice(start, end);
  };

  /**
   * 選択範囲のそばにポップアップを置く座標を決める。
   *
   * 既定を「選択範囲の上・左端そろえ」にしてあるのは、フォーカス追従バッジが
   * 「欄の右端そろえ」だから。Google フォームの欄の中で文字を選ぶと 2 つの
   * 数字が同時に出るので、左右に分かれていないと どちらが何の数字か分からない。
   * それでも重なる場合のために avoid を受け取る。
   *
   * @param {object} args
   * @param {{top:number,right:number,bottom:number,left:number}} args.anchor
   *        選択範囲（または入力欄）の矩形
   * @param {{left:number,top:number,right:number,bottom:number}} args.view 可視領域
   * @param {{width:number,height:number}} args.popup ポップアップの実測サイズ
   * @param {number} args.gap  選択範囲との間隔
   * @param {number} args.edge 可視領域の縁からの最小余白
   * @param {?{top:number,right:number,bottom:number,left:number}} args.avoid
   *        重ねたくない矩形（フォーカス追従バッジ）。無ければ null
   * @returns {{x:number, y:number, mode:'above'|'below'|'corner'}}
   */
  FC.computeSelectionPlacement = function ({ anchor, view, popup, gap, edge, avoid }) {
    const clamp = FC.clamp;
    const L = view.left + edge;
    const T = view.top + edge;
    const R = view.right - edge;
    const B = view.bottom - edge;

    // 候補の生成。corner は可視領域の左上への退避で、必ず画面内に入る。
    function candidate(mode) {
      let x = anchor.left;
      let y;
      if (mode === 'above') y = anchor.top - gap - popup.height;
      else if (mode === 'below') y = anchor.bottom + gap;
      else {
        x = L;
        y = T;
      }
      // 縦に入るかどうかは clamp する前の値で判定する。clamp したあとでは
      // どの候補も「入っている」ことになってしまい、選び分けられない。
      const fits = mode === 'corner' || (y >= T && y + popup.height <= B);
      return {
        fits,
        x: clamp(x, L, Math.max(L, R - popup.width)),
        y: clamp(y, T, Math.max(T, B - popup.height)),
        mode,
      };
    }

    function hitsAvoid(c) {
      if (!avoid) return false;
      return (
        c.x < avoid.right &&
        c.x + popup.width > avoid.left &&
        c.y < avoid.bottom &&
        c.y + popup.height > avoid.top
      );
    }

    const order = ['above', 'below', 'corner'];

    // 1 巡目: 収まる かつ 避けたい矩形に重ならない
    for (const mode of order) {
      const c = candidate(mode);
      if (c.fits && !hitsAvoid(c)) return { x: c.x, y: c.y, mode: c.mode };
    }

    // 2 巡目: 重なりは諦めて、収まることだけを見る。
    // corner は常に fits なので、ここで必ず答えが決まる。
    for (const mode of order) {
      const c = candidate(mode);
      if (c.fits) return { x: c.x, y: c.y, mode: c.mode };
    }

    // 到達しない（corner が常に fits）が、戻り値の型を保証しておく
    const c = candidate('corner');
    return { x: c.x, y: c.y, mode: c.mode };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = FC;
})();
