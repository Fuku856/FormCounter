// 文字数のカウント（純粋関数）。
//
// DOM に一切触れないので、ブラウザなしでテーブル駆動テストができる。
//
// 全体を IIFE で包むのは、このファイルが content script としてだけでなく
// chrome.scripting.executeScript でも注入されるため。同じ分離ワールドへ
// 二度目の注入が起きたとき、トップレベルの const は「既に宣言済み」で
// SyntaxError になり、ファイルが 1 行も実行されない。関数で包めば起きない。
(function () {
  var FC = (globalThis.FC ||= {});

  // 書記素クラスタ 1 つが「まるごと改行か / まるごと空白か」を判定する。
  // 分割してから分類するので、途中一致の g フラグ版ではなく全体一致で使う。
  //
  // NEWLINE_SEG の + は CRLF のため。CRLF は 1 クラスタなので、改行 1 つ =
  // 1 文字として数えられる。空白のほうは連続が 1 クラスタになることはない
  // （UAX #29）ので、SPACE_SEG は 1 文字ぶんだけを見る。
  //
  // SPACE_SEG が \s 由来で自動的に含むもの:
  //   U+0020 半角スペース / U+3000 全角スペース（日本語で最重要）/ U+0009 タブ /
  //   U+00A0 NBSP / U+2000-U+200A 各種の組版スペース / U+202F / U+205F / U+FEFF /
  //   U+2028 行区切り / U+2029 段落区切り
  // 含まないもの: U+200B ゼロ幅スペース（\s に非含有。幅ゼロなので放置）
  const NEWLINE_SEG = /^[\r\n]+$/;
  const SPACE_SEG = /^[^\S\r\n]$/;

  // 絵文字は絵柄 1 つで 1 文字。RGI_Emoji は肌色修飾・ZWJ 合成・異体字セレクタ
  // （❤️）・keycap（1️⃣）・国旗（🇯🇵）を「1 つの絵文字」としてまとめて拾う。
  // v フラグ必須（Chrome 112+ / Node 20+。manifest の minimum_chrome_version 参照）。
  const EMOJI = /^\p{RGI_Emoji}$/v;

  // 書記素クラスタへの分割器。入力のたびに呼ばれるので使い回す。
  // 分割結果はロケールに依存しないので undefined でよい。
  const SEGMENTER = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

  /**
   * 内訳を数える。設定を見ないので、同じ入力なら常に同じ結果になる。
   *
   * 設定の反映を countCharacters に切り離してあるのは、選択テキストの
   * ポップアップが「空白 3・改行 2」の内訳を併記するため。数え方の本体が
   * 1 か所しかないので、内訳と合計が食い違うことがない。
   *
   * @param {string} text
   * @returns {{chars:number, spaces:number, newlines:number}}
   *          chars は空白でも改行でもない文字の数
   */
  FC.countBreakdown = function (text) {
    const result = { chars: 0, spaces: 0, newlines: 0 };
    if (!text) return result;

    // 空白・改行は「除去してから分割」ではなく「分割してから分類」する。
    // 先に除去すると、離れていた文字が隣接して新しいクラスタが生まれてしまう
    // （例: 🇯 と 🇵 が空白を挟んで並ぶと、除去後に国旗 🇯🇵 へ結合して 1 になる）。
    // 元の文字列をそのまま分割すれば結合は起きない。
    for (const { segment } of SEGMENTER.segment(text)) {
      if (NEWLINE_SEG.test(segment)) {
        result.newlines += 1;
        continue;
      }
      if (SPACE_SEG.test(segment)) {
        result.spaces += 1;
        continue;
      }
      // 1 符号単位なら、コードポイント数も絵文字判定も必ず 1 になる
      // （⌚ のような単体絵文字でもどちらの規則でも 1）。判定も配列生成も要らない。
      // 通常の日本語・英数はすべてここを通るので、この短絡が効く。
      if (segment.length === 1) {
        result.chars += 1;
        continue;
      }

      // 絵文字クラスタは中身が何コードポイントでも 1。
      // それ以外はコードポイント数。text.length（UTF-16 符号単位）と違い、
      // 𠮷 のような追加面の文字を 1 と数える一方、か + 濁点のような
      // 非絵文字の合成は見た目 1 文字でも 2 のまま据え置く。
      result.chars += EMOJI.test(segment) ? 1 : Array.from(segment).length;
    }
    return result;
  };

  /**
   * 内訳に設定を当てはめて合計を出す。
   *
   * 選択テキストのポップアップは内訳を先に数えてから設定を読むので、
   * 文字列を持たないままここで合計を出せる必要がある。
   *
   * @param {{chars:number, spaces:number, newlines:number}} b
   * @param {{countSpaces: boolean, countNewlines: boolean}} settings
   * @returns {number}
   */
  FC.totalFromBreakdown = function (b, settings) {
    return (
      b.chars +
      (settings && settings.countSpaces ? b.spaces : 0) +
      (settings && settings.countNewlines ? b.newlines : 0)
    );
  };

  /**
   * @param {string} text 入力欄の内容
   * @param {{countSpaces: boolean, countNewlines: boolean}} settings
   * @returns {number} 文字数（絵文字は絵柄 1 つを 1、それ以外はコードポイント数）
   */
  FC.countCharacters = function (text, settings) {
    return FC.totalFromBreakdown(FC.countBreakdown(text), settings);
  };

  // Node からもテストできるように（ブラウザ・content script では無害）
  if (typeof module !== 'undefined' && module.exports) module.exports = FC;
})();
