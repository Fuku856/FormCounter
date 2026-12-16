// manifest.json の静的チェック（依存ゼロ）。
//   node tools/check-manifest.js
//
// Chrome に読み込む前に「参照先のファイルが実在するか」「_locales の
// メッセージが揃っているか」を確かめる。読み込み時エラーの大半はこれで防げる。
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const errors = [];
const rel = (p) => path.relative(root, p).replace(/\\/g, '/');

function mustExist(relPath, label) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) errors.push(`${label}: ${relPath} が存在しません`);
}

// --- manifest.json 本体 ---
const manifestPath = path.join(root, 'manifest.json');
let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
} catch (e) {
  console.error(`manifest.json を解析できません: ${e.message}`);
  process.exit(1);
}

if (manifest.manifest_version !== 3) errors.push('manifest_version は 3 である必要があります');

// --- アイコン ---
for (const [size, p] of Object.entries(manifest.icons || {})) {
  mustExist(p, `icons.${size}`);
}
for (const [size, p] of Object.entries((manifest.action && manifest.action.default_icon) || {})) {
  mustExist(p, `action.default_icon.${size}`);
}

// --- content scripts ---
(manifest.content_scripts || []).forEach((cs, i) => {
  (cs.js || []).forEach((p) => mustExist(p, `content_scripts[${i}].js`));
  (cs.css || []).forEach((p) => mustExist(p, `content_scripts[${i}].css`));
  if (!cs.matches || cs.matches.length === 0) {
    errors.push(`content_scripts[${i}]: matches が空です`);
  }
});

// --- popup ---
if (manifest.action && manifest.action.default_popup) {
  mustExist(manifest.action.default_popup, 'action.default_popup');
}

// --- service worker と、そこから注入されるファイル ---
//
// 注入するファイルの一覧は manifest ではなく service worker の中にあるので、
// 何もしないと静的検査から漏れる。ファイル名を書き換えたのに注入リストを
// 直し忘れると、右クリックしても何も起きないという分かりにくい壊れ方をする。
const swPath = manifest.background && manifest.background.service_worker;
if (swPath) {
  mustExist(swPath, 'background.service_worker');
  const swFull = path.join(root, swPath);
  if (fs.existsSync(swFull)) {
    const source = fs.readFileSync(swFull, 'utf8');
    const referenced = source.match(/'(src\/[^']+\.js)'/g) || [];
    for (const quoted of referenced) {
      mustExist(quoted.slice(1, -1), 'service worker が注入するファイル');
    }
  }
}

// --- 国際化 ---
const usedMessages = new Set();
JSON.stringify(manifest).replace(/__MSG_([A-Za-z0-9_]+)__/g, (_, name) => usedMessages.add(name));

if (manifest.default_locale) {
  const localesDir = path.join(root, '_locales');
  const defaultDir = path.join(localesDir, manifest.default_locale);
  if (!fs.existsSync(defaultDir)) {
    errors.push(`default_locale "${manifest.default_locale}" に対応する _locales フォルダがありません`);
  } else {
    const keysByLocale = new Map();

    for (const locale of fs.readdirSync(localesDir)) {
      const msgPath = path.join(localesDir, locale, 'messages.json');
      if (!fs.existsSync(msgPath)) {
        errors.push(`_locales/${locale}/messages.json がありません`);
        continue;
      }
      let messages;
      try {
        messages = JSON.parse(fs.readFileSync(msgPath, 'utf8'));
      } catch (e) {
        errors.push(`_locales/${locale}/messages.json を解析できません: ${e.message}`);
        continue;
      }
      for (const name of usedMessages) {
        if (!messages[name]) errors.push(`_locales/${locale}/messages.json に "${name}" がありません`);
      }
      keysByLocale.set(locale, new Set(Object.keys(messages)));
    }

    // ロケール間でキーが揃っているか。
    //
    // 上の検査は manifest に出てくる __MSG_*__ しか見ていない。
    // chrome.i18n.getMessage() で JS から呼ぶキー（menuCountSelection など）は
    // そこに現れないので、翻訳の抜けを別の角度から拾う必要がある。
    const baseKeys = keysByLocale.get(manifest.default_locale);
    if (baseKeys) {
      for (const [locale, keys] of keysByLocale) {
        if (locale === manifest.default_locale) continue;
        for (const name of baseKeys) {
          if (!keys.has(name)) errors.push(`_locales/${locale}/messages.json に "${name}" がありません`);
        }
        for (const name of keys) {
          if (!baseKeys.has(name)) {
            errors.push(`_locales/${locale}/messages.json の "${name}" は ${manifest.default_locale} にありません`);
          }
        }
      }
    }
  }
} else if (usedMessages.size > 0) {
  errors.push('__MSG_*__ を使っていますが default_locale が未設定です');
}

// --- 権限が最小限か（PLAN.md のプライバシー要件） ---
//
// この 4 つはいずれもインストール時に権限の警告文言を出さない。ここを
// これ以上増やさないこと。特に host_permissions（下の検査）を足すと
// 「すべてのウェブサイトのデータの読み取りと変更」の警告が出る。
// 選択テキストのカウントは activeTab + scripting で済ませている
// （右クリックメニューの実行は activeTab を付与するユーザー操作）。
const ALLOWED_PERMISSIONS = new Set(['storage', 'contextMenus', 'activeTab', 'scripting']);
for (const p of manifest.permissions || []) {
  if (!ALLOWED_PERMISSIONS.has(p)) {
    errors.push(`権限 "${p}" は想定外です（設計上 storage のみ）`);
  }
}
if (manifest.host_permissions) {
  errors.push('host_permissions は使わない設計です');
}

// --- 出力 ---
if (errors.length) {
  for (const e of errors) console.error(`NG  ${e}`);
  console.error(`\n${errors.length} 件の問題`);
  process.exit(1);
}
console.log(`OK  ${rel(manifestPath)} — 参照先のファイルと翻訳はすべて揃っています`);
