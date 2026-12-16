// バックグラウンドの service worker。
//
// 役割は 2 つだけ:
//   1. 右クリックメニューに項目を 1 つ登録する
//   2. その項目が押されたら、押されたフレームへ計測用のファイルを注入する
//
// **選択したテキストには触れない。** contextMenus は info.selectionText を
// 渡してくるが、これは Chromium 側で trim され、改行・タブが半角スペースへ
// 置換された値で（render_view_context_menu.cc の AppendSearchProvider）、
// 空白と改行の数え方を設定できる本拡張では答えが変わってしまう。読まない。
// 結果として、選択したテキストが拡張機能のプロセスへ渡ることもない。
//
// MV3 の service worker は用が済むと停止するので、リスナはトップレベルで
// 登録する（イベントで起こしてもらうため）。"type": "module" は使わない。

const MENU_ID = 'fc-count-selection';

// 注入するファイル。依存順に並べる。
//
// content/badge.js・fields.js・main.js は入れない。あちらは Google フォームの
// フォーカス追従バッジ専用で、状態を注入のたびに作り直されると困る。
const INJECT_FILES = [
  'src/common/chip.js',
  'src/common/defaults.js',
  'src/common/counter.js',
  'src/content/position.js',
  'src/selection/select.js',
  'src/selection/popup.js',
  'src/selection/show.js',
];

// 項目は 1 つだけにする。2 つ以上あると Chrome が拡張機能名の親メニューへ
// 自動的にまとめてしまい、1 クリックで終わらなくなる
// （chrome/browser/extensions/context_menu_matcher.cc の items.size() > 1）。
// アイコンは manifest の icons から Chrome が自動で付けるので指定は不要
// （createProperties に icons は無い。あれは Firefox の API）。
function createMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create(
      {
        id: MENU_ID,
        title: chrome.i18n.getMessage('menuCountSelection') || 'FormCounter で文字数を数える',
        // 選択があるときだけ出る。選択なしの右クリックでは邪魔をしない。
        contexts: ['selection'],
      },
      () => {
        // create のエラーは「create 自身のコールバックの中」でしか
        // lastError に現れない。ここで読まないと、失敗したときに
        // "Unchecked runtime.lastError" が出るだけで原因が分からなくなる。
        // removeAll を先に呼んでいるので重複 id では失敗しないはずだが、
        // 失敗したらメニューが出ないので、理由を残す。
        const error = chrome.runtime.lastError;
        if (error) console.error('右クリックメニューを登録できませんでした:', error.message);
      }
    );
  });
}

// 登録は onInstalled だけでよい。メニュー項目は StateStore に永続化され、
// 拡張機能の読み込み時に MenuManager が復元する。onStartup でも create すると
// 復元と競合して duplicate id になりうる。
chrome.runtime.onInstalled.addListener(createMenu);

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID) return;
  if (!tab || typeof tab.id !== 'number' || tab.id < 0) return;

  chrome.scripting
    .executeScript({
      // 右クリックしたフレームへ入れる。iframe の中の選択でも正しい位置に出る。
      target: { tabId: tab.id, frameIds: [typeof info.frameId === 'number' ? info.frameId : 0] },
      files: INJECT_FILES,
    })
    .catch(() => {
      // 注入できない場面は普通にある: chrome:// や Chrome ウェブストア、
      // PDF ビューア、file://（「ファイルの URL へのアクセス」が無効）、
      // クロスオリジン iframe（activeTab はトップフレームのオリジンにしか
      // 付与されない）。いずれもエラーを見せず、静かに何もしない。
    });
});
