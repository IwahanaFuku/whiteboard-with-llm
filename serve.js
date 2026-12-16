// Whiteboard with LLM — static file server for the whiteboard page plus
// the bidirectional partner channel that lets an LLM read and write the
// board over plain HTTP. No dependencies.
// Usage: node serve.js [port]   (default 8787)
//
// History (kept from the original development log):
// - Round 4: POST /__wb/report?tag=<name> saves the request body
//   (scene JSON posted by the page via fetch) to scene-<name>.json next to
//   this script. Kept for backward compatibility.
// - Round 13 (bidirectional session): the page now reports its scene on its
//   own (debounced onChange) and polls for partner commands, so the partner
//   (LLM) can read and write the board through serve.js alone.
//
// Channel endpoints:
//   POST /__wb/scene       page -> server: latest scene JSON
//                          {elements, appState, files}; kept in memory and
//                          written to latest-scene.json.
//   GET  /__wb/scene       partner -> latest scene JSON (404 if none yet).
//   POST /__wb/cmd         partner -> queue one command object (JSON).
//                          Server stamps {id, at} and queues it (FIFO).
//   GET  /__wb/poll        page -> drains the command queue:
//                          {commands: [...]} (queue is cleared on read).
//   POST /__wb/cmd-result  page -> execution report {id, ok, error?};
//                          server keeps the last 50.
//   GET  /__wb/cmd-result  partner -> {results: [...]}.
//   POST /__wb/png         page -> PNG bytes of the board (image/png);
//                          saved to latest-board.png.
//   GET  /__wb/png         partner -> the saved PNG (404 if none yet).
//   GET  /__wb/status      -> {hasScene, elementCount, sceneUpdatedAt,
//                          queuedCommands, hasPng, pngUpdatedAt,
//                          uploadedImages}.
// - Round 14 (image pasting): the partner uploads a raster image once and
//   the page fetches it by id when an addImage command arrives, so large
//   images never travel inside command JSON.
//   POST /__wb/image       partner -> raw image bytes (PNG or JPEG,
//                          sniffed by magic bytes, <= MAX_BODY). Stored in
//                          memory and written to upload-<id>.<ext>.
//                          Response: {ok, id, bytes, mimeType}.
//   GET  /__wb/image/:id   page/partner -> the uploaded bytes.
// - v0.2 ("look" button): the user can ask the partner to look at the
//   board right now. The page posts a one-shot request; the server keeps
//   only the latest one and surfaces it in GET /__wb/status until the
//   partner clears it after reading.
//   POST /__wb/look        page -> {scope: "viewport"|"full"} (default
//                          viewport). Response: {ok, lookRequest}.
//   POST /__wb/look-clear  partner -> clears the pending request.
//                          Optional {id}: clears only when it matches the
//                          pending one, so a newer request is never lost.
// - Scene history: the server holds only the most recently reported
//   scene, so before a scene post replaces it with a SMALLER one (the
//   signature of a stale second copy of the page overwriting newer
//   work), the outgoing scene is saved under history/. A periodic
//   snapshot is also kept at most once per 5 minutes; the newest 30
//   files are retained. To recover, POST a history file back to
//   /__wb/scene and reload the page.
const http = require("http");
const fs = require("fs");
const path = require("path");

const port = parseInt(process.argv[2] || "8787", 10);
const root = __dirname;
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };

const MAX_BODY = 16 * 1024 * 1024;
let latestScene = null;        // parsed JSON object posted by the page
let latestSceneAt = 0;         // Date.now() of last scene post
let latestViewport = null;     // visible region in scene coords (round 19)
let latestViewportAt = 0;
let latestPng = null;          // Buffer of last PNG post
let latestPngAt = 0;
let cmdQueue = [];             // pending commands for the page (FIFO)
let cmdResults = [];           // last execution reports from the page
let cmdSeq = 0;
let uploads = {};              // id -> {buf, mimeType, ext, at} (round 14)
let uploadSeq = 0;
let lookRequest = null;        // latest unhandled "look" request (v0.2)
let lookSeq = 0;

// --- scene persistence (round 16): the page already writes every scene to
// latest-scene.json on POST; reload it at boot so a server restart or a
// fresh page load does not wipe the board.
try {
  const savedScene = fs.readFileSync(path.join(root, "latest-scene.json"), "utf8");
  latestScene = JSON.parse(savedScene);
  latestSceneAt = Date.now();
  console.log("restored scene from latest-scene.json (" +
    (Array.isArray(latestScene.elements) ? latestScene.elements.length : 0) + " elements)");
} catch (e) { /* no saved scene yet: start empty */ }

// --- scene history (see the header note): snapshots of the outgoing
// scene, taken before a shrinking replace or every 5 minutes.
const HISTORY_DIR = path.join(root, "history");
const HISTORY_MAX = 30;
const HISTORY_INTERVAL_MS = 5 * 60 * 1000;
let lastHistoryAt = 0;
function saveSceneHistory(reason) {
  if (!latestScene) return;
  try {
    fs.mkdirSync(HISTORY_DIR, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(HISTORY_DIR, "scene-" + stamp + "-" + reason + ".json");
    fs.writeFile(file, JSON.stringify(latestScene), () => {
      fs.readdir(HISTORY_DIR, (err, names) => {
        if (err) return;
        const scenes = names.filter((n) => n.startsWith("scene-")).sort();
        const excess = scenes.slice(0, Math.max(0, scenes.length - HISTORY_MAX));
        for (const old of excess) fs.unlink(path.join(HISTORY_DIR, old), () => {});
      });
    });
    lastHistoryAt = Date.now();
  } catch (e) { /* history is best-effort */ }
}

function sendJson(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}

function readBody(req, cb) {
  const chunks = [];
  let size = 0;
  req.on("data", (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY) { req.destroy(); return; }
    chunks.push(chunk);
  });
  req.on("end", () => cb(Buffer.concat(chunks)));
}

http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);

  // --- legacy read-back (round 4): POST /__wb/report?tag=<name> ---
  if (req.method === "POST" && p === "/__wb/report") {
    let tag = "misc";
    try {
      tag = (new URL(req.url, "http://localhost").searchParams.get("tag") || "misc").replace(/[^a-zA-Z0-9_-]/g, "");
      if (!tag) tag = "misc";
    } catch (e) { /* keep default tag */ }
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) req.destroy();
    });
    req.on("end", () => {
      const file = path.join(root, "scene-" + tag + ".json");
      fs.writeFile(file, body, (err) => {
        if (err) { res.writeHead(500); return res.end("write failed"); }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, bytes: body.length, file: path.basename(file) }));
      });
    });
    return;
  }

  // --- bidirectional channel (round 13) ---
  if (req.method === "POST" && p === "/__wb/scene") {
    readBody(req, (buf) => {
      let obj;
      try { obj = JSON.parse(buf.toString("utf8")); }
      catch (e) { return sendJson(res, 400, { ok: false, error: "bad json" }); }
      if (latestScene) {
        const prevCount = Array.isArray(latestScene.elements) ? latestScene.elements.length : 0;
        const nextCount = Array.isArray(obj.elements) ? obj.elements.length : 0;
        if (nextCount < prevCount) saveSceneHistory("shrink");
        else if (Date.now() - lastHistoryAt > HISTORY_INTERVAL_MS) saveSceneHistory("periodic");
      }
      latestScene = obj;
      latestSceneAt = Date.now();
      if (obj.viewport) { latestViewport = obj.viewport; latestViewportAt = Date.now(); }
      fs.writeFile(path.join(root, "latest-scene.json"), buf, () => {});
      sendJson(res, 200, { ok: true, elements: Array.isArray(obj.elements) ? obj.elements.length : 0 });
    });
    return;
  }
  if (req.method === "POST" && p === "/__wb/viewport") {
    readBody(req, (buf) => {
      try {
        const obj = JSON.parse(buf.toString("utf8"));
        if (obj && obj.viewport) { latestViewport = obj.viewport; latestViewportAt = Date.now(); }
      } catch (e) { /* ignore malformed viewport posts */ }
      sendJson(res, 200, { ok: true });
    });
    return;
  }
  if (req.method === "GET" && p === "/__wb/scene") {
    if (!latestScene) return sendJson(res, 404, { ok: false, error: "no scene yet" });
    let scope = "full";
    try { scope = new URL(req.url, "http://localhost").searchParams.get("scope") || "full"; } catch (e) { /* keep full */ }
    if (scope === "viewport") {
      // Round 19: only the elements intersecting the region the user is
      // currently looking at (plus a small margin), with the files map
      // pruned to the images among them. Keeps the partner's read small
      // no matter how large the whole board grows.
      if (!latestViewport) return sendJson(res, 409, { ok: false, error: "no viewport reported yet" });
      const m = 60; // margin, scene units
      const vx = latestViewport.x - m, vy = latestViewport.y - m;
      const vx2 = latestViewport.x + latestViewport.w + m, vy2 = latestViewport.y + latestViewport.h + m;
      const all = Array.isArray(latestScene.elements) ? latestScene.elements : [];
      const els = all.filter((el) => el && !el.isDeleted &&
        (el.x + (el.width || 0)) >= vx && el.x <= vx2 &&
        (el.y + (el.height || 0)) >= vy && el.y <= vy2);
      const fileIds = new Set();
      els.forEach((el) => { if (el.fileId) fileIds.add(el.fileId); });
      const files = {};
      if (latestScene.files) for (const id of fileIds) if (latestScene.files[id]) files[id] = latestScene.files[id];
      return sendJson(res, 200, {
        scope: "viewport", viewport: latestViewport, viewportUpdatedAt: latestViewportAt || null,
        totalElements: all.length, elements: els, appState: latestScene.appState, files: files
      });
    }
    return sendJson(res, 200, latestScene);
  }
  if (req.method === "POST" && p === "/__wb/cmd") {
    readBody(req, (buf) => {
      let cmd;
      try { cmd = JSON.parse(buf.toString("utf8")); }
      catch (e) { return sendJson(res, 400, { ok: false, error: "bad json" }); }
      if (!cmd || typeof cmd.type !== "string") return sendJson(res, 400, { ok: false, error: "command needs a string .type" });
      cmd.id = "cmd-" + (++cmdSeq);
      cmd.at = Date.now();
      cmdQueue.push(cmd);
      sendJson(res, 200, { ok: true, id: cmd.id, queued: cmdQueue.length });
    });
    return;
  }
  if (req.method === "GET" && p === "/__wb/poll") {
    const out = cmdQueue;
    cmdQueue = [];
    return sendJson(res, 200, { commands: out });
  }
  if (req.method === "POST" && p === "/__wb/cmd-result") {
    readBody(req, (buf) => {
      try {
        const r = JSON.parse(buf.toString("utf8"));
        cmdResults.push(r);
        if (cmdResults.length > 50) cmdResults = cmdResults.slice(-50);
      } catch (e) { /* ignore malformed reports */ }
      sendJson(res, 200, { ok: true });
    });
    return;
  }
  if (req.method === "GET" && p === "/__wb/cmd-result") {
    return sendJson(res, 200, { results: cmdResults });
  }
  if (req.method === "POST" && p === "/__wb/look") {
    readBody(req, (buf) => {
      let scope = "viewport";
      try {
        const obj = JSON.parse(buf.toString("utf8"));
        if (obj && obj.scope === "full") scope = "full";
      } catch (e) { /* empty/invalid body: keep the viewport default */ }
      lookRequest = { id: "look-" + (++lookSeq), scope: scope, at: Date.now() };
      sendJson(res, 200, { ok: true, lookRequest: lookRequest });
    });
    return;
  }
  if (req.method === "POST" && p === "/__wb/look-clear") {
    readBody(req, (buf) => {
      let id = null;
      try {
        const obj = JSON.parse(buf.toString("utf8"));
        if (obj && obj.id) id = String(obj.id);
      } catch (e) { /* no id given: clear whatever is pending */ }
      if (lookRequest && (!id || id === lookRequest.id)) lookRequest = null;
      sendJson(res, 200, { ok: true, lookRequest: lookRequest });
    });
    return;
  }
  if (req.method === "POST" && p === "/__wb/png") {
    readBody(req, (buf) => {
      if (buf.length < 8) return sendJson(res, 400, { ok: false, error: "empty png" });
      latestPng = buf;
      latestPngAt = Date.now();
      fs.writeFile(path.join(root, "latest-board.png"), buf, () => {});
      sendJson(res, 200, { ok: true, bytes: buf.length });
    });
    return;
  }
  if (req.method === "GET" && p === "/__wb/png") {
    if (!latestPng) return sendJson(res, 404, { ok: false, error: "no png yet" });
    res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
    return res.end(latestPng);
  }
  if (req.method === "POST" && p === "/__wb/image") {
    readBody(req, (buf) => {
      let mimeType = null, ext = null;
      if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) { mimeType = "image/png"; ext = "png"; }
      else if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) { mimeType = "image/jpeg"; ext = "jpg"; }
      if (!mimeType) return sendJson(res, 400, { ok: false, error: "only PNG or JPEG image bytes are accepted" });
      const id = "img-" + (++uploadSeq) + "-" + Date.now().toString(36);
      uploads[id] = { buf: buf, mimeType: mimeType, ext: ext, at: Date.now() };
      fs.writeFile(path.join(root, "upload-" + id + "." + ext), buf, () => {});
      sendJson(res, 200, { ok: true, id: id, bytes: buf.length, mimeType: mimeType });
    });
    return;
  }
  if (req.method === "GET" && p.startsWith("/__wb/image/")) {
    const id = p.slice("/__wb/image/".length).replace(/[^a-zA-Z0-9_-]/g, "");
    const up = uploads[id];
    if (!up) return sendJson(res, 404, { ok: false, error: "no such image" });
    res.writeHead(200, { "Content-Type": up.mimeType, "Cache-Control": "no-store" });
    return res.end(up.buf);
  }
  if (req.method === "GET" && p === "/__wb/status") {
    return sendJson(res, 200, {
      ok: true,
      hasScene: !!latestScene,
      elementCount: latestScene && Array.isArray(latestScene.elements) ? latestScene.elements.length : 0,
      sceneUpdatedAt: latestSceneAt || null,
      queuedCommands: cmdQueue.length,
      hasPng: !!latestPng,
      pngBytes: latestPng ? latestPng.length : 0,
      pngUpdatedAt: latestPngAt || null,
      uploadedImages: Object.keys(uploads).length,
      viewport: latestViewport,
      viewportUpdatedAt: latestViewportAt || null,
      lookRequest: lookRequest
    });
  }

  // --- static files ---
  if (p === "/") p = "/index.html";
  const file = path.join(root, p);
  if (!file.startsWith(root)) { res.writeHead(403); return res.end("forbidden"); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(data);
  });
}).listen(port, () => console.log("whiteboard serving on http://localhost:" + port + "/"));
