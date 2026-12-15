# Whiteboard with LLM

**人と LLM が、同じホワイトボードを読み書きする。**
A whiteboard that a human and an LLM share: the human draws, the LLM reads and writes back — over plain HTTP or MCP.

チャット欄に図を貼るのではなく、LLM と「同じ板を見る」ための小さな道具です。あなたがペンで描いたものを LLM が読み、LLM が書いた文字・数式・画像が同じ板の上に返ってきます。

## 特徴

- **双方向**：ページがシーンを自動でサーバーへ報告し、LLM の書き込みはコマンドキュー経由でページへ届きます。どちらから書いても同じ板です。
- **表示範囲だけ読める**：LLM がボードを読む既定は「いまあなたが見ている範囲」だけ。全量を毎回読まないので、ボードが育っても軽いままです。
- **依存ゼロ**：サーバーは Node.js の標準機能だけ。ページ側のライブラリ（Excalidraw / React / MathJax）も同梱しているので、CDN に繋がらない環境でも動きます。
- **その場で永続化**：シーンはサーバーの隣に保存され、ページを開き直してもボードはそのままです。
- **数式対応**：TeX を MathJax で描画して板に貼れます。

## 必要なもの

- **Node.js 18 以上**

> AI を使うなら、Node.js はいつか必ず使うことになります。この機会に入れておきましょう。
> （公式サイト https://nodejs.org からどうぞ）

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

使えるツール：

| ツール | 役割 |
|---|---|
| `board_status` | 要素数・表示範囲などの状態確認 |
| `board_get_scene` | ボードを読む（既定は表示範囲のみ、`scope: "full"` で全体） |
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
| `GET /__wb/status` | 状態（要素数・表示範囲・キュー数） |
| `GET /__wb/scene` | シーン全体 |
| `GET /__wb/scene?scope=viewport` | 表示範囲の要素だけ |
| `POST /__wb/cmd` | コマンド投入（`addText` / `addFormula` / `addElements` / `addImage` / `deleteElements` / `exportPng` / `reportScene`） |
| `GET /__wb/cmd-result` | コマンドの実行報告 |
| `POST /__wb/image` | 画像アップロード（PNG/JPEG のバイト列） |
| `GET /__wb/png` | 最新の書き出し PNG |

## スキル

環境ごとの差は、スキル（AI 向けの手順書）で吸収する設計です。

- `skills/tailscale-connect/` — LLM が PC の localhost に届かないとき、Tailscale で繋ぐ手順
- `skills/lan-sharing/` — タブレット等から同じ LAN で開くための任意手順（ファイアウォール設定）。既定は PC 内だけです

## 注意

- 既定の使い方（`localhost`）では、ボードはあなたの PC の外に出ません。
- LAN 公開や Tailscale は任意です。有効化する場合は各スキルの注意書きを読んでください。ポート 8787 をインターネットへ直接公開しないでください。

## ライセンス

MIT License（`LICENSE` を参照）。

同梱ライブラリ：Excalidraw（MIT）、React / ReactDOM（MIT）、MathJax（Apache-2.0）。いずれも各プロジェクトのライセンスに従います。

## 由来

LLM のための身体レイヤー「ヨリシロ」の開発から生まれた道具です（Issue #122 の試作が元になっています）。あなたとパートナー LLM の共同作業にどうぞ。
