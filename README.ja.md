# Whiteboard with LLM

[English](README.md) | 日本語

**人と LLM が、同じホワイトボードを読み書きする。**
A whiteboard that a human and an LLM share: the human draws, the LLM reads and writes back — over plain HTTP or MCP.

チャット欄に図を貼るのではなく、LLM と「同じ板を見る」ための小さな道具です。あなたがペンで描いたものを LLM が読み、LLM が書いた文字・数式・画像が同じ板の上に返ってきます。

## 特徴

- **双方向**：ページがシーンを自動でサーバーへ報告し、LLM の書き込みはコマンドキュー経由でページへ届きます。どちらから書いても同じ板です。
- **表示範囲だけ読める**：LLM がボードを読む既定は「いまあなたが見ている範囲」だけ。全量を毎回読まないので、ボードが育っても軽いままです。
- **依存ゼロ**：サーバーは Node.js の標準機能だけ。ページ側のライブラリ（Excalidraw / React / MathJax）も同梱しているので、CDN に繋がらない環境でも動きます。
- **その場で永続化**：シーンはサーバーの隣に保存され、ページを開き直してもボードはそのままです。
- **数式対応**：TeX を MathJax で描画して板に貼れます。
- **「見て」ボタン**：ボード下部のボタンで、その場にいる LLM に「今見て」と頼めます。既定は表示範囲だけ、▽ボタンから「全体を見てもらう」も選べます。どちらも押したときだけの1回きり（ワンショット）で、モードは残りません。

## 必要なもの

- **Node.js 18 以上** — https://nodejs.org

> **Node が見つからないとき**：AI のセッション（SSH や別ユーザーで動くエージェント）からだと、インストール済みの `node` が PATH に見えないことがあります。その場合は公式サイトの zip 版（例：Windows なら `node-vXX-win-x64.zip`）を適当なフォルダに展開して、中の `node.exe`（`node`）をフルパスで叩けば同じように動きます。通常はインストーラー版を入れてください。

## クイックスタート

Windows：

```
start.cmd をダブルクリック
```

macOS / Linux：

```
./start.sh
```

サーバーが起動して、ブラウザで `http://localhost:8787/` が開きます。止めるときはサーバーのウィンドウ（コンソール）を閉じてください。

手で起動する場合：

```
node serve.js        # http://localhost:8787/
```

起動もブラウザ開きもコマンドになっているので、**あなたの AI に叩いてもらっても大丈夫です**。

> **AI に起動してもらう場合**：`serve.js` は**絶対パス**で指定して叩いてもらってください（例：`node C:\path\to\whiteboard-with-llm\serve.js`）。相対パス指定だと、環境によっては起動したつもりで静かに失敗することがあります。

## トラブルシューティング

### ポート 8787 が使用中と言われる／開いたら前のボードが出る

前に起動したサーバーが残っていると、新しいサーバーは起動できません（`EADDRINUSE` エラー）。

- **見分け方**：ブラウザや `curl` で `http://localhost:8787/__wb/status` にアクセスして応答が返れば、どれかのサーバーが既に動いています。
- **止め方**：前のサーバーのコンソール（ウィンドウ）を閉じるのが確実です。PID から止める場合は、Windows は `netstat -ano | findstr :8787` で PID を調べて `taskkill /PID <PID> /F`、macOS / Linux は `lsof -i :8787` で調べて `kill <PID>`。
- **別のポートで開く**：`node serve.js 8899` のように引数でポートを変えられます。その場合は開く URL のポートと、MCP 側の `WB_BASE_URL` も合わせて変えてください。

## LLM のつなぎ方

### MCP（推奨）

依存ゼロの MCP ラッパー（`mcp/wb-mcp.js`）を同梱しています。MCP 対応クライアントの設定に足してください：

```json
{
  "mcpServers": {
    "whiteboard": {
      "command": "node",
      "args": ["C:/path/to/whiteboard-with-llm/mcp/wb-mcp.js"]
    }
  }
}
```

> `args` のパスは例です。**あなたの clone 先のパスに書き換えてください**。MCP クライアントからは絶対パスで指定するのが確実です。

使えるツール：

| ツール | 役割 |
|---|---|
| `board_status` | 要素数・表示範囲などの状態確認（未処理の「見て」リクエスト `lookRequest` も含む） |
| `board_get_scene` | ボードを読む（既定は表示範囲のみ、`scope: "full"` で全体）。「見て」リクエストは、読んだ範囲と合えば自動で消える |
| `board_clear_look_request` | 「見て」リクエストを読まずに消す |
| `board_add_text` | テキストを書く |
| `board_add_formula` | TeX 数式を貼る |
| `board_add_elements` | 図形などの要素を足す |
| `board_delete_elements` | 要素を消す |
| `board_add_image` | 画像（base64）を貼る |
| `board_export_png` | ボード全体を PNG で受け取る（LLM が「見る」用） |

LLM があなたの PC の `localhost` に届かない環境（クラウド VM で動いている等）では、環境変数 `WB_BASE_URL` にボード PC のアドレスを指定してください。手順はスキル `skills/tailscale-connect/` にあります。

### HTTP API

中身はただの HTTP です。MCP を使わない環境ではこちらを直接どうぞ：

| 経路 | 役割 |
|---|---|
| `GET /__wb/status` | 状態（要素数・表示範囲・キュー数・未処理の「見て」リクエスト） |
| `GET /__wb/scene` | シーン全体 |
| `GET /__wb/scene?scope=viewport` | 表示範囲の要素だけ |
| `POST /__wb/cmd` | コマンド投入（`addText` / `addFormula` / `addElements` / `addImage` / `deleteElements` / `exportPng` / `reportScene`） |
| `GET /__wb/cmd-result` | コマンドの実行報告 |
| `POST /__wb/image` | 画像アップロード（PNG/JPEG のバイト列） |
| `GET /__wb/png` | 最新の書き出し PNG |
| `POST /__wb/look` | 「見て」リクエスト（`{scope: "viewport" \| "full"}`、最新1件だけ保持） |
| `POST /__wb/look-clear` | 「見て」リクエストの消去（`{id}` を付けると、そのリクエストと一致したときだけ消える） |

### 応答時間

返答がボードに届く速さは、ボード側ではなく LLM 側の構成で決まります。リファレンス構成（Muse、手順は `skills/board-ops/` にあります）では、ボタンを押してから数秒で「見てるよ」の合図が出て、全文の返答は文字入力の場合で **1分弱**（手書きを PNG で読む場合はもう少しかかります）。時間の大半はエージェントの起動と工程の往復で、ボードの API 自体はミリ秒で応答します。**高速化の方法は募集中です** — 速くする方法を見つけたら、Issue や PR でぜひ教えてください。

## スキル

環境ごとの差は、スキル（AI 向けの手順書）で吸収する設計です。

- `skills/board-ops/` — LLM の日常の運用手順：「見て」リクエストへの応答、ボードの読み取り（既定は表示範囲）、テキスト・数式・画像の書き戻し
- `skills/tailscale-connect/` — LLM が PC の localhost に届かないとき、Tailscale で繋ぐ手順
- `skills/lan-sharing/` — タブレット等から同じ LAN で開くための任意手順（ファイアウォール設定）。既定は PC 内だけです

## 注意

- 既定の使い方（`localhost`）では、ボードはあなたの PC の外に出ません。
- LAN 公開や Tailscale は任意です。有効化する場合は各スキルの注意書きを読んでください。ポート 8787 をインターネットへ直接公開しないでください。
- **ボード1枚につき、開くページは1つだけにしてください。** サーバーが保持するのは「最後に報告されたシーン」だけで、開いているページはそれぞれ自分の持つ板全体を報告します。複数のタブや端末で同時に開いていると、古いコピーが新しい作業を上書きすることがあります。
- 保険として、サーバーはシーンが小さいものに置き換わる直前のシーンを `history/` に保存します（それ以外も定期的に保存、最新30件まで）。復旧は履歴ファイルを `/__wb/scene` へ POST してページを再読み込みします。手順は `skills/board-ops/` にあります。

## ライセンス

MIT License（`LICENSE` を参照）。

同梱ライブラリ：Excalidraw（MIT）、React / ReactDOM（MIT）、MathJax（Apache-2.0）。いずれも各プロジェクトのライセンスに従います。

## 由来

LLM のための身体レイヤー「ヨリシロ」の開発から生まれた道具です。あなたとパートナー LLM の共同作業にどうぞ。
