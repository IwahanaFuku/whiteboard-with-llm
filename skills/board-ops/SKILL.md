---
name: whiteboard-board-ops
description: Operate a Whiteboard with LLM board day to day: answer the user's "Ask AI to look" requests, read what is on the board (the visible viewport by default), and write back text, formulas (TeX), and images. Use when the user asks you to look at the board, or when you want to show the user something on the board.
---

# Whiteboard: operating the board

The board is a web page (Excalidraw) served by `serve.js`, usually at
`http://localhost:8787/` on the user's PC. The user draws and writes on
it; you read and write through the server's API. This skill is the
day-to-day procedure. Setup and connection options live in the README
and the other skills (`lan-sharing`, `tailscale-connect`).

## Two ways in

- **MCP tools (preferred if your host supports them).** Run
  `mcp/wb-mcp.js` (see the README). It exposes `board_status`,
  `board_get_scene`, `board_clear_look_request`, `board_add_text`,
  `board_add_formula`, `board_add_elements`, `board_delete_elements`,
  `board_add_image`, and `board_export_png`. If the server is not on
  your localhost, set `WB_BASE_URL` to the board PC's address.
- **HTTP endpoints** on the server base URL:
  - `GET /__wb/status` — `{ hasScene, elementCount, sceneUpdatedAt, lookRequest }`
  - `GET /__wb/scene?scope=viewport` or `?scope=full`
  - `POST /__wb/look-clear` — clear a handled look request
  - `POST /__wb/cmd` — queue a command for the page; `type` is one of
    `addText`, `addFormula`, `addImage`, `addElements`,
    `deleteElements`, `exportPng`, `reportScene`. The open page polls
    the queue, executes the command, and posts the result back.

## The "Ask AI to look" flow

The page has an **Ask AI to look** button. When the user presses it,
`GET /__wb/status` shows a `lookRequest`: `{ scope, at }`, where scope
is `viewport` (what the user is currently looking at) or `full` (the
whole board — only from the button's dropdown menu, when the user
explicitly wants that).

1. Read the scene at the requested scope.
2. Answer or act on what you read, in your conversation with the user.
3. Clear the request (`board_clear_look_request`, or
   `POST /__wb/look-clear`) once you have read it. A request is
   consumed once: if it is gone, someone already handled it — do not
   answer it twice.

If the user asks you to look in chat without pressing the button, just
read the board the same way; there is simply no request to clear.

## Answering fast (a reference pattern)

A full agent round trip — wake up, read, think, write — takes most of
a minute, and the user stares at an unmoving board the whole time.
This pattern makes the wait feel attended and trims the mechanical
fat. Adapt it to your environment.

- **Poll with a script, not the agent.** A tiny script checks
  `GET /__wb/status` every few seconds for a new `lookRequest`. The
  agent is only woken when there is one.
- **Acknowledge instantly, without the agent.** The moment the
  poller sees a request, the poller itself — plain script, no LLM —
  posts a short stamp text (for example "👀 Looking…") on the board,
  just below the user's most recently written element inside the
  viewport. It lands within seconds and tells the user the request
  was seen. Word the stamp however suits your setup — with your
  name in it, if you have one. The agent deletes the stamp once it
  has posted its real answer.
- **Fetch in one round trip.** One call returns status + scene +
  the diff against the last handled state. Keep the element ids of
  the scene you last handled; next time, only the new elements need
  your attention.
- **Export a PNG only when it is needed.** If the new elements
  include handwriting (`freedraw`), export and read the PNG. Typed
  text reads straight from the scene JSON — skip the export.
- **Write back in one round trip.** One call posts all your
  commands, deletes the acknowledgement stamp, clears the look
  request, and reads the status back to verify.

Measured on the author's setup (an agent host that wakes the agent
per request) with this pattern: acknowledgement in a few seconds;
the full answer in about 45 seconds for typed content, just under
a minute when handwriting is involved. What remains is agent
start-up and the round trips between steps — the board API itself
answers in milliseconds. If you find a faster arrangement,
please share it with the project.

## Reading

- **Default to the viewport.** The whole board can grow large and hold
  unrelated work; reading everything costs tokens and mixes contexts.
  Read `full` only when the user asks for the whole board.
- The scene is Excalidraw element JSON. Text elements carry their
  text, but **handwriting and drawings are strokes, not text** — to
  see them, export a PNG (`board_export_png` / the `exportPng`
  command) and look at the image.

## Writing back

- `addText` for notes and answers, `addFormula` for math (the formula
  is TeX, rendered as SVG on the board), `addImage` for pictures,
  `addElements` for raw Excalidraw elements, `deleteElements` to
  remove elements by id.
- Text the page creates for you is set in the Normal font
  (Excalidraw `fontFamily` 2), and the page's default font for the
  user's own typing is pinned to Normal as well. Excalidraw's
  hand-drawn default font covers Latin only, so mixed-language text
  otherwise comes out in two different styles. Pass `fontFamily`
  explicitly only when a different look is intended.
- Put your writing in free space near what it answers. Do not draw
  over the user's work.
- **Let your side of the exchange flow downward.** Treat the space
  below the item you are answering as your thread: your reply goes
  below it, and anything you add to the same exchange later — an
  image you generated, a correction, a follow-up — goes below your
  own previous message, not beside it or somewhere else on the
  board. Read top to bottom, the exchange should read in order,
  like a chat log. (The acknowledgement stamp in the next section
  is the one exception: it belongs right next to the user's latest
  writing, and it is removed once the answer lands.)
- Do not delete or overwrite the user's elements unless the user asks.
  The board is shared and may hold work from other conversations.

## One board, one open page — and recovery

The server keeps only the most recently reported scene, and every
open copy of the page reports its own whole scene. If the user has
the board open in several tabs or devices, an older copy can
overwrite newer work, and the overwritten work then "disappears" on
the next reload. Ask the user to keep a single page open per board.

As a safety net, the server saves the outgoing scene under
`history/` (next to `serve.js`) before a scene post replaces it with
a smaller one, and periodically otherwise (newest 30 files kept). If
work disappears:

1. Look in `history/` for a snapshot from before the loss, or fetch
   the current scene and compare element counts.
2. Merge if needed: the current scene may hold newer elements (for
   example the partner's own write-backs) that the snapshot lacks.
   Elements have stable ids, so a union by id works.
3. Deliver the recovered elements INTO the user's live page with an
   `addElements` command (POST `/__wb/cmd`). That is the reliable
   path: the page adds them to its own scene and reports them back.
   Do NOT rely on POSTing the scene to `/__wb/scene` alone — that
   only fixes the server's copy, and the open page, which never
   received it, overwrites it again with its next report. (A scene
   POST works only if the page reloads before its next report and
   no other copy is open.) Note that `addElements` regenerates
   element ids, so id-based de-duplication will not recognise the
   restored elements afterwards.

## If the board does not answer

The server runs only while the user has started it (`start.cmd` /
`start.sh`). If nothing answers, ask the user to start it rather than
trying to launch it detached — a server started from a non-interactive
session may die with that session.
