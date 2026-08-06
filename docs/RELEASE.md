# リリース手順

配布物は **zip** です。展開したフォルダを
「パッケージ化されていない拡張機能を読み込む」で指定して使います。

`.crx` を配らない理由は [なぜ zip なのか](#なぜ-zip-なのか) を参照してください。

## 手順

[Actions → Release](https://github.com/Fuku856/FormCounter/actions/workflows/release.yml)
→ **Run workflow** で、実行元のブランチとタグ名を選ぶだけです。

| | 選ぶもの | 起きること |
| --- | --- | --- |
| 正式リリース | Use workflow from: `main`<br>tag: `v0.2.1` | manifest の version を `0.2.1` に更新して main にコミットし、タグを作って **正式版**の Release を出す |
| プレリリース | Use workflow from: `dev`<br>tag: `v0.1.1` | manifest の version を `0.1.1` に更新して dev にコミットし、タグを作って **プレリリース**（Pre-release）の Release を出す |
| ベータなど | Use workflow from: `main` または `dev`<br>tag: `v0.3.0-beta` | manifest の version は数字部分だけ（`0.3.0`）に更新し、git タグ・Release タイトルは入力どおり `v0.3.0-beta` のままプレリリースとして出す |
| やり直す | 元にしたブランチ<br>tag: 既存のタグ名 | 何も書き換えず、そのタグの内容で zip を作り直して差し替える（プレリリース／正式リリースの区分は最初に作ったときのまま変わらない） |

プレリリースになるのは次のどちらかです。

- **Use workflow from が `main` 以外**（dev など）
- **タグに `-beta` `-rc.1` のようなサフィックスが付いている**（ブランチは問わない）

manifest.json の `version` は Chrome の仕様で数字とドットのみ（例: `0.3.0`）と決まっており、
`-beta` のような文字は書けません。そのためタグの `-` 以降は git タグ名と Release タイトルに
だけ残し、manifest には数字部分だけを反映します。プレリリースかどうかは
バージョン文字列ではなく GitHub Release の Pre-release フラグで表現します。

> **`chrome://extensions` の表示上は区別できません。** `v0.3.0-beta` も
> `v0.3.0-beta1` も最終の `v0.3.0` も、manifest の version はすべて `0.3.0` になり、
> インストール後の見た目は同じです（Chrome の version フィールドが数字専用のため）。
> zip のファイル名（`formcounter-0.3.0-beta.zip` など）と GitHub Release だけが、
> どのビルドかを区別する手がかりです。

zip の**ファイル名**はサフィックスを含めたタグそのまま
（例: `formcounter-0.3.0-beta.zip` / `formcounter-0.3.0-beta1.zip` / `formcounter-0.3.0.zip`）
にしているので、複数のベータを手元に並べても上書きし合いません。

version の更新・コミット・タグ付けはワークフローが行うので、手元での準備は要りません。
手元で先に `bump-version.js` を実行してあった場合は、それを尊重してそのまま進みます。

**実行後は手元で `git pull` してください。**実行元のブランチにコミットが積まれています。

> dev の manifest version は main の正式リリース系列（例: `0.2.x`）とは
> 別に進んでいます。dev からタグを打つときは、dev 側の現在の version より
> 大きい番号を選んでください（正式リリースの番号と前後しても構いません。
> プレリリースは別枠として Releases 一覧に「Pre-release」表示で並びます）。

### 確認

- [ ] Release に `formcounter-<タグ>.zip` が添付されている
- [ ] プレリリースの場合、Releases 一覧で「Pre-release」と表示されている
- [ ] 展開したフォルダを読み込んで、Google フォームで動く
      （[docs/VERIFICATION.md](VERIFICATION.md)）

## 端末への導入・更新

zip を展開したフォルダを `chrome://extensions` の
「パッケージ化されていない拡張機能を読み込む」で指定します。
一度読み込めば Chrome を再起動しても残ります。

更新するときは、**同じフォルダの中身を新しい zip の中身で置き換えてから**
拡張機能カードの再読み込みボタンを押してください。フォルダのパスが変わると
別の拡張として扱われ、設定が引き継がれません。

## つまずきやすいところ

- **現在の version 以下のタグ名を入れると失敗します。**
  バージョンを下げると、どの zip が新しいのか分からなくなるためです。
  比較対象は「実行元に選んだブランチの manifest」なので、main と dev の
  version は独立に管理されています。
- **新しいタグを作るときは、タグではなくブランチ（main または dev）から実行してください。**
  コミットを積むため、タグを選んで実行すると失敗します。
  やり直し（既存タグ）のときはコミットしないので、どちらから実行しても構いません。
- **実行後の `git pull` を忘れると、次の作業で衝突します。**

## なぜ zip なのか

Chrome は Web Store 外の `.crx` を、インストール自体は受け付けるものの
直後に無効化し、標準プロファイルでは再有効化できません
（「この拡張機能は Chrome Web Store で提供されていません」の警告とともに
トグルが灰色になります）。ポリシーによる強制インストールは
Active Directory / Azure AD 参加または Chrome Enterprise Core 登録が条件で、
個人の Windows Home では使えません。

そのため自動更新は諦め、zip + 手動リロードにしています。
自動更新が必要になったら、Chrome ウェブストアへの**限定公開**が現実的な選択肢です
（初回登録料 $5、検索には出ずリンクを知る人だけがインストールできる）。
