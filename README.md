# Tenko ｜ Meet の点呼・出欠

Google Meet の参加者を端末内に記録し、予定名簿と照合して出席者・欠席者を確認する Chrome 拡張機能（Manifest V3）です。旧名は MeetRoll です。

- **画面と通信の両方から記録**します。画面では Meet の参加者欄と映像タイルを、通信では Meet が受け取る参加者の通知を読みます。どちらか一方で参加を確認できた人を出席にします
- **名簿との照合**：空白・かなの読み・異体字などの表記ゆれを調整し、出席・要確認・欠席候補に分けます。欠席は会議の後でも、会議中でも確定できます
- **名簿の取り込み**：貼り付け、Excel・CSV・テキスト・Markdown（.md）の表から作れます。Markdown は「氏名」「名前」の見出しがある表なら、どのツールから書き出したものでも読めます
- **会議記録の移行**：記録済みの会議をファイルに書き出し、別の PC で取り込めます
- **結果の出力**：出席者のコピー（`A、B、C　計3+2名 Dさん、Eさん`）、欠席者のコピー、CSV・Excel・PDF
- **外部に送信しません**。記録と名簿はその Chrome プロフィールの中だけに保存します。Google アカウントの追加設定も不要です

使い方の詳細は [extension/使い方.html](extension/使い方.html)、仕組みは [docs/仕組み・テスト・公開方針.md](docs/仕組み・テスト・公開方針.md) にあります。

## フォルダー構成

| フォルダー | 内容 |
|---|---|
| `extension/` | 拡張機能そのもの。このフォルダーを Chrome に読み込みます |
| `tests/` | 自動テスト（模擬の Meet ページで動かす） |
| `scripts/` | 配布 ZIP・アイコンの作成、操作動画の書き出し |
| `docs/` | 要件定義・検討案・仕組み・実会議での確認手順 |

### extension/ の主なファイル

| ファイル | 役割 |
|---|---|
| **共通** | |
| `shared.js` | Meet のページ・裏側・出欠ノートで同じ判断をするための決まり（Meet の操作ボタンの言葉、名前の比べ方など） |
| **Meet のページの中** | |
| `observe.js` | 会議の開始・終了に気づき、画面の様子を裏側へ送る |
| `meet-people.js` | Meet の画面から参加者の名前を読み取る |
| `meet-chip.js` | Meet の画面の上に出す人数表示（移動・閉じる・記録の終了） |
| `net-tap.main.js` / `pb.js` / `net-relay.js` | Meet の通信から参加者の通知を読み取り、表示名・端末 ID・入退室だけを取り出す |
| **裏側（service worker）** | |
| `worker.js` / `track.js` | 届いた内容ごとの処理と保存、会議の終了の判定／1 件の会議記録への書き足し方 |
| **記録・名簿の計算（画面なし）** | |
| `merge.js` | 画面と通信の記録を 1 つの参加者一覧にまとめる |
| `match.js` | 名簿との照合 |
| `roster.js` / `markdown.js` | 名簿の読み取り（貼り付け・表・ファイル）、今の名簿との差、書き出し |
| `meetings.js` | 会議記録ファイルの中身の作成と検査 |
| `files.js` | 文字コード、CSV・Excel の読み書き、ダウンロード |
| **出欠ノートの画面（`index.html`）** | |
| `app.js` | 起動、ボタン、記録が変わったときの描き直し |
| `app-data.js` / `app-ui.js` | 画面が持つデータと保存・元に戻す／表・ボタン・お知らせなどの部品 |
| `app-report.js` / `app-network.js` | 履歴・カード・注意書き・参加者一覧／通信の記録 |
| `app-check.js` / `app-decide.js` | 出欠確認の一覧とボタン／判定の保存 |
| `app-roster.js` | 予定名簿の編集と取り込み |
| `app-copy.js` / `app-export.js` | 出席者・欠席者のコピー／CSV・Excel・印刷・会議記録ファイル |
| `tour-data.js` | 最初の画面と「使い方」の操作動画の台本（説明文・操作・秒数） |
| `tour.js` / `tour-stage.js` / `tour-demo.js` | 操作動画の再生ボタンとバー／画面を映す枠・拡大・マウスの矢印／枠の中で台本どおりに出欠ノートを動かす |

各ファイルの先頭に、そのファイルの役割を書いています。同じ画面のファイルは 1 つの共通の場所を使うため、`index.html` に書いた順に読み込みます（`app.js` が最後）。

## Chrome に読み込む

1. `chrome://extensions/` を開き、「デベロッパー モード」をオンにします
2. 「パッケージ化されていない拡張機能を読み込む」で `extension/` を選びます
3. 開いていた Meet のタブは再読み込みします

既に別の場所のフォルダー（旧 MeetRoll など）を読み込んで使っている場合は、**そのフォルダーに `extension/` の中身を上書き**して「再読み込み」を押してください。読み込む場所を変えると拡張機能の ID が変わり、履歴と名簿が引き継がれません。

配布用 ZIP は、`manifest.json` に公開鍵（`key`）を入れて ID を固定しています（1.0.0 以降）。ZIP の版はフォルダーを移してもデータが残りますが、`extension/` を直接読み込んだ版とは別の拡張機能として扱われます。

## テスト

Node.js 18 以降が必要です。

```
npm install
npx playwright-core install chromium
npm test
```

- `npm test` で全テスト（単体 4 本＋ブラウザ 12 本、約 4 分）を順に実行し、最後に結果をまとめて表示します
- 1 本だけ実行：`node tests/run-all.cjs net`
- ブラウザ不要の単体テストだけ：`npm run test:unit`
- 使う Chromium は `CHROME_PATH` → `tests/browsers/chromium-*/` → Playwright でインストールしたものの順に探します
- スクリーンショットや出力ファイルは `tests/out/` に出ます（リポジトリには入りません）

### GitHub Actions（自動テスト）

`.github/workflows/test.yml` により、**main への push とプルリクエストのたびに、GitHub の Linux 環境で `npm test` が自動で実行されます**。

- 結果はリポジトリの「Actions」タブで確認します。緑のチェックが成功、赤い × が失敗です。失敗した場合は登録したメールアドレスにも通知が届きます
- 失敗した実行を開き「Run tests」を展開すると、どのテストのどの確認で失敗したかが分かります
- 実行のページ下部の「Artifacts」から `test-output`（スクリーンショット・出力ファイル）を 7 日間ダウンロードできます
- 手動で実行するときは、Actions タブの「test」→「Run workflow」を押します
- 1 回あたり 5 分前後です。Public リポジトリでは GitHub Actions の標準ランナーを無料で使えます

模擬ページでのテストのため、本物の Meet の画面構造や通信の形式が変わった場合は検出できません。実際の会議での確認は [docs/確認手順.txt](docs/確認手順.txt) を参照してください。

## 操作動画

最初の画面と「使い方」の動画は、動画ファイルではありません。本物の出欠ノート（`index.html?demo`）を枠の中に開き、架空の名前だけを使って、台本（`extension/tour-data.js`）どおりに自動で動かしています。

- **画面を変えると、動画にもそのまま出ます。** 撮り直しは要りません
- ボタンの名前や場所を変えたときは、台本の該当する行を直します。`node tests/run-all.cjs tour` が全部の操作を実行し、押せないボタンがあれば知らせます
- 説明文と秒数も台本で変えます。書き方は `tour-data.js` の先頭にあります
- 枠は拡張機能の権限がない状態（sandbox）で開き、保存先とクリップボードも代わりのものを使うため、利用者の名簿・履歴・クリップボードには触れません
- 会議の場面は模擬の Meet です。上の人数表示は本物（`meet-chip.js`）です

チャットや資料に貼る動画ファイルが必要なときは、次で `dist/` に MP4 を書き出します（ffmpeg が必要）。

```
node scripts/tour-video.cjs
```

## 配布用 ZIP

```
npm run zip
```

`dist/Tenko-v<バージョン>.zip` ができます（中身は `Tenko/` フォルダー（`LICENSE.txt` を含む）と `はじめに.txt`）。ZIP はリポジトリに入れません。拡張機能の ID を決める公開鍵は `scripts/build-zip.cjs` にあります。**変えると利用者のデータが引き継がれなくなるため、変更しないでください**（`zip-test` で確認しています）。

## リリースの手順

1. `extension/manifest.json` と `package.json` の `version` を上げます
2. `CHANGELOG.md`、`extension/はじめに.txt`、`extension/使い方.html` の版数と変更点を更新します
3. `npm test` が全件成功することを確認し、コミットします
4. `v1.0.0` のようなタグを付けて push します（`git tag -a v1.0.0 -m "Tenko 1.0.0"`、`git push origin v1.0.0`）
5. GitHub Actions の `release` が全テストを実行し、ZIP を添付した**下書き**の Release を作ります。リリースノートは `CHANGELOG.md` のその版の項目と導入・更新の手順です
6. GitHub の Releases で下書きを確認し、「Publish release」を押します

タグとバージョンが違うと止まります。既にあるタグ（例 `v0.9.5`）の Release を作るときは、Actions の `release` →「Run workflow」でタグを入力します。

## データの扱い

- テストデータ・スクリーンショット・ドキュメントには**架空の名前だけ**を使ってください。実際の名簿・会議記録・出力した CSV や Excel はコミットしないでください（`.gitignore` で主な形式を除外しています）
- 不具合の報告（Issues）にも実名や会議コードを書かないでください。名前は「A さん」などに置き換えてください

## 注意事項

- Meet の通信からの読み取りは、Google が公開していない内部の形式に依存しています。Meet の更新で読めなくなることがあり、その場合は画面からの記録だけで動きます
- 参加者の記録は、所属する組織のルールに従い、参加者に目的を伝えたうえで使ってください。人事評価や個人の追跡には使わないでください
- Tenko は個人が作った非公式の拡張機能です。Google LLC とは関係ありません。Google Meet は Google LLC の商標です

## ライセンス

[MIT License](LICENSE) です。著作権表示とライセンス文を残せば、自由に使用・改変・再配布できます。無保証です。配布用 ZIP の `Tenko/LICENSE.txt` にも同じ文を入れています。

## 参考にしたもの

Meet の通信（WebRTC の DataChannel `collections` と、入室時の `SyncMeetingSpaceCollections` の応答）から参加者を読み取る方法は、Chrome 拡張機能 [Google Meet Attendance List](https://chromewebstore.google.com/detail/google-meet-attendance-li/appcnhiefcidclcdjeahgklghghihfok)（5.5.0）の仕組みを一部参考にしました。コードは流用しておらず、Tenko の実装はすべて独自に書いたものです。Tenko は同製品とは関係がありません。

検討の経緯は [docs/通信読み取り併用方式_検討案.md](docs/通信読み取り併用方式_検討案.md) にあります。
