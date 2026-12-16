#!/usr/bin/env node
// Whiteboard with LLM — MCP wrapper (zero dependencies, Node.js 18+).
//
// Exposes the whiteboard's HTTP channel (see serve.js) as MCP tools over
// stdio, so any MCP-capable LLM client can read and write the board.
//
// Usage:
//   node wb-mcp.js
// Environment:
//   WB_BASE_URL  Base URL of the board server (default http://localhost:8787).
//                Point this at the board PC's Tailscale/LAN address when the
//                LLM cannot reach the PC's localhost directly.
"use strict";

const BASE = (process.env.WB_BASE_URL || "http://localhost:8787").replace(/\/+$/, "");

async function httpJson(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch (e) { data = { raw: text }; }
  if (!res.ok) {
    const msg = (data && data.error) || ("HTTP " + res.status);
    throw new Error(method + " " + path + " failed: " + msg);
  }
  return data;
}

// Post one command to the page and wait for its execution report.
// The page polls the server roughly every 700ms, so most commands settle
// within a couple of seconds. If no report arrives in time (e.g. the board
// page is not open), say so honestly instead of pretending success.
async function runCommand(cmd, waitMs) {
  const queued = await httpJson("POST", "/__wb/cmd", cmd);
  const id = queued.id;
  const deadline = Date.now() + (waitMs || 6000);
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 400));
    const res = await httpJson("GET", "/__wb/cmd-result");
    const hit = (res.results || []).find((r) => r.id === id);
    if (hit) return { id, result: hit };
  }
  return { id, result: null, note: "queued, but no execution report arrived (is the board page open?)" };
}

const TOOLS = [
  {
    name: "board_status",
    description: "Get the whiteboard server status: element count, last update time, the region the user is currently viewing (viewport), queued command count, and lookRequest — the user's pending 'look at the board' request from the board's look button (null when there is none). If a lookRequest is pending, read the board with board_get_scene at the requested scope; that read clears the request automatically.",
    inputSchema: { type: "object", properties: {} },
    run: async () => httpJson("GET", "/__wb/status"),
  },
  {
    name: "board_get_scene",
    description: "Read the board. scope=viewport (default) returns only the elements in the region the user is currently looking at, which keeps the payload small. scope=full returns the whole board; use it only when the user asks for the full picture. If a 'look' request is pending and this read covers its scope (a full read covers either, a viewport read covers a viewport request), the request is cleared and echoed back as lookRequestCleared.",
    inputSchema: {
      type: "object",
      properties: { scope: { type: "string", enum: ["viewport", "full"], default: "viewport" } },
    },
    run: async (a) => {
      const scope = a.scope === "full" ? "full" : "viewport";
      let pending = null;
      try {
        const st = await httpJson("GET", "/__wb/status");
        pending = st.lookRequest || null;
      } catch (e) { /* status is best-effort; the read itself may still work */ }
      const payload = await httpJson("GET", "/__wb/scene" + (scope === "full" ? "" : "?scope=viewport"));
      if (pending && (scope === "full" || pending.scope === scope)) {
        try {
          await httpJson("POST", "/__wb/look-clear", { id: pending.id });
          if (payload && typeof payload === "object") payload.lookRequestCleared = pending;
        } catch (e) { /* clearing failed: the request stays pending, which is the safe side */ }
      }
      return payload;
    },
  },
  {
    name: "board_clear_look_request",
    description: "Clear the user's pending 'look at the board' request without reading the board (board_get_scene already clears it automatically when it reads the requested scope). Returns the request that was cleared, or null when none was pending.",
    inputSchema: { type: "object", properties: {} },
    run: async () => {
      const st = await httpJson("GET", "/__wb/status");
      const pending = st.lookRequest || null;
      if (pending) await httpJson("POST", "/__wb/look-clear", { id: pending.id });
      return { cleared: pending };
    },
  },
  {
    name: "board_add_text",
    description: "Write a text element on the board at scene coordinates (x, y).",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
        fontSize: { type: "number" },
        strokeColor: { type: "string" },
      },
      required: ["text", "x", "y"],
    },
    run: async (a) => runCommand({ type: "addText", text: a.text, x: a.x, y: a.y, fontSize: a.fontSize, strokeColor: a.strokeColor }),
  },
  {
    name: "board_add_formula",
    description: "Render a TeX formula on the board at scene coordinates (x, y).",
    inputSchema: {
      type: "object",
      properties: {
        tex: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
        scale: { type: "number" },
      },
      required: ["tex", "x", "y"],
    },
    run: async (a) => runCommand({ type: "addFormula", tex: a.tex, x: a.x, y: a.y, scale: a.scale }),
  },
  {
    name: "board_add_elements",
    description: "Add elements to the board. Elements are Excalidraw skeleton objects (e.g. {type:'rectangle', x, y, width, height} or {type:'text', x, y, text}).",
    inputSchema: {
      type: "object",
      properties: { elements: { type: "array", items: { type: "object" } } },
      required: ["elements"],
    },
    run: async (a) => runCommand({ type: "addElements", elements: a.elements }),
  },
  {
    name: "board_delete_elements",
    description: "Delete elements from the board by their element ids.",
    inputSchema: {
      type: "object",
      properties: { ids: { type: "array", items: { type: "string" } } },
      required: ["ids"],
    },
    run: async (a) => runCommand({ type: "deleteElements", ids: a.ids }),
  },
  {
    name: "board_add_image",
    description: "Paste a PNG or JPEG image (base64) onto the board. If only width or only height is given, the other side follows the aspect ratio.",
    inputSchema: {
      type: "object",
      properties: {
        imageBase64: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
      },
      required: ["imageBase64", "x", "y"],
    },
    run: async (a) => {
      const bytes = Buffer.from(a.imageBase64, "base64");
      const mime = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 ? "image/jpeg" : "image/png";
      const res = await fetch(BASE + "/__wb/image", { method: "POST", headers: { "Content-Type": mime }, body: bytes });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error("image upload failed: " + (data.error || ("HTTP " + res.status)));
      return runCommand({ type: "addImage", imageId: data.id, x: a.x, y: a.y, width: a.width, height: a.height });
    },
  },
  {
    name: "board_export_png",
    description: "Export the whole board as a PNG image and return it, so you can actually see what is drawn (including handwriting).",
    inputSchema: { type: "object", properties: {} },
    run: async () => {
      const r = await runCommand({ type: "exportPng" }, 10000);
      if (!r.result || !r.result.ok) return { exported: false, detail: r };
      const res = await fetch(BASE + "/__wb/png");
      if (!res.ok) throw new Error("GET /__wb/png failed: HTTP " + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      return { __image: buf.toString("base64"), bytes: buf.length };
    },
  },
];

function toolResult(payload) {
  if (payload && payload.__image) {
    return {
      content: [
        { type: "image", data: payload.__image, mimeType: "image/png" },
        { type: "text", text: "Board PNG (" + payload.bytes + " bytes)" },
      ],
    };
  }
  return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
}

// --- minimal MCP stdio transport (newline-delimited JSON-RPC 2.0) ---
let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (line) handleMessage(line);
  }
});

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

async function handleMessage(line) {
  let msg;
  try { msg = JSON.parse(line); } catch (e) { return; }
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // notification: nothing to answer
  try {
    if (method === "initialize") {
      return send({
        jsonrpc: "2.0", id,
        result: {
          protocolVersion: (params && params.protocolVersion) || "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "whiteboard-with-llm", version: "0.2.0" },
        },
      });
    }
    if (method === "ping") return send({ jsonrpc: "2.0", id, result: {} });
    if (method === "tools/list") {
      return send({
        jsonrpc: "2.0", id,
        result: { tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) },
      });
    }
    if (method === "tools/call") {
      const tool = TOOLS.find((t) => t.name === (params && params.name));
      if (!tool) throw new Error("unknown tool: " + (params && params.name));
      const payload = await tool.run((params && params.arguments) || {});
      return send({ jsonrpc: "2.0", id, result: toolResult(payload) });
    }
    throw new Error("method not found: " + method);
  } catch (e) {
    if (method === "tools/call") {
      return send({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "Error: " + e.message }], isError: true } });
    }
    return send({ jsonrpc: "2.0", id, error: { code: -32000, message: String((e && e.message) || e) } });
  }
}
