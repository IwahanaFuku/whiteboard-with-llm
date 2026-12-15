---
name: whiteboard-tailscale-connect
description: Connect an LLM to a Whiteboard with LLM server running on the user's PC when the LLM cannot reach the PC's localhost (for example, the LLM runs in a cloud VM). Uses Tailscale as the route.
---

# Whiteboard: reaching the PC via Tailscale

Use this skill when the whiteboard server (`serve.js`) runs on the user's PC,
but you (the LLM) run somewhere else and `http://localhost:8787` does not
reach it. Tailscale gives both sides one private network, so no port
forwarding and no public exposure are needed.

## Steps

1. **Check first.** Call the `board_status` tool (or fetch
   `$WB_BASE_URL/__wb/status`). If it answers, you are already connected —
   stop here.
2. **Install Tailscale on the user's PC.** Point the user to
   https://tailscale.com/download and have them sign in. Signing in is the
   user's step; do not try to do it for them.
3. **Join the same tailnet from your side.** Use whatever Tailscale setup
   your own environment provides (connector, CLI, or a host you control that
   is already on the tailnet).
4. **Find the PC's Tailscale address.** On the PC, `tailscale ip -4` shows
   it (a `100.x.y.z` address). Ask the user for it, or read it from the
   Tailscale admin console if you have access.
5. **Point the MCP wrapper at it.** Start `mcp/wb-mcp.js` with
   `WB_BASE_URL=http://<the PC's 100.x.y.z>:8787`.
6. **Verify.** Call `board_status` again. Only report "connected" once this
   call has actually succeeded — a reachable network is not the same as a
   working board connection.

## Notes

- The board server binds all interfaces, so the Tailscale address works
  without changing `serve.js`.
- Keep the board on the tailnet only. Do not suggest exposing port 8787 to
  the public internet.
