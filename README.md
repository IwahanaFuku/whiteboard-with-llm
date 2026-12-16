# Whiteboard with LLM

English | [日本語](README.ja.md)

**A whiteboard that a human and an LLM read and write together.**
The human draws, the LLM reads and writes back — over plain HTTP or MCP.

This is not pasting a picture into a chat box. It is a small tool for looking at *the same board* as your LLM: what you draw with a pen, the LLM reads; the text, formulas, and images the LLM writes come back onto the same board.

## Features

- **Bidirectional**: the page reports its scene to the server automatically, and the LLM's writes reach the page through a command queue. Whoever writes, it is the same board.
- **Viewport-first reads**: by default the LLM reads only the region you are currently looking at, not the whole board every time — so reads stay light as the board grows.
- **Zero dependencies**: the server uses only Node.js built-ins, and the page's libraries (Excalidraw / React / MathJax) are bundled, so it works with no CDN access.
- **Persisted on the spot**: the scene is saved next to the server, so reopening the page brings the board back as it was.
- **Formulas**: TeX is rendered with MathJax and pasted onto the board.
- **A "look" button**: the button at the bottom of the board lets you ask the LLM that is with you to look *now*. The default is the current viewport; the ▽ menu also offers a one-shot look at the whole board. Both fire only when pressed — no mode is left on.

## Requirements

- **Node.js 18 or later** — https://nodejs.org

> **If `node` is not found**: from an AI's session (an agent running over SSH or as another user), an installed `node` may not be visible on the PATH. In that case, unpack the official zip build (for example `node-vXX-win-x64.zip` on Windows) into any folder and call the `node.exe` (`node`) inside it by full path — it works the same. For normal use, please use the installer build.

## Quick start

Windows:

```
Double-click start.cmd
```

macOS / Linux:

```
./start.sh
```

The server starts and `http://localhost:8787/` opens in your browser. To stop it, close the server's console window.

Manual start:

```
node serve.js        # http://localhost:8787/
```

Starting the server and opening the browser are both just commands, so **you can have your AI run them for you**.

> **When your AI starts it**: have it call `serve.js` by **absolute path** (for example `node C:\path\to\whiteboard-with-llm\serve.js`). With a relative path, the launch can silently fail depending on the environment.

## Troubleshooting

### "Port 8787 is already in use" / an old board shows up

If a previously started server is still running, a new one cannot start (`EADDRINUSE`).

- **How to tell**: open `http://localhost:8787/__wb/status` in a browser or with `curl`. If it responds, some server is already running.
- **How to stop it**: closing the old server's console window is the reliable way. To stop it by PID: on Windows, find the PID with `netstat -ano | findstr :8787` and run `taskkill /PID <PID> /F`; on macOS / Linux, find it with `lsof -i :8787` and run `kill <PID>`.
- **Use another port**: pass a port as an argument, e.g. `node serve.js 8899`. In that case, also change the port in the URL you open and in the MCP side's `WB_BASE_URL`.

## Connecting an LLM

### MCP (recommended)

A zero-dependency MCP wrapper (`mcp/wb-mcp.js`) is included. Add it to your MCP client's configuration:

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

> The path in `args` is an example. **Rewrite it to your own clone's path.** An absolute path is the reliable choice for MCP clients.

Available tools:

| Tool | What it does |
|---|---|
| `board_status` | Board state: element count, viewport, and any pending look request (`lookRequest`) |
| `board_get_scene` | Read the board (default: viewport only; `scope: "full"` for everything). A look request is cleared automatically when the read covers it |
| `board_clear_look_request` | Clear a look request without reading |
| `board_add_text` | Write text |
| `board_add_formula` | Paste a TeX formula |
| `board_add_elements` | Add shapes and other elements |
| `board_delete_elements` | Delete elements |
| `board_add_image` | Paste an image (base64) |
| `board_export_png` | Get the whole board as a PNG (for the LLM to "see") |

If your LLM cannot reach your PC's `localhost` (for example, it runs in a cloud VM), set the environment variable `WB_BASE_URL` to the board PC's address. The procedure is in the skill at `skills/tailscale-connect/`.

### HTTP API

Underneath, it is plain HTTP. If your environment does not use MCP, call this directly:

| Route | What it does |
|---|---|
| `GET /__wb/status` | State (element count, viewport, queue size, pending look request) |
| `GET /__wb/scene` | The whole scene |
| `GET /__wb/scene?scope=viewport` | Only the elements in the current viewport |
| `POST /__wb/cmd` | Enqueue a command (`addText` / `addFormula` / `addElements` / `addImage` / `deleteElements` / `exportPng` / `reportScene`) |
| `GET /__wb/cmd-result` | Command execution reports |
| `POST /__wb/image` | Upload an image (raw PNG/JPEG bytes) |
| `GET /__wb/png` | The latest exported PNG |
| `POST /__wb/look` | A look request (`{scope: "viewport" \| "full"}`; only the latest one is kept) |
| `POST /__wb/look-clear` | Clear the look request (with `{id}`, clears only if it matches that request) |

### Response time

How fast the answer lands on the board depends on the LLM side, not the board. With the reference setup (Muse; the pattern is written up in `skills/board-ops/`), an acknowledgement stamp appears within a few seconds of pressing the button, and the full answer lands in **just under a minute** for typed content — a little longer when handwriting has to be read from a PNG. Most of that time is the agent waking up and working through its steps; the board API itself answers in milliseconds. **Faster setups are very welcome** — if you find a way to cut the latency down, please share it in an issue or a PR.

## Skills

Differences between environments are absorbed by skills (instruction sheets for AI agents):

- `skills/board-ops/` — day-to-day operation for the LLM: answering "Ask AI to look" requests, reading the board (viewport by default), and writing back text, formulas and images
- `skills/tailscale-connect/` — how to connect over Tailscale when the LLM cannot reach the PC's localhost
- `skills/lan-sharing/` — optional steps to open the board on your LAN (e.g. for a tablet), including the firewall rule. The default is same-PC only

## Notes

- In the default (`localhost`) setup, the board never leaves your PC.
- LAN sharing and Tailscale are optional. If you enable them, read each skill's notes first. Never expose port 8787 directly to the internet.
- **One board, one open page.** The server keeps only the most recently reported scene, and every open copy of the page reports its own whole scene. If the board is open in several tabs or devices at once, an older copy can overwrite newer work. Keep a single page open per board.
- As a safety net, the server saves the outgoing scene under `history/` before it is replaced by a smaller one (and periodically otherwise; newest 30 kept). To recover, POST a history file back to `/__wb/scene` and reload the page — see `skills/board-ops/`.

## License

MIT License (see `LICENSE`).

Bundled libraries: Excalidraw (MIT), React / ReactDOM (MIT), MathJax (Apache-2.0). Each follows its own project's license.

## Origin

This tool was born during the development of Yorishiro, a body layer for LLMs. For joint work between you and your partner LLM.
